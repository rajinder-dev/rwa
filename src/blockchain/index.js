/**
 * Blockchain Service - switches between dummy and real API based on env.
 * Set BLOCKCHAIN_USE_REAL_API=true when real API is available.
 */

const USE_REAL_API = process.env.BLOCKCHAIN_USE_REAL_API === "true";

const dummyApi = require("./dummyApi");
const realApi = require("./realApi");
const {
  deploySharedInfrastructure,
  deployAssetToken,
} = require("./deployService");
const {
  ensureIdentityRegistered,
  isIdentityRegistered,
} = require("./identityService");

const api = USE_REAL_API ? realApi : dummyApi;

module.exports = {
  // Core transfer/query operations (dummy or real based on env)
  transferTokens: api.transferTokens.bind(api),
  // transferPayout: api.transferPayout.bind(api),
  transferUSDT: api.transferUSDT.bind(api),
  getTransactionStatus: api.getTransactionStatus.bind(api),
  getBalance: api.getBalance.bind(api),

  // Deployment operations (always use real contracts when called)
  deploySharedInfrastructure,
  deployAssetToken,

  // Identity operations (always use real contracts when called)
  ensureIdentityRegistered,
  isIdentityRegistered,
};
