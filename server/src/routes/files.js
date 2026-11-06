const express = require("express");
const { getFile } = require("../controllers/profile");

const router = express.Router();

router.get("/:fileId", getFile);

module.exports = router;
