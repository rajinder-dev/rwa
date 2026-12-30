const { success, error } = require("../utils/response");
const tokenService = require("../blockchain/tokenService");
const { parseContractError } = require("../blockchain/contractService");

// ── Read Operations ─────────────────────────────────────────────────────

const getTokenInfoController = async (req, res) => {
  try {
    const data = await tokenService.getTokenInfo(req.params.assetId);
    success(res, data, "Token info retrieved");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const getWalletBalanceController = async (req, res) => {
  try {
    const data = await tokenService.getWalletBalance(
      req.params.assetId,
      req.params.walletAddress
    );
    success(res, data, "Balance retrieved");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const getPropertyMetadataController = async (req, res) => {
  try {
    const data = await tokenService.getPropertyMetadata(req.params.assetId);
    success(res, data, "Property metadata retrieved");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

// ── Write Operations ────────────────────────────────────────────────────

const mintTokensController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { toWallet, amount } = req.body;
    const data = await tokenService.mintTokens(assetId, toWallet, amount);
    success(res, data, "Tokens minted successfully");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const burnTokensController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { fromWallet, amount } = req.body;
    const data = await tokenService.burnTokens(assetId, fromWallet, amount);
    success(res, data, "Tokens burned successfully");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const transferTokensController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { fromWallet, toWallet, amount } = req.body;
    const data = await tokenService.transferTokens(assetId, fromWallet, toWallet, amount);
    success(res, data, "Tokens transferred successfully");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const freezeWalletController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { walletAddress, freeze } = req.body;
    const data = await tokenService.freezeWallet(assetId, walletAddress, freeze);
    const msg = freeze ? "Wallet frozen" : "Wallet unfrozen";
    success(res, data, msg);
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const freezePartialTokensController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { walletAddress, amount } = req.body;
    const data = await tokenService.freezePartialTokens(assetId, walletAddress, amount);
    success(res, data, "Tokens frozen successfully");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const unfreezePartialTokensController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { walletAddress, amount } = req.body;
    const data = await tokenService.unfreezePartialTokens(assetId, walletAddress, amount);
    success(res, data, "Tokens unfrozen successfully");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const pauseTokenController = async (req, res) => {
  try {
    const data = await tokenService.pauseToken(req.params.assetId);
    success(res, data, "Token paused");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const unpauseTokenController = async (req, res) => {
  try {
    const data = await tokenService.unpauseToken(req.params.assetId);
    success(res, data, "Token unpaused");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const updateValuationController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { newValuation } = req.body;
    const data = await tokenService.updateValuation(assetId, newValuation);
    success(res, data, "Valuation updated on-chain");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

const recoverWalletController = async (req, res) => {
  try {
    const { assetId } = req.params;
    const { lostWallet, newWallet, investorOnchainID } = req.body;
    const data = await tokenService.recoverWallet(
      assetId, lostWallet, newWallet, investorOnchainID
    );
    success(res, data, "Wallet recovery successful");
  } catch (err) {
    error(res, parseContractError(err));
  }
};

module.exports = {
  getTokenInfoController,
  getWalletBalanceController,
  getPropertyMetadataController,
  mintTokensController,
  burnTokensController,
  transferTokensController,
  freezeWalletController,
  freezePartialTokensController,
  unfreezePartialTokensController,
  pauseTokenController,
  unpauseTokenController,
  updateValuationController,
  recoverWalletController,
};
