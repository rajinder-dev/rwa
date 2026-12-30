/**
 * Real Blockchain API - interacts with deployed smart contracts via ethers.js.
 *
 * Uses RealEstateToken contracts (one per asset) for on-chain token transfers.
 * Platform wallet is the agent that can execute forcedTransfer for secondary trades.
 */

const Asset = require("../models/Asset");
const {
  getProvider,
  getTokenContract,
  getPlatformWalletAddress,
  parseContractError,
} = require("./contractService");
const { ensureIdentityRegistered } = require("./identityService");

/**
 * Transfer tokens on-chain for a given asset.
 *
 * - Primary purchase (from = platform wallet): uses token.transfer()
 * - Secondary trade (from != platform wallet): uses token.forcedTransfer()
 *
 * @param {string} assetId - MongoDB asset ID
 * @param {string} fromWallet - Sender wallet address
 * @param {string} toWallet - Receiver wallet address
 * @param {number} amount - Number of tokens (whole units, 0 decimals)
 * @returns {Promise<{ success, txHash, blockNumber, status }>}
 */
const transferTokens = async (assetId, fromWallet, toWallet, amount) => {
  try {
    const asset = await Asset.findById(assetId).select("deployment").lean();
    if (!asset?.deployment?.smartContract) {
      console.warn(
        `Asset ${assetId} has no on-chain contract. Skipping blockchain transfer.`,
      );
      return {
        success: false,
        txHash: null,
        blockNumber: null,
        status: "NO_CONTRACT",
      };
    }

    const tokenAddress = asset.deployment.smartContract;
    const token = getTokenContract(tokenAddress);
    const platformWallet = getPlatformWalletAddress();

    // Ensure receiver identity is registered before transfer
    await ensureIdentityRegistered(toWallet, 0);

    let tx;
    if (
      !fromWallet ||
      fromWallet.toLowerCase() === platformWallet.toLowerCase()
    ) {
      // Primary purchase: platform wallet transfers its own tokens
      tx = await token.transfer(toWallet, amount);
    } else {
      // Secondary trade: platform agent forces transfer between users
      // Also ensure sender identity is registered
      await ensureIdentityRegistered(fromWallet, 0);
      tx = await token.forcedTransfer(fromWallet, toWallet, amount);
    }

    const receipt = await tx.wait();

    return {
      success: true,
      txHash: receipt.hash,
      blockNumber: Number(receipt.blockNumber),
      status: "CONFIRMED",
    };
  } catch (err) {
    const message = parseContractError(err);
    console.error(`Blockchain transferTokens failed: ${message}`);
    return {
      success: false,
      txHash: null,
      blockNumber: null,
      status: "FAILED",
      error: message,
    };
  }
};

/**
 * Get on-chain token balance for a wallet.
 *
 * @param {string} walletAddress - Ethereum address
 * @param {string} assetId - MongoDB asset ID
 * @returns {Promise<{ walletAddress, assetId, balance }>}
 */
const getBalance = async (walletAddress, assetId) => {
  try {
    const asset = await Asset.findById(assetId).select("deployment").lean();
    if (!asset?.deployment?.smartContract) {
      return { walletAddress, assetId, balance: 0 };
    }

    const token = getTokenContract(asset.deployment.smartContract);
    const balance = await token.balanceOf(walletAddress);

    return {
      walletAddress,
      assetId,
      balance: Number(balance),
    };
  } catch (err) {
    console.error(`Blockchain getBalance failed: ${parseContractError(err)}`);
    return { walletAddress, assetId, balance: 0 };
  }
};

/**
 * Get transaction status from the blockchain.
 *
 * @param {string} txHash - Transaction hash
 * @returns {Promise<{ txHash, status, blockNumber, confirmedAt }>}
 */
const getTransactionStatus = async (txHash) => {
  try {
    const provider = getProvider();
    const receipt = await provider.getTransactionReceipt(txHash);

    if (!receipt) {
      return {
        txHash,
        status: "PENDING",
        blockNumber: null,
        confirmedAt: null,
      };
    }

    const block = await provider.getBlock(receipt.blockNumber);

    return {
      txHash,
      status: receipt.status === 1 ? "CONFIRMED" : "FAILED",
      blockNumber: Number(receipt.blockNumber),
      confirmedAt: block
        ? new Date(Number(block.timestamp) * 1000).toISOString()
        : new Date().toISOString(),
    };
  } catch (err) {
    console.error(
      `Blockchain getTransactionStatus failed: ${parseContractError(err)}`,
    );
    return {
      txHash,
      status: "UNKNOWN",
      blockNumber: null,
      confirmedAt: null,
    };
  }
};

/**
 * Transfer payout (stablecoin/fiat) to user's wallet.
 * Placeholder for future stablecoin integration.
 *
 * @param {string} toWallet
 * @param {number} amount
 * @param {string} currency
 * @param {string|null} memo
 * @returns {Promise<{ success, txHash, blockNumber, status }>}
 */
// const transferPayout = async (assetId, fromWallet, toWallet, amount) => {
//   // TODO: Implement when stablecoin contract is deployed.
//   // For now, fall back to dummy response.
//   // In production, this would call a stablecoin ERC-20 transfer.
//   const dummyApi = require("./dummyApi");
//   return dummyApi.transferPayout(assetId, fromWallet, toWallet, amount);
// };

const transferUSDT = async (assetId, fromWallet, toWallet, amount) => {
  // TODO: Implement when stablecoin contract is deployed.
  // For now, fall back to dummy response.
  // In production, this would call a stablecoin ERC-20 transfer.
  const dummyApi = require("./dummyApi");
  return dummyApi.transferUSDT(assetId, fromWallet, toWallet, amount);
};

module.exports = {
  transferTokens,
  // transferPayout,
  transferUSDT,
  getTransactionStatus,
  getBalance,
};
