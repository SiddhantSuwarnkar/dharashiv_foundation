const express = require("express");
const { businessCategories, me, removeProfileImage, updateMe, uploadProfileImage } = require("../controllers/profile");
const { receiveUpload } = require("../middleware/upload");

const router = express.Router();

router.get("/me", me);
router.patch("/me", updateMe);
router.get("/business-categories", businessCategories);
router.post("/me/profile-image", receiveUpload.single("file"), uploadProfileImage);
router.delete("/me/profile-image/:fileId", removeProfileImage);

module.exports = router;
