const crypto = require("node:crypto");
const { HttpError } = require("../lib/errors");
const { pagination, paginated, queryFilter, queryText, requiredText, optionalText, sortOrder, uuid } = require("../lib/validation");
const { notifyActiveAdmins, notifyUser } = require("./notifications");

const eventStatuses = new Set(["DRAFT", "UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"]);
const registrationStatuses = new Set(["REGISTERED", "ATTENDED", "CANCELLED"]);

function nonNegativeInteger(value, field) {
  if (value === undefined || value === null || value === "") return null;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HttpError(400, `invalid_${field}`, `${field} must be a non-negative whole number.`);
  }
  return value;
}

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
    if (Object.hasOwn(input, "capacity")) event.capacity = nonNegativeInteger(input.capacity, "capacity");
    if (Object.hasOwn(input, "registrationDeadline")) {
      event.registration_deadline = eventDate(input.registrationDeadline, "registrationDeadline", false);
    }
    if (Object.hasOwn(input, "isPaid")) {
      if (typeof input.isPaid !== "boolean") throw new HttpError(400, "invalid_payment_setting", "isPaid must be a boolean.");
      event.is_paid = input.isPaid;
    }
    if (Object.hasOwn(input, "registrationFee")) {
      const fee = input.registrationFee;
      if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0 || Math.round(fee * 100) !== fee * 100) {
        throw new HttpError(400, "invalid_registration_fee", "Registration fee must be a non-negative amount with up to two decimals.");
      }
      event.registration_fee = fee;
    }
  }
  if (event.banner_url && !/^https:\/\//i.test(event.banner_url)) {
    throw new HttpError(400, "invalid_banner_url", "bannerUrl must be a valid https:// URL.");
  }
  if (!partial || Object.hasOwn(input, "startAt")) event.start_at = eventDate(input.startAt, "startAt", true);
  if (Object.hasOwn(input, "endAt")) event.end_at = eventDate(input.endAt, "endAt", false);
  if (event.end_at && event.start_at && new Date(event.end_at) <= new Date(event.start_at)) {
    throw new HttpError(400, "invalid_event_date", "endAt must be later than startAt.");
  }
  if (event.registration_deadline && event.start_at && new Date(event.registration_deadline) >= new Date(event.start_at)) {
    throw new HttpError(400, "invalid_registration_deadline", "Registration must close before the event starts.");
  }
  if (event.is_paid === false && event.registration_fee !== undefined && event.registration_fee !== 0) {
    throw new HttpError(400, "invalid_registration_fee", "Free events must have a registration fee of zero.");
  }
  if (event.is_paid === true && event.registration_fee === undefined && !partial) {
    throw new HttpError(400, "registration_fee_required", "Enter a registration fee for a paid event.");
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
      `SELECT e.id,e.title,e.description,e.organizer,e.start_at,e.end_at,
              e.location,e.registration_info,e.banner_url,e.status,e.created_by,
              e.registration_deadline,e.capacity,e.is_paid,e.registration_fee,
              (SELECT COUNT(*)::int FROM event_registrations er
                WHERE er.event_id=e.id AND er.status IN ('REGISTERED','ATTENDED')
                  AND er.payment_status IN ('NOT_REQUIRED','PAID')) AS registered_count,
              (SELECT COUNT(*)::int FROM event_registrations er
                WHERE er.event_id=e.id AND er.status='CANCELLED') AS cancelled_count,
              CASE WHEN e.capacity IS NULL THEN NULL ELSE GREATEST(e.capacity-
                (SELECT COUNT(*) FROM event_registrations er
                  WHERE er.event_id=e.id AND er.status IN ('REGISTERED','ATTENDED')
                    AND er.payment_status IN ('NOT_REQUIRED','PAID')),0)::int END AS available_seats,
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
    `SELECT e.id,e.title,e.description,e.organizer,e.start_at,e.end_at,e.location,
            e.registration_info,e.banner_url,e.status,e.created_by,e.registration_deadline,
            e.capacity,e.is_paid,e.registration_fee,
            (SELECT COUNT(*)::int FROM event_registrations er
              WHERE er.event_id=e.id AND er.status IN ('REGISTERED','ATTENDED')
                AND er.payment_status IN ('NOT_REQUIRED','PAID')) AS registered_count,
            CASE WHEN e.capacity IS NULL THEN NULL ELSE GREATEST(e.capacity-
              (SELECT COUNT(*) FROM event_registrations er
                WHERE er.event_id=e.id AND er.status IN ('REGISTERED','ATTENDED')
                  AND er.payment_status IN ('NOT_REQUIRED','PAID')),0)::int END AS available_seats,
            e.created_at,e.updated_at,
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
    `INSERT INTO events
       (created_by,title,description,organizer,start_at,end_at,location,registration_info,
        banner_url,status,registration_deadline,capacity,is_paid,registration_fee)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id,title,description,organizer,start_at,end_at,location,registration_info,
       banner_url,status,created_by,registration_deadline,capacity,is_paid,registration_fee,
       created_at,updated_at`,
    [userId, event.title, event.description, event.organizer, event.start_at, event.end_at,
      event.location, event.registration_info, event.banner_url, event.status ?? "UPCOMING",
      event.registration_deadline ?? null, event.capacity ?? null, event.is_paid ?? false,
      event.registration_fee ?? 0]
  );
  return rows[0];
}

async function updateEvent(pool, eventId, input) {
  const event = validateEvent(input, true);
  const entries = Object.entries(event);
  if (!entries.length) throw new HttpError(400, "empty_update", "At least one event field must be provided.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: currentRows } = await client.query(
      "SELECT id,start_at,end_at,registration_deadline,capacity,is_paid,registration_fee FROM events WHERE id=$1 FOR UPDATE",
      [uuid(eventId)]
    );
    const current = currentRows[0];
    if (!current) throw new HttpError(404, "event_not_found", "Event not found.");
    const nextStart = event.start_at ?? current.start_at;
    const nextEnd = Object.hasOwn(event, "end_at") ? event.end_at : current.end_at;
    const nextDeadline = Object.hasOwn(event, "registration_deadline")
      ? event.registration_deadline
      : current.registration_deadline;
    if (nextEnd && new Date(nextEnd) <= new Date(nextStart)) {
      throw new HttpError(400, "invalid_event_date", "endAt must be later than startAt.");
    }
    if (nextDeadline && new Date(nextDeadline) >= new Date(nextStart)) {
      throw new HttpError(400, "invalid_registration_deadline", "Registration must close before the event starts.");
    }
    if (Object.hasOwn(event, "capacity") && event.capacity !== null) {
      const { rows: countRows } = await client.query(
        `SELECT COUNT(*)::int AS count FROM event_registrations
          WHERE event_id=$1 AND status IN ('REGISTERED','ATTENDED')
            AND payment_status IN ('NOT_REQUIRED','PAID')`,
        [current.id]
      );
      if (event.capacity < countRows[0].count) {
        throw new HttpError(409, "capacity_below_registrations", "Capacity cannot be lower than the number of active registrations.");
      }
    }
    if (event.is_paid === false && !Object.hasOwn(event, "registration_fee")) {
      event.registration_fee = 0;
    }
    const updates = Object.entries(event);
    const values = updates.map(([, value]) => value);
    const set = updates.map(([column], index) => `${column}=$${index + 1}`);
    set.push("updated_at=NOW()");
    values.push(current.id);
    const { rows } = await client.query(
      `UPDATE events SET ${set.join(",")} WHERE id=$${values.length}
       RETURNING id,title,description,organizer,start_at,end_at,location,registration_info,
         banner_url,status,created_by,registration_deadline,capacity,is_paid,registration_fee,
         created_at,updated_at`,
      values
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Event update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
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

async function registerForEvent(pool, user, eventId, input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "invalid_registration", "Registration details must be an object.");
  }
  const fullName = input.fullName ? requiredText(input.fullName, "fullName", 150) : null;
  const email = input.email ? requiredText(input.email, "email", 255) : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "invalid_email", "Enter a valid email address.");
  }
  const phone = input.phone ? optionalText(input.phone, "phone", 20) : null;
  const notes = input.notes ? optionalText(input.notes, "notes", 2000) : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: eventRows } = await client.query(
      `SELECT id,title,status,registration_deadline,capacity,is_paid,registration_fee
         FROM events WHERE id=$1 AND status IN ('UPCOMING','ONGOING') FOR UPDATE`,
      [uuid(eventId)]
    );
    if (!eventRows[0]) throw new HttpError(404, "event_not_found", "Upcoming event not found.");
    const event = eventRows[0];
    if (event.registration_deadline && new Date(event.registration_deadline) <= new Date()) {
      throw new HttpError(409, "registration_closed", "The event registration deadline has passed.");
    }
    const { rows: previousRows } = await client.query(
      "SELECT status FROM event_registrations WHERE event_id=$1 AND user_id=$2 FOR UPDATE",
      [event.id, user.localUserId]
    );
    if (previousRows[0]?.status !== undefined && previousRows[0].status !== "CANCELLED") {
      throw new HttpError(409, "already_registered", "You are already registered for this event.");
    }
    if (event.is_paid && input.confirmMockPayment !== true) {
      throw new HttpError(402, "mock_payment_confirmation_required", "Confirm the clearly simulated payment to complete registration.");
    }
    const activeRegistrations = await client.query(
      `SELECT COUNT(*)::int AS count FROM event_registrations
        WHERE event_id=$1 AND status IN ('REGISTERED','ATTENDED')
          AND payment_status IN ('NOT_REQUIRED','PAID')`,
      [event.id]
    );
    if (event.capacity !== null && activeRegistrations.rows[0].count >= event.capacity) {
      throw new HttpError(409, "event_full", "This event has reached its registration capacity.");
    }

    const { rows: profileRows } = await client.query(
      "SELECT full_name, email, whatsapp_mobile FROM profiles WHERE id=$1",
      [user.localUserId]
    );
    const attendeeName = fullName || profileRows[0]?.full_name || "Member";
    const attendeeEmail = email || profileRows[0]?.email || "";
    const attendeePhone = phone || profileRows[0]?.whatsapp_mobile || null;

    const paymentStatus = event.is_paid ? "PAID" : "NOT_REQUIRED";
    const { rows } = await client.query(
      `INSERT INTO event_registrations (event_id,user_id,status,payment_status,full_name,email,phone,notes)
       VALUES ($1,$2,'REGISTERED',$3,$4,$5,$6,$7)
       ON CONFLICT (event_id,user_id) DO UPDATE SET status='REGISTERED',
         payment_status=EXCLUDED.payment_status,
         full_name=EXCLUDED.full_name,
         email=EXCLUDED.email,
         phone=EXCLUDED.phone,
         notes=EXCLUDED.notes,
         updated_at=NOW()
       WHERE event_registrations.status='CANCELLED'
       RETURNING id,event_id,user_id,status,payment_status,full_name,email,phone,notes,created_at,updated_at`,
      [event.id, user.localUserId, paymentStatus, attendeeName, attendeeEmail, attendeePhone, notes]
    );
    if (!rows[0]) throw new HttpError(409, "already_registered", "You are already registered for this event.");
    let payment = null;
    if (event.is_paid) {
      const reference = `SIM-${crypto.randomUUID().replaceAll("-", "").toUpperCase()}`;
      const { rows: paymentRows } = await client.query(
        `INSERT INTO event_payment_transactions
           (registration_id,transaction_reference,amount,currency,provider,status,created_by)
         VALUES ($1,$2,$3,'INR','SIMULATED','SIMULATED_SUCCESS',$4)
         RETURNING transaction_reference,amount,currency,provider,status,created_at`,
        [rows[0].id, reference, event.registration_fee, user.localUserId]
      );
      payment = paymentRows[0];
      await notifyUser(
        client, user.localUserId, "Simulated event payment confirmed",
        `Your simulated payment for ${event.title} was recorded. Reference: ${reference}. No real payment was taken.`,
        "EVENT_PAYMENT", "EVENT", event.id
      );
    }
    await notifyUser(client, user.localUserId, "Event registration confirmed", `You registered for ${event.title}.`, "EVENT_REGISTRATION", "EVENT", event.id);
    await notifyActiveAdmins(client, "New event registration", "A member registered for an event.", "EVENT_REGISTRATION", "EVENT", event.id);
    await client.query("COMMIT");
    return { ...rows[0], payment, payment_simulated: Boolean(payment) };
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
  if (user.role !== "SYSTEM_ADMIN") {
    values.push(user.localUserId);
    clauses.push(`er.user_id=$${values.length}`);
  } else {
    clauses.push("er.status != 'CANCELLED'");
  }
  if (eventId) { values.push(uuid(eventId, "eventId")); clauses.push(`er.event_id=$${values.length}`); }
  if (status) { values.push(status); clauses.push(`er.status=$${values.length}`); }
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(e.title ILIKE $${values.length} OR p.full_name ILIKE $${values.length}
      OR er.full_name ILIKE $${values.length} OR p.email ILIKE $${values.length}
      OR er.email ILIKE $${values.length} OR er.phone ILIKE $${values.length})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [records, count] = await Promise.all([
    pool.query(
      `SELECT er.id,er.event_id,er.user_id,er.status,er.created_at,er.updated_at,
              e.title AS event_title,e.start_at,e.location,
              COALESCE(er.full_name, p.full_name) AS full_name,
              COALESCE(er.email, p.email) AS email,
              COALESCE(er.phone, p.whatsapp_mobile) AS phone,
              er.notes,
              er.payment_status,
              (SELECT t.transaction_reference FROM event_payment_transactions t
                WHERE t.registration_id=er.id ORDER BY t.created_at DESC LIMIT 1) AS transaction_reference,
              (SELECT t.amount FROM event_payment_transactions t
                WHERE t.registration_id=er.id ORDER BY t.created_at DESC LIMIT 1) AS payment_amount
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
  if (status === "CANCELLED") {
    throw new HttpError(403, "admin_cancel_forbidden", "Administrators cannot cancel member registrations. Only the member can manage their registration.");
  }
  if (!registrationStatuses.has(status)) throw new HttpError(400, "invalid_status", "Select a valid registration status.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: currentRows } = await client.query(
      `SELECT er.id,er.event_id,er.status,er.payment_status,e.capacity
         FROM event_registrations er JOIN events e ON e.id=er.event_id
        WHERE er.id=$1 FOR UPDATE OF er,e`,
      [uuid(registrationId, "registrationId")]
    );
    const current = currentRows[0];
    if (!current) throw new HttpError(404, "registration_not_found", "Event registration not found.");
    if (current.status === "CANCELLED" && status !== "CANCELLED") {
      if (!["NOT_REQUIRED", "PAID"].includes(current.payment_status)) {
        throw new HttpError(409, "payment_not_confirmed", "A registration without a successful payment cannot be reactivated.");
      }
      const { rows: countRows } = await client.query(
        `SELECT COUNT(*)::int AS count FROM event_registrations
          WHERE event_id=$1 AND status IN ('REGISTERED','ATTENDED')
            AND payment_status IN ('NOT_REQUIRED','PAID')`,
        [current.event_id]
      );
      if (current.capacity !== null && countRows[0].count >= current.capacity) {
        throw new HttpError(409, "event_full", "This event has reached its registration capacity.");
      }
    }
    const { rows } = await client.query(
      `UPDATE event_registrations SET status=$1,updated_at=NOW() WHERE id=$2
       RETURNING id,event_id,user_id,status,payment_status,created_at,updated_at`,
      [status, current.id]
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch (rollbackError) {
      console.error("Event registration update rollback failed.", { code: rollbackError.code || "unknown" });
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  cancelEventRegistration, createEvent, deleteEvent, getEvent, listEvents,
  listRegistrations, registerForEvent, updateEvent, updateRegistration,
};
