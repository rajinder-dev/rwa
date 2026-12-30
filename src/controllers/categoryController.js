const {
  getAssetCategory,
} = require("../services/categoryService");

// GET Asset CATEGORY
exports.getAssetCategory = async (req, res) => {
  try {
    const data = await getAssetCategory();
    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
