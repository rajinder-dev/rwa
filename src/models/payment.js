const mongoose = require("mongoose");

const paymentTransactionSchema = new mongoose.Schema(
  {
    // 🔗 Relations
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    stakingPoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StakingPool",
    },

    // 💰 Payment Info
    amount: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      default: "SAR",
    },
    paymentMethod: {
      type: String,
      enum: ["BANK_TRANSFER", "CARD", "CRYPTO"],
      required: true,
    },

    // 📌 Status
    status: {
      type: String,
      enum: ["PENDING", "COMPLETED", "FAILED"],
      default: "PENDING",
      index: true,
    },

    // 🔑 References
    reference: {
      type: String, // bank ref / card ref / internal ref
      index: true,
    },
    transactionId: {
      type: String, // gateway txn id (Stripe etc.)
      default: null,
    },
    transactionHash: {
      type: String, // crypto hash
      default: null,
    },

    // 🏦 Bank Details (optional)
    bankDetails: {
      bankName: String,
      accountNumber: String,
      iban: String,
      beneficiaryName: String,
    },

    // 💳 Card Details (optional)
    cardDetails: {
      last4: String,
      brand: String,
    },

    // 🪙 Crypto Details (optional)
    cryptoDetails: {
      fromWallet: String,
      toWallet: String,
      network: String,
    },

    // 📄 Extra Data
    metadata: {
      type: Object, // store raw gateway response
      default: {},
    },

    // ⚠️ Failure reason
    failureReason: {
      type: String,
      default: null,
    },

    // ⏱️ Tracking
    paidAt: {
      type: Date,
      default: null,
    },
    /** Set when primary purchase fulfillment starts (Stripe PI); prevents double portfolio/investment. */
    primaryFulfillmentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true, // createdAt, updatedAt
  }
);

module.exports = mongoose.model("PaymentTransaction", paymentTransactionSchema);