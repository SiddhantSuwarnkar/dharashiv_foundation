const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryFilter, queryText, requiredText, sortOrder, uuid } = require("../lib/validation");
const { purgeStagedFile, restoreStagedFile, stageStoredFile } = require("../storage/files");
const { notifyActiveMembers } = require("./notifications");

const announcementStatuses = new Set(["DRAFT", "PUBLISHED", "UNPUBLISHED", "EXPIRED"]);
const announcementFields = new Set(["title", "content", "status", "expiresAt", "isPinned"]);

function parseIsoDateTime(value, field) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ||
      Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, "invalid_expiry", `${field} must be a valid ISO date/time.`);
  }
  return new Date(value).toISOString();
}

function validateAnnouncement(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "invalid_announcement", "Announcement details are required.");
  if (Object.keys(input).some((field) => !announcementFields.has(field))) {
    throw new HttpError(400, "invalid_announcement_field", "Announcement details contain an unsupported field.");
  }
  const result = {};
  if (!partial || Object.hasOwn(input, "title")) result.title = requiredText(input.title, "title", 255);
  if (!partial || Object.hasOwn(input, "content")) result.content = requiredText(input.content, "content", 30000);
  if (Object.hasOwn(input, "status")) {
    if (!announcementStatuses.has(input.status)) throw new HttpError(400, "invalid_status", "Select a valid announcement status.");
    result.status = input.status;
  }
  if (Object.hasOwn(input, "expiresAt")) {
    if (input.expiresAt === null || input.expiresAt === "") result.expires_at = null;
    else result.expires_at = parseIsoDateTime(input.expiresAt, "expiresAt");
  }
  if (Object.hasOwn(input, "isPinned")) {
    if (typeof input.isPinned !== "boolean") {
      throw new HttpError(400, "invalid_is_pinned", "isPinned must be a boolean.");
    }
    result.is_pinned = input.isPinned;
  }
  return result;
}

function announcementSelect() {
  return `SELECT a.id,a.created_by,a.title,a.content,a.published_at,a.expires_at,a.status,a.is_pinned,
                 a.created_at,a.updated_at,p.full_name AS author_name,
                 COALESCE((SELECT json_agg(json_build_object(
                   'id',f.id,'original_name',f.original_name,'mime_type',f.mime_type,
                   'size_bytes',f.size_bytes,'url',('/api/files/' || f.id::text)
                 ) ORDER BY f.created_at)
                   FROM files f WHERE f.entity_type='ANNOUNCEMENT_ATTACHMENT' AND f.entity_id=a.id),'[]'::json) AS attachments
            FROM announcements a LEFT JOIN profiles p ON p.id=a.created_by`;
}

async function listAnnouncements(pool, user, query) {
  const { page, limit, offset } = pagination(query);
  const clauses = [];
  const params = [];
  const status = queryFilter(query, "status", announcementStatuses);
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    created_at: "a.created_at",
    published_at: "a.published_at",
    status: "a.status",
    title: "a.title",
  }, "published_at");
  if (user.role !== "SYSTEM_ADMIN") {
    clauses.push("a.status='PUBLISHED'", "(a.expires_at IS NULL OR a.expires_at > NOW())");
  }
  if (status) {
    params.push(status);
    clauses.push(`a.status=$${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(a.title ILIKE $${params.length} OR a.content ILIKE $${params.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `${announcementSelect()} ${where} ORDER BY a.is_pinned DESC,${ordering.column} ${ordering.direction} NULLS LAST,a.id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM announcements a ${where}`, params),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function getAnnouncement(pool, user, id) {
  const { rows } = await pool.query(`${announcementSelect()} WHERE a.id=$1`, [uuid(id)]);
  const announcement = rows[0];
  if (!announcement || (user.role !== "SYSTEM_ADMIN" &&
    (announcement.status !== "PUBLISHED" || (announcement.expires_at && new Date(announcement.expires_at) <= new Date())))) {
    throw new HttpError(404, "announcement_not_found", "Announcement not found.");
  }
  return announcement;
}

async function createAnnouncement(pool, userId, input) {
  const announcement = validateAnnouncement(input);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const status = announcement.status ?? "DRAFT";
    if (status === "PUBLISHED" && announcement.expires_at && new Date(announcement.expires_at) <= new Date()) {
      throw new HttpError(400, "invalid_expiry", "A published announcement must expire in the future.");
    }
    const { rows } = await client.query(
      `INSERT INTO announcements (created_by,title,content,status,published_at,expires_at,is_pinned)
       VALUES ($1,$2,$3,$4,CASE WHEN $4::varchar='PUBLISHED' THEN NOW() END,$5,$6)
       RETURNING id,created_by,title,content,published_at,expires_at,status,is_pinned,created_at,updated_at`,
      [userId, announcement.title, announcement.content, status, announcement.expires_at ?? null, announcement.is_pinned ?? false]
    );
    if (status === "PUBLISHED") {
      await notifyActiveMembers(client, "New announcement", announcement.title, "ANNOUNCEMENT", "ANNOUNCEMENT", rows[0].id);
    }
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Announcement creation rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function updateAnnouncement(pool, id, input) {
  const announcement = validateAnnouncement(input, true);
  if (!Object.keys(announcement).length) throw new HttpError(400, "empty_update", "At least one announcement field must be provided.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: beforeRows } = await client.query("SELECT id,status,expires_at FROM announcements WHERE id=$1 FOR UPDATE", [uuid(id)]);
    if (!beforeRows[0]) throw new HttpError(404, "announcement_not_found", "Announcement not found.");
    const nextExpiry = Object.hasOwn(announcement, "expires_at")
      ? announcement.expires_at
      : beforeRows[0].expires_at;
    if (announcement.status === "PUBLISHED" && beforeRows[0].status !== "PUBLISHED" &&
        nextExpiry && new Date(nextExpiry) <= new Date()) {
      throw new HttpError(400, "invalid_expiry", "A published announcement must expire in the future.");
    }
    const fields = Object.entries(announcement);
    const values = fields.map(([, value]) => value);
    const assignments = fields.map(([column], index) => `${column}=$${index + 1}`);
    assignments.push("updated_at=NOW()");
    if (announcement.status === "PUBLISHED" && beforeRows[0].status !== "PUBLISHED") assignments.push("published_at=NOW()");
    if (announcement.status && announcement.status !== "PUBLISHED") assignments.push("published_at=NULL");
    values.push(uuid(id));
    const { rows } = await client.query(
      `UPDATE announcements SET ${assignments.join(",")} WHERE id=$${values.length}
       RETURNING id,created_by,title,content,published_at,expires_at,status,is_pinned,created_at,updated_at`,
      values
    );
    if (announcement.status === "PUBLISHED" && beforeRows[0].status !== "PUBLISHED") {
      await notifyActiveMembers(client, "New announcement", rows[0].title, "ANNOUNCEMENT", "ANNOUNCEMENT", rows[0].id);
    }
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Announcement update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function deleteAnnouncement(pool, id) {
  const client = await pool.connect();
  let stagedFiles = [];
  try {
    await client.query("BEGIN");
    const announcement = await client.query("SELECT id FROM announcements WHERE id=$1 FOR UPDATE", [uuid(id)]);
    if (!announcement.rowCount) throw new HttpError(404, "announcement_not_found", "Announcement not found.");
    const files = await client.query(
      "SELECT id,storage_path FROM files WHERE entity_type='ANNOUNCEMENT_ATTACHMENT' AND entity_id=$1 FOR UPDATE",
      [uuid(id)]
    );
    for (const file of files.rows) {
      const staged = await stageStoredFile(file.storage_path);
      if (staged) stagedFiles.push(staged);
    }
    await client.query(
      "DELETE FROM notifications WHERE entity_type='ANNOUNCEMENT' AND entity_id=$1",
      [uuid(id)]
    );
    await client.query("DELETE FROM files WHERE entity_type='ANNOUNCEMENT_ATTACHMENT' AND entity_id=$1", [uuid(id)]);
    await client.query("DELETE FROM announcements WHERE id=$1", [uuid(id)]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Announcement deletion rollback failed.", { code: rollbackError.code || "unknown" });
    }
    for (const staged of stagedFiles.reverse()) {
      try { await restoreStagedFile(staged); }
      catch (restoreError) {
        console.error("Could not restore an announcement attachment after deletion failed.", { code: restoreError.code || "unknown" });
      }
    }
    throw error;
  } finally { client.release(); }
  for (const staged of stagedFiles) {
    try { await purgeStagedFile(staged); }
    catch (error) {
      console.error("Could not purge a deleted announcement attachment.", { code: error.code || "unknown" });
    }
  }
}

module.exports = { createAnnouncement, deleteAnnouncement, getAnnouncement, listAnnouncements, updateAnnouncement };
