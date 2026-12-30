const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { PLATFORM_CONFIG } = require("../applicationConstants");

const platformSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: PLATFORM_CONFIG,
    },
    newUserRegistration: { type: Boolean, default: true },
    assetListingApproval: { type: Boolean, default: true },
    kycVerification: { type: Boolean, default: true },
    maintenanceMode: { type: Boolean, default: false },
    platformFee: { type: Number, default: 2.5 },
    minimumInvestment: { type: Number, default: 100 },

    twoFactoAuthenticationForAdmin: { type: Boolean, default: true },
    emailVerification: { type: Boolean, default: true },
    thirdPartyApiAccess: { type: Boolean, default: true },
    sessionTimeout: { type: Number, default: 30 },
    maxLoginAttempts: { type: Number, default: 5 },

    bankName: { type: String, default: null },
    bankAccountNumber: { type: String, default: null },
    bankIban: { type: String, default: null },
    bankBeneficiaryName: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Platform", platformSchema);
