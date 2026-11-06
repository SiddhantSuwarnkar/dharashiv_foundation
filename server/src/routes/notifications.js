const express = require("express");
const controller = require("../controllers/notifications");
const { authorizeRoles } = require("../middleware/auth");

const router = express.Router();

router.use(authorizeRoles("SYSTEM_ADMIN", "GENERAL_MEMBER"));
router.get("/", controller.list);
router.patch("/read-all", controller.readAll);
router.patch("/:notificationId/read", controller.read);

module.exports = router;
