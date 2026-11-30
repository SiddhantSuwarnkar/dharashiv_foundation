const {
  applyForJob, createJob, deleteJob, getJob, listApplications, listJobs,
  updateApplicationStatus, updateJob, withdrawApplication,
} = require("../services/jobs");

const pool = (req) => req.app.locals.databasePool;

async function getJobs(req, res) {
  res.json(await listJobs(pool(req), req.user, req.query));
}
async function getJobById(req, res) {
  res.json({ data: await getJob(pool(req), req.user, req.params.jobId) });
}
async function postJob(req, res) {
  res.status(201).json({ data: await createJob(pool(req), req.user, req.body) });
}
async function patchJob(req, res) {
  res.json({ data: await updateJob(pool(req), req.params.jobId, req.body) });
}
async function patchHiring(req, res) {
  res.json({ data: await require("../services/jobs").updateJobHiring(
    pool(req),
    req.params.jobId,
    req.body.hiredCount
  ) });
}
async function removeJob(req, res) {
  await deleteJob(pool(req), req.params.jobId);
  res.status(204).end();
}
async function postApplication(req, res) {
  res.status(201).json({ data: await applyForJob(pool(req), req.user, req.params.jobId, req.body, req.file) });
}
async function myApplications(req, res) {
  res.json(await listApplications(pool(req), req.user, req.query));
}
async function jobApplications(req, res) {
  res.json(await listApplications(pool(req), req.user, req.query, req.params.jobId));
}
async function allApplications(req, res) {
  res.json(await listApplications(pool(req), req.user, req.query));
}
async function patchApplication(req, res) {
  res.json({ data: await updateApplicationStatus(
    pool(req), req.params.applicationId, req.body.status, req.user.localUserId, req.body.reviewerNotes
  ) });
}
async function applicationHistory(req, res) {
  res.json({ data: await require("../services/jobs").listApplicationHistory(pool(req), req.params.applicationId) });
}
async function withdraw(req, res) {
  res.json({ data: await withdrawApplication(pool(req), req.user.localUserId, req.params.applicationId) });
}

module.exports = {
  allApplications, applicationHistory, getJobById, getJobs, jobApplications,
  myApplications, patchApplication, patchHiring, patchJob, postApplication,
  postJob, removeJob, withdraw,
};
