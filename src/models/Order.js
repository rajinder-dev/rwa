const mongoose = require("mongoose");
const { ORDER_SIDE, ORDER_TYPE, ORDER_STATUS } = require("../applicationConstants");

const OrderSchema = new mongoose.Schema(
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
    side: {
      type: String,
      enum: Object.values(ORDER_SIDE),
      required: true,
    },
    orderType: {
      type: String,
      enum: Object.values(ORDER_TYPE),
      required: true,
    },
    tokenAmount: {
      type: Number,
      required: true,
      min: 0.0001,
    },
    filledAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    pricePerToken: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUS,
      default: ORDER_STATUS[0],
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    /** For SELL orders: tokens still held in the seller's Portfolio.reservedAmount on behalf of this order. */
    reservedTokens: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

OrderSchema.index({ assetId: 1, side: 1, status: 1 });
OrderSchema.index({ userId: 1 });
OrderSchema.index({ status: 1 });

module.exports = mongoose.model("Order", OrderSchema);
