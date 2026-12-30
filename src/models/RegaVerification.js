const { required } = require("joi");
const mongoose = require("mongoose");
const { VERIFICATION_STATUS } = require("../applicationConstants");

const RegaVerficationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    assetId: { type: String, required: true },
    ownerName: { type: String, required: true },
    // lastName: { type: String, required: true },
    crNumber: { type: String, required: true },
    deedNumber: { type: String, required: true },
    location: { type: Object, required: true },
    regaCertificate: { type: Object, default: null },
    propertyType: { type: String, required: true },
    status: { type: String,
      enum: Object.values(VERIFICATION_STATUS),
      default: VERIFICATION_STATUS[0], },
    verifiedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
    filesNeedToBeUpdated: { type: [String], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RegaVerification", RegaVerficationSchema);
