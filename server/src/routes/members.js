const express = require("express");
const controller = require("../controllers/members");
const { authorizeRoles } = require("../middleware/auth");

const router = express.Router();
router.use(authorizeRoles("GENERAL_MEMBER", "SYSTEM_ADMIN"));
router.get("/", controller.list);
router.get("/recommendations", controller.recommendations);
router.get("/:memberId", controller.get);

module.exports = router;
