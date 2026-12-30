const mongoose = require("mongoose");

const PortfolioSnapshotSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    snapshotDate: {
      type: Date,
      required: true,
    },
    totalValue: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { timestamps: true }
);

PortfolioSnapshotSchema.index({ userId: 1, snapshotDate: 1 }, { unique: true });
PortfolioSnapshotSchema.index({ userId: 1 });

module.exports = mongoose.model("PortfolioSnapshot", PortfolioSnapshotSchema);
