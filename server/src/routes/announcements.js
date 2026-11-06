const express = require("express");
const controller = require("../controllers/announcements");
const { authorizeRoles } = require("../middleware/auth");
const { receiveUpload } = require("../middleware/upload");

const router = express.Router();
const admin = authorizeRoles("SYSTEM_ADMIN");

router.get("/", controller.list);
router.post("/:announcementId/files", admin, receiveUpload.single("file"), controller.uploadAttachment);
router.delete("/:announcementId/files/:fileId", admin, controller.deleteAttachment);
router.get("/:announcementId", controller.get);
router.post("/", admin, controller.create);
router.patch("/:announcementId", admin, controller.update);
router.delete("/:announcementId", admin, controller.remove);

module.exports = router;
