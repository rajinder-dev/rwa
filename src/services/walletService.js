const crypto = require("crypto");
const { ethers } = require("ethers");
const User = require("../models/User");


// Generate nonce
const getLinkNonce = async (req) => {
  const userId = req.user.id;

  const nonce = crypto.randomBytes(16).toString("hex");

  await User.findByIdAndUpdate(userId, {
    walletNonce: nonce,
  });

  return {
    nonce,
    message: `Sign this message to link wallet. Nonce: ${nonce}`,
  };
};


// Verify signature and link wallet
const verifyAndLink = async (req) => {
  const userId = req.user.id;
  const { address, message, signature } = req.body;

  const user = await User.findById(userId);

  // if (!user.walletNonce) {
  //   throw new Error("Nonce not found");
  // }
  const isWalletAlreadyLinked = await User.findOne({ walletAddress: address, _id: { $ne: userId } });
  if (isWalletAlreadyLinked) {
    throw new Error("This wallet is already linked to another account");
  }
  // const message = `Sign this message to link wallet. Nonce: ${user.walletNonce}`;

  const recoveredAddress = ethers.verifyMessage(message, signature);

  if (recoveredAddress.toLowerCase() !== address.toLowerCase()) {
    throw new Error("Invalid wallet signature");
  }

  user.walletAddress = address;
  user.walletNonce = null;
  user.walletVerifiedAt = new Date();
  user.walletVerified = true;

  await user.save();

  return {
    walletAddress: user.walletAddress,
    verfiedAt: user.walletVerifiedAt,
  };
};


// Disconnect wallet
const unlinkWallet = async (req) => {
  const userId = req.user.id;

  await User.findByIdAndUpdate(userId, {
    $unset: { walletAddress: 1 },
    walletVerified: false,
    walletVerifiedAt: null,
  });

  return true;
};


module.exports = {
  getLinkNonce,
  verifyAndLink,
  unlinkWallet,
};