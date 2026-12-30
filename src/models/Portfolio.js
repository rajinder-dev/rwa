const mongoose = require("mongoose");

const PortfolioSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
      required: true,
    },
    tokenAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    /** Tokens locked behind OPEN/PARTIALLY_FILLED sell orders. Free = tokenAmount - reservedAmount. */
    reservedAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  { timestamps: true }
);

PortfolioSchema.index({ userId: 1, assetId: 1 }, { unique: true });
PortfolioSchema.index({ assetId: 1 });

module.exports = mongoose.model("Portfolio", PortfolioSchema);
