/**
 * One-time script to deploy shared blockchain infrastructure.
 *
 * Usage:
 *   node src/scripts/deployInfrastructure.js
 *
 * Prerequisites:
 *   - MongoDB running (MONGO_URI in .env)
 *   - Blockchain node running (BLOCKCHAIN_RPC_URL in .env)
 *   - Platform wallet funded (PLATFORM_PRIVATE_KEY in .env)
 *
 * This script is idempotent: re-running it when infra is already deployed
 * will just print the existing config and exit.
 */

require("dotenv").config();

const mongoose = require("mongoose");
const { deploySharedInfrastructure } = require("../blockchain/deployService");

const run = async () => {
  try {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
      console.error("ERROR: MONGO_URI not set in .env");
      process.exit(1);
    }

    if (!process.env.BLOCKCHAIN_RPC_URL) {
      console.error("ERROR: BLOCKCHAIN_RPC_URL not set in .env");
      process.exit(1);
    }

    if (!process.env.PLATFORM_PRIVATE_KEY) {
      console.error("ERROR: PLATFORM_PRIVATE_KEY not set in .env");
      process.exit(1);
    }

    console.log("Connecting to MongoDB...");
    await mongoose.connect(mongoUri);
    console.log("MongoDB connected.\n");

    const config = await deploySharedInfrastructure();

    console.log("\n=== Shared Infrastructure Addresses ===");
    console.log(`RoleManager:              ${config.roleManagerAddress}`);
    console.log(`IdentityRegistry:         ${config.identityRegistryAddress}`);
    console.log(`IdentityRegistryStorage:  ${config.identityRegistryStorageAddress}`);
    console.log(`ClaimTopicsRegistry:      ${config.claimTopicsRegistryAddress}`);
    console.log(`TrustedIssuersRegistry:   ${config.trustedIssuersRegistryAddress}`);
    console.log(`MockIdentity:             ${config.mockIdentityAddress}`);
    console.log(`Platform Wallet:          ${config.platformWalletAddress}`);
    console.log(`Chain ID:                 ${config.chainId}`);
    console.log("========================================\n");

    console.log("Done! You can now set BLOCKCHAIN_USE_REAL_API=true in .env");
  } catch (err) {
    console.error("Deployment failed:", err.message);
    console.error(err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
};

run();
