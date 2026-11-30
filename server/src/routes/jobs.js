const express = require("express");
const controller = require("../controllers/jobs");
const { authorizeRoles } = require("../middleware/auth");
const { receiveUpload } = require("../middleware/upload");

const router = express.Router();
const admin = authorizeRoles("SYSTEM_ADMIN");
const member = authorizeRoles("GENERAL_MEMBER");

router.get("/", controller.getJobs);
router.get("/applications/mine", member, controller.myApplications);
router.get("/applications/:applicationId/history", admin, controller.applicationHistory);
router.patch("/applications/:applicationId", admin, controller.patchApplication);
router.patch("/applications/:applicationId/withdraw", member, controller.withdraw);
router.post("/", admin, controller.postJob);
router.get("/:jobId/applications", admin, controller.jobApplications);
router.post("/:jobId/applications", member, receiveUpload.single("resume"), controller.postApplication);
router.get("/:jobId", controller.getJobById);
router.patch("/:jobId", admin, controller.patchJob);
router.patch("/:jobId/hiring", admin, controller.patchHiring);
router.delete("/:jobId", admin, controller.removeJob);

module.exports = router;
