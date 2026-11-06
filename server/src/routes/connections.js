const express = require("express");
const controller = require("../controllers/connections");
const { authorizeRoles } = require("../middleware/auth");

const router = express.Router();
router.use(authorizeRoles("GENERAL_MEMBER"));
router.get("/members", controller.discover);
router.get("/requests/incoming", controller.incoming);
router.get("/requests/outgoing", controller.outgoing);
router.get("/accepted", controller.accepted);
router.post("/requests", controller.createRequest);
router.patch("/requests/:connectionId/accept", controller.accept);
router.patch("/requests/:connectionId/reject", controller.reject);
router.delete("/requests/:connectionId", controller.cancel);
router.delete("/accepted/:connectionId", controller.remove);

module.exports = router;
