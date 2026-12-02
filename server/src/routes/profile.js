const express = require("express");
const {
  businessCategories,
  deleteMe,
  exportMe,
  me,
  removeProfileImage,
  removeProfileResume,
  updateMe,
  uploadProfileImage,
  uploadProfileResume,
} = require("../controllers/profile");
const { receiveUpload } = require("../middleware/upload");

const router = express.Router();

router.get("/me", me);
router.get("/me/export", exportMe);
router.delete("/me", deleteMe);
router.patch("/me", updateMe);
router.get("/business-categories", businessCategories);
router.post("/me/profile-image", receiveUpload.single("file"), uploadProfileImage);
router.delete("/me/profile-image/:fileId", removeProfileImage);
router.post("/me/resume", receiveUpload.single("file"), uploadProfileResume);
router.delete("/me/resume", removeProfileResume);

module.exports = router;
