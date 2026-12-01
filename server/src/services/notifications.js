const { pagination, paginated, queryFilter, queryText, sortOrder, uuid } = require("../lib/validation");
const { HttpError } = require("../lib/errors");

const notificationReadStates = new Set(["READ", "UNREAD"]);

async function notifyUser(client, userId, title, body, type, entityType = null, entityId = null) {
  await client.query(
    `INSERT INTO notifications (user_id, title, body, notification_type, entity_type, entity_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, title, body, type, entityType, entityId]
  );
}

async function notifyActiveMembers(client, title, body, type, entityType, entityId) {
  await client.query(
    `INSERT INTO notifications (user_id, title, body, notification_type, entity_type, entity_id)
     SELECT id, $1, $2, $3, $4, $5 FROM users
      WHERE (role = 'GENERAL_MEMBER' AND status = 'ACTIVE')
         OR (role = 'SYSTEM_ADMIN' AND status = 'ACTIVE')`,
    [title, body, type, entityType, entityId]
  );
}

async function notifyActiveAdmins(client, title, body, type, entityType, entityId) {
  await client.query(
    `INSERT INTO notifications (user_id, title, body, notification_type, entity_type, entity_id)
     SELECT id, $1, $2, $3, $4, $5 FROM users
      WHERE role = 'SYSTEM_ADMIN' AND status = 'ACTIVE'`,
    [title, body, type, entityType, entityId]
  );
}

async function listNotifications(pool, userId, query) {
  const { page, limit, offset } = pagination(query);
  const search = queryText(query, "search");
  const readState = queryFilter(query, "status", notificationReadStates);
  const ordering = sortOrder(query, {
    created_at: "n.created_at",
    read_at: "n.read_at",
    title: "n.title",
  }, "created_at");
  const clauses = ["n.user_id = $1"];
  const values = [userId];
  if (readState === "READ") clauses.push("n.read_at IS NOT NULL");
  if (readState === "UNREAD") clauses.push("n.read_at IS NULL");
  if (search) {
    values.push(`%${search}%`);
    clauses.push(`(n.title ILIKE $${values.length} OR n.body ILIKE $${values.length})`);
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const unreadQuery = pool.query(
    "SELECT COUNT(*)::int AS unread_count FROM notifications WHERE user_id=$1 AND read_at IS NULL",
    [userId]
  );
  const [records, count, unreadCount] = await Promise.all([
    pool.query(
      `SELECT id, title, body, notification_type, entity_type, entity_id, read_at, created_at
         FROM notifications n ${where}
        ORDER BY ${ordering.column} ${ordering.direction}${ordering.column === "n.read_at" ? " NULLS LAST" : ""},n.id ASC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total FROM notifications n ${where}`,
      values
    ),
    unreadQuery,
  ]);
  return { ...paginated(records.rows, count.rows[0].total, page, limit), unreadCount: unreadCount.rows[0].unread_count };
}

async function markNotificationRead(pool, userId, notificationId) {
  const { rows } = await pool.query(
    `UPDATE notifications SET read_at = COALESCE(read_at, NOW())
      WHERE id = $1 AND user_id = $2
      RETURNING id, title, body, notification_type, entity_type, entity_id, read_at, created_at`,
    [uuid(notificationId, "notificationId"), userId]
  );
  if (!rows[0]) throw new HttpError(404, "notification_not_found", "Notification not found.");
  return rows[0];
}

async function markAllNotificationsRead(pool, userId) {
  const result = await pool.query(
    "UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL",
    [userId]
  );
  return { updated: result.rowCount };
}

module.exports = { listNotifications, markAllNotificationsRead, markNotificationRead, notifyActiveAdmins, notifyActiveMembers, notifyUser };
