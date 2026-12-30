const { required } = require("joi");
const mongoose = require("mongoose");
const {
  VERIFICATION_STATUS,
} = require("../applicationConstants");

const VaraVerficationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    passportNumber: { type: String, required: true },
    cryptoWalletAddress: { type: String, required: true },
    sourceOfFunds: { type: String, required: true },
    tradingExperience: { type: String },
    passportDoc: { type: String, default: null },
    proofOfFundsDoc: { type: String, default: null },
    proofOfAddressDoc: { type: String, default: null },
    status: { type: String,
      enum: Object.values(VERIFICATION_STATUS),
      default: VERIFICATION_STATUS[0], },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
    filesNeedToBeUpdated: { type: [String], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("VaraVerification", VaraVerficationSchema);
