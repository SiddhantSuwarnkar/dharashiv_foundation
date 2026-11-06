const service = require("../services/announcements");
const files = require("../services/files");
const pool = (req) => req.app.locals.databasePool;

async function list(req, res) {
  res.json(await service.listAnnouncements(pool(req), req.user, req.query));
}
async function get(req, res) {
  res.json({ data: await service.getAnnouncement(pool(req), req.user, req.params.announcementId) });
}
async function create(req, res) {
  res.status(201).json({ data: await service.createAnnouncement(pool(req), req.user.localUserId, req.body) });
}
async function update(req, res) {
  res.json({ data: await service.updateAnnouncement(pool(req), req.params.announcementId, req.body) });
}
async function remove(req, res) {
  await service.deleteAnnouncement(pool(req), req.params.announcementId);
  res.status(204).end();
}
async function uploadAttachment(req, res) {
  const result = await files.addAnnouncementAttachment(
    pool(req),
    req.user.localUserId,
    req.params.announcementId,
    req.file
  );
  res.status(201).json({ data: result });
}
async function deleteAttachment(req, res) {
  await files.deleteAnnouncementAttachment(pool(req), req.params.announcementId, req.params.fileId);
  res.status(204).end();
}

module.exports = { create, deleteAttachment, get, list, remove, update, uploadAttachment };
