const { success, error } = require("../utils/response");
const { MESSAGES } = require("../applicationConstants");
const {
  getLinkNonce,
  verifyAndLink,
  unlinkWallet,
} = require("../services/walletService");

const requestNonce = async (req, res, next) => {
  try {
    const data = await getLinkNonce(req);
    success(res, data, "Wallet nonce generated successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const linkWallet = async (req, res, next) => {
  try {
    const data = await verifyAndLink(req);
    success(res, data, "Wallet linked successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const disconnectWallet = async (req, res, next) => {
  try {
    const data = await unlinkWallet(req);
    success(res, null, "Wallet disconnected successfully");
  } catch (err) {
    error(res, err.message);
  }
};

module.exports = {
  requestNonce,
  linkWallet,
  disconnectWallet,
};
