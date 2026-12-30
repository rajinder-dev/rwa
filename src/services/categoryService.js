const AssetCategory = require("../models/Category");

// -------- getAssetCategory --------
const getAssetCategory = async () => {
  return await AssetCategory.find({
    name: { $in: ["Real Estate", "Luxury Goods", "Commodities"] }}).sort({ name: 1 });
};

module.exports = {
  getAssetCategory, 
};
