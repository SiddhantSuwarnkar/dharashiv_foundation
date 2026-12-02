const {
  deleteMyAccount,
  deleteProfileImage,
  exportMyProfileData,
  getAuthorizedFile,
  getProfile,
  listBusinessCategories,
  replaceProfileImage,
  replaceProfileResume,
  updateProfile,
  deleteProfileResume,
} = require("../services/profile");

async function me(req, res) {
  const profile = await getProfile(req.app.locals.databasePool, req.user.localUserId);
  return res.json({ data: profile });
}

async function exportMe(req, res) {
  const snapshot = await exportMyProfileData(req.app.locals.databasePool, req.user.localUserId);
  res.set({
    "Content-Disposition": `attachment; filename="dharashiv-profile-export.json"`,
    "Cache-Control": "private, no-store",
  });
  return res.json({ data: snapshot });
}

async function deleteMe(req, res) {
  const result = await deleteMyAccount(
    req.app.locals.databasePool,
    req.user.localUserId,
    req.body?.confirmation
  );
  return res.json({ data: result });
}

async function updateMe(req, res) {
  const profile = await updateProfile(req.app.locals.databasePool, req.user.localUserId, req.body);
  return res.json({ data: profile });
}

async function businessCategories(req, res) {
  return res.json({ data: await listBusinessCategories(req.app.locals.databasePool) });
}

async function uploadProfileImage(req, res) {
  const result = await replaceProfileImage(req.app.locals.databasePool, req.user.localUserId, req.file);
  return res.status(201).json({ data: result });
}

async function removeProfileImage(req, res) {
  await deleteProfileImage(req.app.locals.databasePool, req.user.localUserId, req.params.fileId);
  return res.status(204).end();
}

async function uploadProfileResume(req, res) {
  const result = await replaceProfileResume(req.app.locals.databasePool, req.user.localUserId, req.file);
  return res.status(201).json({ data: result });
}

async function removeProfileResume(req, res) {
  await deleteProfileResume(req.app.locals.databasePool, req.user.localUserId);
  return res.status(204).end();
}

async function getFile(req, res) {
  const file = await getAuthorizedFile(req.app.locals.databasePool, req.user, req.params.fileId);
  res.set({
    "Content-Type": file.mime_type || "application/octet-stream",
    "Content-Length": String(file.content.length),
    "Content-Disposition": `${file.entity_type === "JOB_APPLICATION_RESUME" || file.entity_type === "MEMBER_RESUME" ? "attachment" : "inline"}; filename="${encodeURIComponent(file.original_name)}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.send(file.content);
}

module.exports = {
  businessCategories,
  deleteMe,
  exportMe,
  getFile,
  me,
  removeProfileImage,
  removeProfileResume,
  updateMe,
  uploadProfileImage,
  uploadProfileResume,
};
