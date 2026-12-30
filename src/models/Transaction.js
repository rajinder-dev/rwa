const mongoose = require("mongoose");

const TransactionSchema = new mongoose.Schema(
  {
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
      required: true,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    tokens: {
      type: Number,
      required: true,
      min: 0.0001,
    },
    tokenPrice: {
      type: Number,
      required: true,
      default: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    txHash: {
      type: String,
      default: null,
    },
    blockNumber: {
      type: Number,
      default: null,
    },
    type: {
      type: String,
      enum: [
        "TOKEN_MINT",
        "PRIMARY_PURCHASE",
        "SECONDARY_TRADE",
        "DIVIDEND_PAYOUT",
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "CONFIRMED", "FAILED"],
      default: "PENDING",
    },
    feeAmount: {
      type: Number,
      default: 0,
    },
    sellOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    buyOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    aggressorSide: {
      type: String,
      enum: ["BUY", "SELL"],
      default: null,
    },
    stripePaymentIntentId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

TransactionSchema.index({ assetId: 1 });
TransactionSchema.index({ type: 1 });
TransactionSchema.index({ status: 1 });
TransactionSchema.index({ fromUserId: 1 });
TransactionSchema.index({ toUserId: 1 });
TransactionSchema.index({ createdAt: 1 });
TransactionSchema.index(
  { stripePaymentIntentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      stripePaymentIntentId: { $exists: true, $ne: null }
    }
  }
)

TransactionSchema.index(
  { txHash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      txHash: { $exists: true, $ne: null }
    }
  }
)

module.exports = mongoose.model("Transaction", TransactionSchema);
