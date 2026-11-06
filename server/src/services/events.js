const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryFilter, queryText, requiredText, optionalText, sortOrder, uuid } = require("../lib/validation");
const { notifyUser } = require("./notifications");

const eventStatuses = new Set(["UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"]);
const registrationStatuses = new Set(["REGISTERED", "ATTENDED", "CANCELLED"]);

function eventDate(value, field, required) {
  if ((value === undefined || value === null || value === "") && !required) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, "invalid_event_date", `${field} must be a valid ISO date/time.`);
  }
  return new Date(value).toISOString();
}

function validateEvent(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpError(400, "invalid_event", "Event details are required.");
  const event = {};
  const fields = [
    ["title", "title", 255, true],
    ["description", "description", 10000, false],
    ["organizer", "organizer", 255, false],
    ["location", "location", 255, false],
    ["registrationInfo", "registration_info", 10000, false],
    ["bannerUrl", "banner_url", 2000, false],
  ];
  for (const [key, column, max, required] of fields) {
    if (!partial || Object.hasOwn(input, key)) {
      event[column] = required ? requiredText(input[key], key, max) : optionalText(input[key], key, max);
    }
  }
  if (!partial || Object.hasOwn(input, "startAt")) event.start_at = eventDate(input.startAt, "startAt", true);
  if (Object.hasOwn(input, "endAt")) event.end_at = eventDate(input.endAt, "endAt", false);
  if (event.end_at && event.start_at && new Date(event.end_at) <= new Date(event.start_at)) {
    throw new HttpError(400, "invalid_event_date", "endAt must be later than startAt.");
  }
  if (Object.hasOwn(input, "status")) {
    if (!eventStatuses.has(input.status)) throw new HttpError(400, "invalid_status", "Select a valid event status.");
    event.status = input.status;
  }
  return event;
}

async function listEvents(pool, user, query) {
  const { page, limit, offset } = pagination(query);
  const search = queryText(query, "search");
  const status = queryFilter(query, "status", eventStatuses);
  const ordering = sortOrder(query, {
    created_at: "e.created_at",
    start_at: "e.start_at",
    status: "e.status",
    title: "e.title",
  }, "start_at", "ASC");
  const clauses = [];
  const params = [];
  if (status) { params.push(status); clauses.push(`e.status = $${params.length}`); }
  if (user.role !== "SYSTEM_ADMIN") clauses.push("e.status IN ('UPCOMING', 'ONGOING')");
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(e.title ILIKE $${params.length} OR e.description ILIKE $${params.length} OR e.location ILIKE $${params.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT e.id, e.title, e.description, e.organizer, e.start_at, e.end_at,
              e.location, e.registration_info, e.banner_url, e.status, e.created_by,
              e.created_at, e.updated_at,
              (SELECT er.status FROM event_registrations er WHERE er.event_id=e.id AND er.user_id=$${params.length + 1}) AS my_registration_status
         FROM events e ${where} ORDER BY ${ordering.column} ${ordering.direction},e.id ASC
         LIMIT $${params.length + 2} OFFSET $${params.length + 3}`,
      [...params, user.localUserId, limit, offset]
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM events e ${where}`, params),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function getEvent(pool, user, eventId) {
  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.description, e.organizer, e.start_at, e.end_at, e.location,
            e.registration_info, e.banner_url, e.status, e.created_by, e.created_at, e.updated_at,
            (SELECT er.status FROM event_registrations er WHERE er.event_id=e.id AND er.user_id=$2) AS my_registration_status
       FROM events e WHERE e.id = $1`,
    [uuid(eventId), user.localUserId]
  );
  const event = rows[0];
  if (!event || (user.role !== "SYSTEM_ADMIN" && !["UPCOMING", "ONGOING"].includes(event.status))) {
    throw new HttpError(404, "event_not_found", "Event not found.");
  }
  return event;
}

async function createEvent(pool, userId, input) {
  const event = validateEvent(input);
  const { rows } = await pool.query(
    `INSERT INTO events (created_by, title, description, organizer, start_at, end_at,
                         location, registration_info, banner_url, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id, title, description, organizer, start_at, end_at, location,
               registration_info, banner_url, status, created_by, created_at, updated_at`,
    [userId, event.title, event.description, event.organizer, event.start_at, event.end_at,
      event.location, event.registration_info, event.banner_url, event.status ?? "UPCOMING"]
  );
  return rows[0];
}

async function updateEvent(pool, eventId, input) {
  const event = validateEvent(input, true);
  const entries = Object.entries(event);
  if (!entries.length) throw new HttpError(400, "empty_update", "At least one event field must be provided.");
  const values = entries.map(([, value]) => value);
  const set = entries.map(([column], index) => `${column}=$${index + 1}`);
  set.push("updated_at=NOW()");
  values.push(uuid(eventId));
  const { rows } = await pool.query(
    `UPDATE events SET ${set.join(",")} WHERE id=$${values.length}
     RETURNING id, title, description, organizer, start_at, end_at, location,
               registration_info, banner_url, status, created_by, created_at, updated_at`,
    values
  );
  if (!rows[0]) throw new HttpError(404, "event_not_found", "Event not found.");
  return rows[0];
}

async function deleteEvent(pool, eventId) {
  const id = uuid(eventId, "eventId");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const event = await client.query("SELECT id FROM events WHERE id=$1 FOR UPDATE", [id]);
    if (!event.rowCount) throw new HttpError(404, "event_not_found", "Event not found.");
    const registrations = await client.query(
      "SELECT 1 FROM event_registrations WHERE event_id=$1 LIMIT 1",
      [id]
    );
    if (registrations.rowCount) {
      throw new HttpError(409, "event_has_registrations", "Events with registrations cannot be deleted; cancel the event to preserve its registration records.");
    }
    await client.query("DELETE FROM events WHERE id=$1", [id]);
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Event deletion transaction rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function registerForEvent(pool, user, eventId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: eventRows } = await client.query(
      "SELECT id, title FROM events WHERE id=$1 AND status IN ('UPCOMING','ONGOING') FOR UPDATE",
      [uuid(eventId)]
    );
    if (!eventRows[0]) throw new HttpError(404, "event_not_found", "Upcoming event not found.");
    const { rows } = await client.query(
      `INSERT INTO event_registrations (event_id,user_id,status) VALUES ($1,$2,'REGISTERED')
       ON CONFLICT (event_id,user_id) DO UPDATE SET status='REGISTERED',updated_at=NOW()
       WHERE event_registrations.status='CANCELLED'
       RETURNING id,event_id,user_id,status,created_at,updated_at`,
      [eventRows[0].id, user.localUserId]
    );
    if (!rows[0]) throw new HttpError(409, "already_registered", "You are already registered for this event.");
    await notifyUser(client, user.localUserId, "Event registration confirmed", `You registered for ${eventRows[0].title}.`, "EVENT_REGISTRATION", "EVENT", eventRows[0].id);
    const { rows: admins } = await client.query(
      "SELECT id FROM users WHERE role='SYSTEM_ADMIN' AND status='ACTIVE'"
    );
    for (const admin of admins) {
      await notifyUser(client, admin.id, "New event registration", "A member registered for an event.", "EVENT_REGISTRATION", "EVENT", eventRows[0].id);
    }
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Event registration rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally { client.release(); }
}

async function cancelEventRegistration(pool, userId, eventId) {
  const { rows } = await pool.query(
    `UPDATE event_registrations SET status='CANCELLED',updated_at=NOW()
      WHERE event_id=$1 AND user_id=$2 AND status='REGISTERED'
      RETURNING id,event_id,user_id,status,created_at,updated_at`,
    [uuid(eventId), userId]
  );
  if (!rows[0]) throw new HttpError(404, "registration_not_found", "Active event registration not found.");
  return rows[0];
}

async function listRegistrations(pool, user, query, eventId) {
  const { page, limit, offset } = pagination(query);
  const status = queryFilter(query, "status", registrationStatuses);
  const search = queryText(query, "search");
  const ordering = sortOrder(query, {
    created_at: "er.created_at",
    event_start: "e.start_at",
    event_title: "e.title",
    full_name: "p.full_name",
    status: "er.status",
  }, "created_at");
  const clauses = [];
  const values = [];
  if (user.role !== "SYSTEM_ADMIN") { values.push(user.localUserId); clauses.push(`er.user_id=$${values.length}`); }
  if (eventId) { values.push(uuid(eventId, "eventId")); clauses.push(`er.event_id=$${values.length}`); }
  if (status) { values.push(status); clauses.push(`er.status=$${values.length}`); }
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(e.title ILIKE $${values.length} OR p.full_name ILIKE $${values.length}
      OR p.email ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT er.id,er.event_id,er.user_id,er.status,er.created_at,er.updated_at,
              e.title AS event_title,e.start_at,e.location,p.full_name
         FROM event_registrations er JOIN events e ON e.id=er.event_id
         JOIN profiles p ON p.id=er.user_id ${where}
        ORDER BY ${ordering.column} ${ordering.direction},er.id ASC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total FROM event_registrations er
       JOIN events e ON e.id=er.event_id JOIN profiles p ON p.id=er.user_id ${where}`,
      values
    ),
  ]);
  return paginated(records.rows, count.rows[0].total, page, limit);
}

async function updateRegistration(pool, registrationId, status) {
  if (!registrationStatuses.has(status)) throw new HttpError(400, "invalid_status", "Select a valid registration status.");
  const { rows } = await pool.query(
    `UPDATE event_registrations SET status=$1,updated_at=NOW() WHERE id=$2
     RETURNING id,event_id,user_id,status,created_at,updated_at`,
    [status, uuid(registrationId, "registrationId")]
  );
  if (!rows[0]) throw new HttpError(404, "registration_not_found", "Event registration not found.");
  return rows[0];
}

module.exports = {
  cancelEventRegistration, createEvent, deleteEvent, getEvent, listEvents,
  listRegistrations, registerForEvent, updateEvent, updateRegistration,
};
