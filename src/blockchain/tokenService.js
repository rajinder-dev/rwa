/**
 * Token Service - high-level operations on deployed RealEstateToken contracts.
 *
 * All functions require the asset to have a deployed smart contract.
 * Used by the blockchain controller for admin/owner-facing APIs.
 */

const Asset = require("../models/Asset");
const {
  getTokenContract,
  getPlatformWalletAddress,
  parseContractError,
} = require("./contractService");
const { ensureIdentityRegistered } = require("./identityService");

/**
 * Helper: load token contract for an asset.
 */
const getTokenForAsset = async (assetId) => {
  const asset = await Asset.findById(assetId).select("deployment tokenEconomics basicInfo").lean();
  if (!asset) throw new Error("Asset not found");
  if (!asset.deployment?.smartContract) {
    throw new Error("Asset does not have a deployed token contract");
  }
  return {
    token: getTokenContract(asset.deployment.smartContract),
    asset,
  };
};

/**
 * Get full token info for an asset (on-chain + DB).
 */
const getTokenInfo = async (assetId) => {
  const { token, asset } = await getTokenForAsset(assetId);

  const [name, symbol, totalSupply, paused, decimals] = await Promise.all([
    token.name(),
    token.symbol(),
    token.totalSupply(),
    token.paused(),
    token.decimals(),
  ]);

  const platformWallet = getPlatformWalletAddress();
  const treasuryBalance = await token.balanceOf(platformWallet);

  return {
    assetId,
    tokenAddress: asset.deployment.smartContract,
    name,
    symbol,
    decimals: Number(decimals),
    totalSupply: Number(totalSupply),
    treasuryBalance: Number(treasuryBalance),
    circulatingSupply: Number(totalSupply) - Number(treasuryBalance),
    paused,
  };
};

/**
 * Get token balance for a specific wallet.
 */
const getWalletBalance = async (assetId, walletAddress) => {
  const { token } = await getTokenForAsset(assetId);
  const balance = await token.balanceOf(walletAddress);
  const frozen = await token.getFrozenTokens(walletAddress);
  const isFrozen = await token.isFrozen(walletAddress);

  return {
    walletAddress,
    assetId,
    balance: Number(balance),
    frozenTokens: Number(frozen),
    availableBalance: Number(balance) - Number(frozen),
    isFrozen,
  };
};

/**
 * Mint tokens to a wallet address.
 */
const mintTokens = async (assetId, toWallet, amount) => {
  const { token } = await getTokenForAsset(assetId);
  await ensureIdentityRegistered(toWallet, 0);

  const tx = await token.mint(toWallet, amount);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    toWallet,
    amount,
  };
};

/**
 * Burn tokens from a wallet address.
 */
const burnTokens = async (assetId, fromWallet, amount) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.burn(fromWallet, amount);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    fromWallet,
    amount,
  };
};

/**
 * Transfer tokens (primary from treasury or forced between wallets).
 */
const transferTokens = async (assetId, fromWallet, toWallet, amount) => {
  const { token } = await getTokenForAsset(assetId);
  const platformWallet = getPlatformWalletAddress();

  await ensureIdentityRegistered(toWallet, 0);

  let tx;
  const effectiveFrom = fromWallet || platformWallet;

  // Check if the signer (platform wallet) is also the sender
  if (effectiveFrom.toLowerCase() === platformWallet.toLowerCase()) {
    // Platform wallet is the sender — check if it has enough balance
    const balance = await token.balanceOf(platformWallet);
    if (balance >= amount) {
      tx = await token.transfer(toWallet, amount);
    } else {
      // Platform wallet doesn't hold tokens — this shouldn't happen in normal flow
      throw new Error(`Platform wallet has insufficient balance (${balance}) to transfer ${amount} tokens`);
    }
  } else {
    // Secondary trade or transfer from another wallet — use forcedTransfer (agent privilege)
    await ensureIdentityRegistered(effectiveFrom, 0);
    tx = await token.forcedTransfer(effectiveFrom, toWallet, amount);
  }

  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    fromWallet: fromWallet || platformWallet,
    toWallet,
    amount,
  };
};

/**
 * Freeze a wallet address (block all transfers).
 */
const freezeWallet = async (assetId, walletAddress, freeze) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.setAddressFrozen(walletAddress, freeze);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    walletAddress,
    frozen: freeze,
  };
};

/**
 * Freeze partial tokens for a wallet.
 */
const freezePartialTokens = async (assetId, walletAddress, amount) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.freezePartialTokens(walletAddress, amount);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    walletAddress,
    frozenAmount: amount,
  };
};

/**
 * Unfreeze partial tokens for a wallet.
 */
const unfreezePartialTokens = async (assetId, walletAddress, amount) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.unfreezePartialTokens(walletAddress, amount);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    walletAddress,
    unfrozenAmount: amount,
  };
};

/**
 * Pause all transfers for a token.
 */
const pauseToken = async (assetId) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.pause();
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    paused: true,
  };
};

/**
 * Unpause all transfers for a token.
 */
const unpauseToken = async (assetId) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.unpause();
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    paused: false,
  };
};

/**
 * Update property valuation on-chain.
 */
const updateValuation = async (assetId, newValuation) => {
  const { token } = await getTokenForAsset(assetId);

  const tx = await token.updatePropertyValuation(newValuation);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    newValuation,
  };
};

/**
 * Recover tokens from a lost wallet to a new wallet.
 */
const recoverWallet = async (assetId, lostWallet, newWallet, investorOnchainID) => {
  const { token } = await getTokenForAsset(assetId);
  await ensureIdentityRegistered(newWallet, 0);

  const tx = await token.recoveryAddress(lostWallet, newWallet, investorOnchainID);
  const receipt = await tx.wait();

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    lostWallet,
    newWallet,
  };
};

/**
 * Get on-chain property metadata.
 */
const getPropertyMetadata = async (assetId) => {
  const { token, asset } = await getTokenForAsset(assetId);

  const metadata = await token.propertyMetadata();

  return {
    assetId,
    tokenAddress: asset.deployment.smartContract,
    propertyAddress: metadata[0],
    valuation: Number(metadata[1]),
    totalTokens: Number(metadata[2]),
    ipfsHash: metadata[3],
    assetOwner: metadata[4],
    registeredAt: Number(metadata[5]),
    isRegistered: metadata[6],
  };
};

module.exports = {
  getTokenInfo,
  getWalletBalance,
  mintTokens,
  burnTokens,
  transferTokens,
  freezeWallet,
  freezePartialTokens,
  unfreezePartialTokens,
  pauseToken,
  unpauseToken,
  updateValuation,
  recoverWallet,
  getPropertyMetadata,
};
