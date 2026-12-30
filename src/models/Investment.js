const mongoose = require("mongoose");

const InvestmentSchema = new mongoose.Schema(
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
    tokensPurchased: {
      type: Number,
      required: true,
      min: 0.0001,
    },
    amountPaid: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ["CARD", "CRYPTO", "BANK"],
      required: true,
    },
    txHash: {
      type: String,
      default: null,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentTransaction",
      default: null,
    },
    stripePaymentIntentId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

InvestmentSchema.index({ userId: 1, assetId: 1 });
InvestmentSchema.index({ assetId: 1 });
InvestmentSchema.index(
  { stripePaymentIntentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      stripePaymentIntentId: { $exists: true, $ne: null }
    }
  }
)

InvestmentSchema.index(
  { txHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      txHash: { $exists: true, $ne: null }
    }
  }
)

module.exports = mongoose.model("Investment", InvestmentSchema);
