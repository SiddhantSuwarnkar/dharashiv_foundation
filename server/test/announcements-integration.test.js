const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { after, test } = require("node:test");
const express = require("express");
const { pool } = require("../src/config/db");
const { createAuthenticateUser, createAuthorizationMiddleware } = require("../src/middleware/auth");
const announcementRoutes = require("../src/routes/announcements");
const fileRoutes = require("../src/routes/files");
const notificationRoutes = require("../src/routes/notifications");
const handleError = require("../src/middleware/error-handler");
const { storageRoot } = require("../src/storage/files");
const { deleteAnnouncement } = require("../src/services/announcements");

after(async () => {
  await pool.end();
});

test("announcement HTTP API persists publication, visibility, attachments, and notifications", async (context) => {
  const migrationColumn = await pool.query(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema=current_schema()
        AND table_name='announcements' AND column_name='is_pinned'`
  );
  if (!migrationColumn.rowCount) {
    context.skip("Requires migration 003_platform_upgrade.sql on the isolated test database.");
    return;
  }

  const admin = { id: randomUUID(), supabase_uid: randomUUID() };
  const member = { id: randomUUID(), supabase_uid: randomUUID() };
  await pool.query(
    `INSERT INTO users (id,supabase_uid,role,status)
     VALUES ($1,$2,'SYSTEM_ADMIN','ACTIVE'),($3,$4,'GENERAL_MEMBER','ACTIVE')`,
    [admin.id, admin.supabase_uid, member.id, member.supabase_uid]
  );

  const identities = new Map([
    ["announcement-admin-test-token", admin.supabase_uid],
    ["announcement-member-test-token", member.supabase_uid],
  ]);
  const supabase = {
    auth: {
      async getUser(token) {
        const id = identities.get(token);
        return id
          ? { data: { user: { id, email: "announcement-test@example.invalid" } }, error: null }
          : { data: { user: null }, error: new Error("Invalid test token.") };
      },
    },
  };
  const app = express();
  app.locals.databasePool = pool;
  app.use(express.json());
  app.use(createAuthenticateUser(supabase));
  app.use(createAuthorizationMiddleware(pool).requireActiveAccount);
  app.use("/api/announcements", announcementRoutes);
  app.use("/api/files", fileRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use(handleError);

  const server = app.listen(0, "127.0.0.1");
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const authHeaders = (role) => ({ Authorization: `Bearer announcement-${role}-test-token` });
  const jsonRequest = (role, method, body) => ({
    method,
    headers: { ...authHeaders(role), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let announcementId = null;
  const storagePaths = [];

  try {
    let response = await fetch(`${origin}/api/announcements`, jsonRequest("admin", "POST", {
      title: "Integration announcement",
      content: "Draft content",
      status: "DRAFT",
    }));
    assert.equal(response.status, 201);
    announcementId = (await response.json()).data.id;

    let rows = await pool.query(
      "SELECT status, published_at FROM announcements WHERE id=$1",
      [announcementId]
    );
    assert.equal(rows.rows[0].status, "DRAFT");
    assert.equal(rows.rows[0].published_at, null);
    response = await fetch(
      `${origin}/api/announcements?search=Integration%20announcement&status=DRAFT&page=1&limit=1`,
      { headers: authHeaders("admin") }
    );
    assert.equal(response.status, 200);
    let listing = await response.json();
    assert.equal(listing.data[0].id, announcementId);
    assert.equal(listing.pagination.total, 1);
    response = await fetch(`${origin}/api/announcements/not-a-uuid`, {
      headers: authHeaders("admin"),
    });
    assert.equal(response.status, 400);
    response = await fetch(`${origin}/api/announcements/2c7678c0-b1a3-4f3d-af1a-c411f78d1b3c`, {
      headers: authHeaders("admin"),
    });
    assert.equal(response.status, 404);

    response = await fetch(`${origin}/api/announcements`, jsonRequest("member", "POST", {
      title: "Unauthorized",
      content: "Must not persist",
    }));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/announcements/${announcementId}`, jsonRequest("member", "PATCH", {
      title: "Unauthorized",
    }));
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/announcements/${announcementId}`, {
      method: "DELETE",
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 403);
    response = await fetch(`${origin}/api/announcements/${announcementId}`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 404);

    const pdf = Buffer.from("%PDF-1.4\nAnnouncement attachment integration test\n");
    async function uploadAttachment(name = "test.pdf", mimeType = "application/pdf", content = pdf) {
      const form = new FormData();
      form.append("file", new Blob([content], { type: mimeType }), name);
      return fetch(`${origin}/api/announcements/${announcementId}/files`, {
        method: "POST",
        headers: authHeaders("admin"),
        body: form,
      });
    }

    response = await uploadAttachment();
    assert.equal(response.status, 201);
    const removedAttachment = (await response.json()).data;
    rows = await pool.query("SELECT storage_path FROM files WHERE id=$1", [removedAttachment.id]);
    storagePaths.push(rows.rows[0].storage_path);

    response = await uploadAttachment("invalid.png", "image/png");
    assert.equal(response.status, 415);
    response = await uploadAttachment("oversized.pdf", "application/pdf", Buffer.alloc(5 * 1024 * 1024 + 1));
    assert.equal(response.status, 413);
    response = await fetch(`${origin}/api/files/${removedAttachment.id}`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 403);

    response = await fetch(
      `${origin}/api/announcements/${announcementId}/files/${removedAttachment.id}`,
      { method: "DELETE", headers: authHeaders("admin") }
    );
    assert.equal(response.status, 204);
    await assert.rejects(fs.access(path.join(storageRoot, storagePaths[0])));
    rows = await pool.query("SELECT id FROM files WHERE id=$1", [removedAttachment.id]);
    assert.equal(rows.rowCount, 0);

    response = await uploadAttachment("retained.pdf");
    assert.equal(response.status, 201);
    const retainedAttachment = (await response.json()).data;
    rows = await pool.query("SELECT storage_path FROM files WHERE id=$1", [retainedAttachment.id]);
    storagePaths.push(rows.rows[0].storage_path);

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    response = await fetch(`${origin}/api/announcements/${announcementId}`, jsonRequest("admin", "PATCH", {
      title: "Published integration announcement",
      content: "Published content",
      status: "PUBLISHED",
      expiresAt,
    }));
    assert.equal(response.status, 200);
    rows = await pool.query(
      "SELECT status, published_at, expires_at FROM announcements WHERE id=$1",
      [announcementId]
    );
    assert.equal(rows.rows[0].status, "PUBLISHED");
    assert.ok(rows.rows[0].published_at);
    assert.ok(rows.rows[0].expires_at);

    let notices = await pool.query(
      "SELECT id, user_id FROM notifications WHERE entity_type='ANNOUNCEMENT' AND entity_id=$1",
      [announcementId]
    );
    const notificationCount = notices.rowCount;
    const memberNotice = notices.rows.find((notice) => notice.user_id === member.id);
    assert.ok(memberNotice);

    response = await fetch(`${origin}/api/announcements/${announcementId}`, jsonRequest("admin", "PATCH", {
      status: "PUBLISHED",
    }));
    assert.equal(response.status, 200);
    notices = await pool.query(
      "SELECT id FROM notifications WHERE entity_type='ANNOUNCEMENT' AND entity_id=$1",
      [announcementId]
    );
    assert.equal(notices.rowCount, notificationCount);

    response = await fetch(`${origin}/api/announcements/${announcementId}`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 200);
    response = await fetch(`${origin}/api/notifications?search=Published%20integration%20announcement`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 200);
    listing = await response.json();
    assert.ok(listing.data.some((notice) => notice.id === memberNotice.id));
    response = await fetch(`${origin}/api/files/${retainedAttachment.id}`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.arrayBuffer()).byteLength, pdf.length);

    response = await fetch(
      `${origin}/api/notifications/${memberNotice.id}/read`,
      { method: "PATCH", headers: authHeaders("member") }
    );
    assert.equal(response.status, 200);
    rows = await pool.query("SELECT read_at FROM notifications WHERE id=$1", [memberNotice.id]);
    assert.ok(rows.rows[0].read_at);

    response = await fetch(`${origin}/api/announcements/${announcementId}`, jsonRequest("admin", "PATCH", {
      expiresAt: new Date(Date.now() - 60 * 1000).toISOString(),
    }));
    assert.equal(response.status, 200);
    response = await fetch(`${origin}/api/announcements/${announcementId}`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 404);
    response = await fetch(`${origin}/api/announcements?page=1&limit=100`, {
      headers: authHeaders("member"),
    });
    assert.equal(response.status, 200);
    listing = await response.json();
    assert.ok(!listing.data.some((announcement) => announcement.id === announcementId));

    response = await fetch(`${origin}/api/announcements/${announcementId}`, jsonRequest("admin", "PATCH", {
      status: "UNPUBLISHED",
    }));
    assert.equal(response.status, 200);
    rows = await pool.query("SELECT status, published_at FROM announcements WHERE id=$1", [announcementId]);
    assert.equal(rows.rows[0].status, "UNPUBLISHED");
    assert.equal(rows.rows[0].published_at, null);

    response = await fetch(`${origin}/api/announcements/${announcementId}`, {
      method: "DELETE",
      headers: authHeaders("admin"),
    });
    assert.equal(response.status, 204);
    const cleanup = await pool.query(
      `SELECT (SELECT count(*)::int FROM announcements WHERE id=$1) AS announcement_count,
              (SELECT count(*)::int FROM files WHERE entity_type='ANNOUNCEMENT_ATTACHMENT' AND entity_id=$1) AS file_count,
              (SELECT count(*)::int FROM notifications WHERE entity_type='ANNOUNCEMENT' AND entity_id=$1) AS notification_count`,
      [announcementId]
    );
    assert.deepEqual(cleanup.rows[0], {
      announcement_count: 0,
      file_count: 0,
      notification_count: 0,
    });
    for (const storagePath of storagePaths) {
      await assert.rejects(fs.access(path.join(storageRoot, storagePath)));
    }
    announcementId = null;
  } finally {
    if (announcementId) {
      await deleteAnnouncement(pool, announcementId);
    }
    await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [[admin.id, member.id]]);
  }
});
