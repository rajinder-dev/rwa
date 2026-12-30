const express = require("express");
const router = express.Router();

const {
  getAssetCategory,
} = require("../controllers/categoryController");

// GET ASSET CATEGORY
router.get("/assetCategory", getAssetCategory);

module.exports = router;
