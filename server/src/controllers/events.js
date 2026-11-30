const service = require("../services/events");
const pool = (req) => req.app.locals.databasePool;

async function list(req, res) {
  res.json(await service.listEvents(pool(req), req.user, req.query));
}
async function get(req, res) {
  res.json({ data: await service.getEvent(pool(req), req.user, req.params.eventId) });
}
async function create(req, res) {
  res.status(201).json({ data: await service.createEvent(pool(req), req.user.localUserId, req.body) });
}
async function update(req, res) {
  res.json({ data: await service.updateEvent(pool(req), req.params.eventId, req.body) });
}
async function remove(req, res) {
  await service.deleteEvent(pool(req), req.params.eventId);
  res.status(204).end();
}
async function register(req, res) {
  res.status(201).json({ data: await service.registerForEvent(pool(req), req.user, req.params.eventId, req.body) });
}
async function cancel(req, res) {
  res.json({ data: await service.cancelEventRegistration(pool(req), req.user.localUserId, req.params.eventId) });
}
async function myRegistrations(req, res) {
  res.json(await service.listRegistrations(pool(req), req.user, req.query));
}
async function registrations(req, res) {
  res.json(await service.listRegistrations(pool(req), req.user, req.query, req.params.eventId));
}
async function registrationStatus(req, res) {
  res.json({ data: await service.updateRegistration(pool(req), req.params.registrationId, req.body.status) });
}

module.exports = { cancel, create, get, list, myRegistrations, registrationStatus, registrations, register, remove, update };
