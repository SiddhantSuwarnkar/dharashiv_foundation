const express = require("express");
const controller = require("../controllers/admin");
const { authorizeRoles } = require("../middleware/auth");

const router = express.Router();
router.use(authorizeRoles("SYSTEM_ADMIN"));
router.get("/dashboard", controller.dashboard);
router.get("/members/analytics", controller.analytics);
router.post("/members/:memberId/promote", controller.promoteMember);
router.post("/members/:memberId/demote", controller.demoteMember);
router.get("/members", controller.members);
router.get("/members/:memberId", controller.memberDetails);
router.patch("/members/:memberId/status", controller.memberStatus);
router.get("/applications", controller.applications);
router.get("/applications/:applicationId/history", controller.applicationHistory);
router.get("/registrations", controller.registrations);
router.get("/role-changes", controller.roleChanges);
router.get("/business-categories", controller.categories);
router.post("/business-categories", controller.createCategory);
router.patch("/business-categories/:categoryId", controller.updateCategory);
router.delete("/business-categories/:categoryId", controller.deleteCategory);

module.exports = router;
