const mongoose = require("mongoose");

const assetCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String, required: true },
    examples: { type: [String], default: [] },
    icon: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("AssetCategory", assetCategorySchema);  