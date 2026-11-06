const service = require("../services/admin");
const pool = (req) => req.app.locals.databasePool;

async function members(req, res) {
  res.json(await service.listMembers(pool(req), req.query));
}
async function memberStatus(req, res) {
  res.json({ data: await service.updateMemberStatus(
    pool(req),
    req.params.memberId,
    req.body.status,
    req.user.localUserId
  ) });
}
async function memberDetails(req, res) {
  res.json({ data: await service.getMemberDetails(pool(req), req.params.memberId) });
}
async function dashboard(req, res) {
  res.json({ data: await service.dashboardStats(pool(req)) });
}
async function categories(req, res) {
  res.json(await service.listBusinessCategories(pool(req), req.query));
}
async function createCategory(req, res) {
  res.status(201).json({ data: await service.createBusinessCategory(pool(req), req.body) });
}
async function updateCategory(req, res) {
  res.json({ data: await service.updateBusinessCategory(pool(req), req.params.categoryId, req.body) });
}
async function deleteCategory(req, res) {
  await service.deleteBusinessCategory(pool(req), req.params.categoryId);
  res.status(204).end();
}

module.exports = {
  categories,
  createCategory,
  dashboard,
  deleteCategory,
  memberDetails,
  members,
  memberStatus,
  updateCategory,
};
