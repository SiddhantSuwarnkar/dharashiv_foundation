const service = require("../services/notifications");
const pool = (req) => req.app.locals.databasePool;

async function list(req, res) {
  res.json(await service.listNotifications(pool(req), req.user.localUserId, req.query));
}
async function read(req, res) {
  res.json({ data: await service.markNotificationRead(pool(req), req.user.localUserId, req.params.notificationId) });
}
async function readAll(req, res) {
  res.json({ data: await service.markAllNotificationsRead(pool(req), req.user.localUserId) });
}

module.exports = { list, read, readAll };
