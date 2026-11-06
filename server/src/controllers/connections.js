const service = require("../services/connections");
const pool = (req) => req.app.locals.databasePool;

async function discover(req, res) {
  res.json(await service.discoverMembers(pool(req), req.user.localUserId, req.query));
}
async function incoming(req, res) {
  res.json(await service.listConnections(pool(req), req.user.localUserId, "incoming", req.query));
}
async function outgoing(req, res) {
  res.json(await service.listConnections(pool(req), req.user.localUserId, "outgoing", req.query));
}
async function accepted(req, res) {
  res.json(await service.listConnections(pool(req), req.user.localUserId, "accepted", req.query));
}
async function createRequest(req, res) {
  res.status(201).json({
    data: await service.createRequest(pool(req), req.user.localUserId, req.body?.memberId),
  });
}
async function accept(req, res) {
  res.json({
    data: await service.transitionRequest(pool(req), req.user.localUserId, req.params.connectionId, "accept"),
  });
}
async function reject(req, res) {
  res.json({
    data: await service.transitionRequest(pool(req), req.user.localUserId, req.params.connectionId, "reject"),
  });
}
async function cancel(req, res) {
  res.json({
    data: await service.transitionRequest(pool(req), req.user.localUserId, req.params.connectionId, "cancel"),
  });
}
async function remove(req, res) {
  await service.transitionRequest(pool(req), req.user.localUserId, req.params.connectionId, "remove");
  res.status(204).end();
}

module.exports = { accept, accepted, cancel, createRequest, discover, incoming, outgoing, reject, remove };
