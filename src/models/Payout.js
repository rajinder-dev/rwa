const mongoose = require("mongoose");
const { PAYOUT_TYPE, PAYOUT_STATUS } = require("../applicationConstants");

const PayoutSchema = new mongoose.Schema(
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
    type: {
      type: String,
      enum: Object.values(PAYOUT_TYPE),
      default: PAYOUT_TYPE.RENTAL,
    },
    period: {
      type: String,
      required: true,
      trim: true,
    },
    periodStart: { type: Date, default: null },
    periodEnd: { type: Date, default: null },
    tokens: {
      type: Number,
      required: true,
      min: 0,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "SAR",
    },
    scheduledDate: {
      type: Date,
      required: true,
    },
    paidDate: { type: Date, default: null },
    status: {
      type: String,
      enum: PAYOUT_STATUS,
      default: "Pending",
    },
    txHash: { type: String, default: null },
    memo: { type: String, default: null },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentTransaction",
    },
  },
  { timestamps: true },
);

PayoutSchema.index({ userId: 1 });
PayoutSchema.index({ assetId: 1 });
PayoutSchema.index({ status: 1 });
PayoutSchema.index({ scheduledDate: 1 });
PayoutSchema.index({ paidDate: 1 });
PayoutSchema.index({ userId: 1, assetId: 1, period: 1 }, { unique: true });

module.exports = mongoose.model("Payout", PayoutSchema);
