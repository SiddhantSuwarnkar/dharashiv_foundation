const service = require("../services/members");
const recommendationService = require("../services/recommendations");

const pool = (req) => req.app.locals.databasePool;

async function list(req, res) {
  res.json(await service.listPublicMembers(pool(req), req.user.localUserId, req.query));
}

async function recommendations(req, res) {
  res.json(await recommendationService.getMemberRecommendations(pool(req), req.user.localUserId, req.query));
}

async function get(req, res) {
  res.json({ data: await service.getPublicMember(pool(req), req.user.localUserId, req.params.memberId) });
}

module.exports = { get, list, recommendations };
