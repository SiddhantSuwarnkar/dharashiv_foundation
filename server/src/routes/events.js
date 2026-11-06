const express = require("express");
const controller = require("../controllers/events");
const { authorizeRoles } = require("../middleware/auth");

const router = express.Router();
const admin = authorizeRoles("SYSTEM_ADMIN");
const member = authorizeRoles("GENERAL_MEMBER");

router.get("/", controller.list);
router.get("/registrations/mine", member, controller.myRegistrations);
router.patch("/registrations/:registrationId", admin, controller.registrationStatus);
router.post("/", admin, controller.create);
router.get("/:eventId/registrations", admin, controller.registrations);
router.post("/:eventId/registrations", member, controller.register);
router.delete("/:eventId/registrations/mine", member, controller.cancel);
router.get("/:eventId", controller.get);
router.patch("/:eventId", admin, controller.update);
router.delete("/:eventId", admin, controller.remove);

module.exports = router;
