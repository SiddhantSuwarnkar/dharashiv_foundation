const service = require("../services/admin");
const jobs = require("../services/jobs");
const events = require("../services/events");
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
async function analytics(req, res) {
  res.json({ data: await service.memberAnalytics(pool(req), req.query) });
}
async function promoteMember(req, res) {
  res.json({ data: await service.promoteMember(pool(req), req.params.memberId, req.user.localUserId) });
}
async function demoteMember(req, res) {
  res.json({ data: await service.demoteMember(pool(req), req.params.memberId, req.user.localUserId) });
}
async function roleChanges(req, res) {
  res.json(await service.listRoleChanges(pool(req), req.query));
}
async function registrations(req, res) {
  res.json(await events.listRegistrations(pool(req), req.user, req.query, req.query.eventId));
}
async function applications(req, res) {
  res.json(await jobs.listApplications(pool(req), req.user, req.query));
}
async function applicationHistory(req, res) {
  res.json({ data: await jobs.listApplicationHistory(pool(req), req.params.applicationId) });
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
  demoteMember,
  memberDetails,
  members,
  memberStatus,
  analytics,
  promoteMember,
  applications,
  applicationHistory,
  roleChanges,
  registrations,
  updateCategory,
};
