const mongoose = require("mongoose");

const PlatformConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      required: true,
      default: "blockchain_infra",
    },
    identityRegistryAddress: { type: String, required: true },
    identityRegistryStorageAddress: { type: String, required: true },
    claimTopicsRegistryAddress: { type: String, required: true },
    trustedIssuersRegistryAddress: { type: String, required: true },
    mockIdentityAddress: { type: String, required: true },
    roleManagerAddress: { type: String, required: true },
    platformWalletAddress: { type: String, required: true },
    chainId: { type: Number, required: true },
    deployedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PlatformConfig", PlatformConfigSchema);
