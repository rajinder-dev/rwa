/**
 * Dummy Blockchain API - returns mock data for development.
 * Replace with real API calls when blockchain developer provides endpoints.
 *
 * Expected API contract (for future implementation):
 * - POST /transfer: { assetId, fromWallet, toWallet, amount } -> { success, txHash, blockNumber, status }
 * - GET /transaction/:txHash -> { txHash, status, blockNumber, confirmedAt }
 * - GET /balance/:walletAddress/:assetId -> { walletAddress, assetId, balance }
 */

const transferTokens = async (assetId, fromWallet, toWallet, amount) => {
  // TODO: Replace with real API call when blockchain developer provides it
  // const res = await fetch(`${process.env.BLOCKCHAIN_API_URL}/transfer`, {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify({ assetId, fromWallet, toWallet, amount }),
  // });
  // return await res.json();

  return {
    success: true,
    txHash: `0xdummy_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    blockNumber: Math.floor(Math.random() * 10000000) + 1000000,
    status: "CONFIRMED",
  };
};

const getTransactionStatus = async (txHash) => {
  // TODO: Replace with real API call
  return {
    txHash,
    status: "CONFIRMED",
    blockNumber: 12345678,
    confirmedAt: new Date().toISOString(),
  };
};

const getBalance = async (walletAddress, assetId) => {
  // TODO: Replace with real API call
  return {
    walletAddress,
    assetId,
    balance: 0,
  };
};

/**
 * Transfer payout (SAR/crypto) to user's blockchain wallet.
 * Platform treasury -> user wallet.
 */
// const transferPayout = async (assetId, fromWallet, toWallet, amount) => {
//   // TODO: Replace with real API when blockchain supports payout/stablecoin transfer
//   // Expected: POST /payout { toWallet, amount, currency, memo }
//   return {
//     success: true,
//     txHash: `0xpayout_${Date.now()}_${Math.random().toString(36).slice(2)}`,
//     blockNumber: Math.floor(Math.random() * 10000000) + 1000000,
//     status: "CONFIRMED",
//   };
// };

const transferUSDT = async (assetId, fromWallet, toWallet, amount) => {
  // TODO: Replace with real API when blockchain supports payout/stablecoin transfer
  // Expected: POST /payout { toWallet, amount, currency, memo }
  return {
    success: true,
    txHash: `0xpayout_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    blockNumber: Math.floor(Math.random() * 10000000) + 1000000,
    status: "CONFIRMED",
  };
};

module.exports = {
  transferTokens,
  // transferPayout,
  transferUSDT,
  getTransactionStatus,
  getBalance,
};
