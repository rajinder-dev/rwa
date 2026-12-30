const mongoose = require("mongoose");
const Portfolio = require("../models/Portfolio");
const Asset = require("../models/Asset");

const getBalance = async (userId, assetId) => {
  const doc = await Portfolio.findOne({
    userId: userId || null,
    assetId: new mongoose.Types.ObjectId(assetId),
  }).lean();
  return doc?.tokenAmount ?? 0;
};

const credit = async (userId, assetId, amount, session = null) => {
  const filter = {
    userId: userId || null,
    assetId: new mongoose.Types.ObjectId(assetId),
  };
  let query = Portfolio.findOne(filter);
  if (session) query = query.session(session);
  let doc = await query.exec();
  if (!doc) {
    doc = new Portfolio({
      userId: userId || null,
      assetId,
      tokenAmount: amount,
    });
    await doc.save({ session });
  } else {
    doc.tokenAmount += amount;
    await doc.save({ session });
  }
  return doc.tokenAmount;
};

const debit = async (userId, assetId, amount, session = null) => {
  const filter = {
    userId: userId || null,
    assetId: new mongoose.Types.ObjectId(assetId),
  };
  let query = Portfolio.findOne(filter);
  if (session) query = query.session(session);
  const doc = await query.exec();
  if (!doc) {
    throw new Error("Portfolio not found");
  }
  if (Number(doc.tokenAmount) < Number(amount)) {
    throw new Error("Insufficient token balance");
  }
  doc.tokenAmount -= Number(amount);
  await doc.save({ session });
  return doc.tokenAmount;
};

const ensureTreasuryInitialized = async (assetId) => {
  const asset = await Asset.findById(assetId).lean();
  if (!asset) throw new Error("Asset not found");
  const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
  if (totalSupply <= 0) throw new Error("Asset has no token supply");

  const existing = await Portfolio.findOne({
    userId: asset.createdBy,
    assetId: new mongoose.Types.ObjectId(assetId),
  });
  if (existing) return existing.tokenAmount;

  await Portfolio.create({
    userId: asset.createdBy,
    assetId,
    tokenAmount: totalSupply,
  });
  return totalSupply;
};

const transfer = async (fromUserId, toUserId, assetId, amount, session = null) => {
  await debit(fromUserId, assetId, amount, session);
  return credit(toUserId, assetId, amount, session);
};

/** Tokens not currently locked behind open sell orders. */
const getFreeBalance = async (userId, assetId) => {
  const doc = await Portfolio.findOne({
    userId: userId || null,
    assetId: new mongoose.Types.ObjectId(assetId),
  }).lean();
  if (!doc) return 0;
  const total = Number(doc.tokenAmount || 0);
  const reserved = Number(doc.reservedAmount || 0);
  return Math.max(0, total - reserved);
};

/**
 * Atomically lock `amount` tokens for a sell order. Throws if free balance is insufficient.
 * Single findOneAndUpdate so it is race-safe with or without Mongo transactions.
 */
const reserveTokens = async (userId, assetId, amount, session = null) => {
  const qty = Number(amount);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Reserve amount must be greater than zero");
  }
  const opts = session ? { session, new: true } : { new: true };
  const updated = await Portfolio.findOneAndUpdate(
    {
      userId: userId || null,
      assetId: new mongoose.Types.ObjectId(assetId),
      $expr: {
        $gte: [
          { $subtract: ["$tokenAmount", { $ifNull: ["$reservedAmount", 0] }] },
          qty,
        ],
      },
    },
    { $inc: { reservedAmount: qty } },
    opts
  );
  if (!updated) throw new Error("Insufficient free token balance");
  return Math.max(0, (updated.tokenAmount || 0) - (updated.reservedAmount || 0));
};

/** Release a previously held reservation (cancel/expire/partial residual). Clamps at zero. */
const releaseReservedTokens = async (userId, assetId, amount, session = null) => {
  const qty = Number(amount);
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const opts = session ? { session, new: true } : { new: true };
  const updated = await Portfolio.findOneAndUpdate(
    {
      userId: userId || null,
      assetId: new mongoose.Types.ObjectId(assetId),
      $expr: { $gte: [{ $ifNull: ["$reservedAmount", 0] }, qty] },
    },
    { $inc: { reservedAmount: -qty } },
    opts
  );
  if (!updated) {
    await Portfolio.updateOne(
      { userId: userId || null, assetId: new mongoose.Types.ObjectId(assetId) },
      { $set: { reservedAmount: 0 } },
      session ? { session } : {}
    );
    return 0;
  }
  return Math.max(0, (updated.tokenAmount || 0) - (updated.reservedAmount || 0));
};

/** Seller-side debit that also reduces the reservation in one atomic update. */
const debitReserved = async (userId, assetId, amount, session = null) => {
  const qty = Number(amount);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Debit amount must be greater than zero");
  }
  const opts = session ? { session, new: true } : { new: true };
  const updated = await Portfolio.findOneAndUpdate(
    {
      userId: userId || null,
      assetId: new mongoose.Types.ObjectId(assetId),
      $expr: {
        $and: [
          { $gte: ["$tokenAmount", qty] },
          { $gte: [{ $ifNull: ["$reservedAmount", 0] }, qty] },
        ],
      },
    },
    { $inc: { tokenAmount: -qty, reservedAmount: -qty } },
    opts
  );
  if (!updated) throw new Error("Reserved token balance too low");
  return updated.tokenAmount;
};

/** Seller -> buyer transfer that consumes the seller's reservation. */
const transferFromReserved = async (
  fromUserId,
  toUserId,
  assetId,
  amount,
  session = null
) => {
  await debitReserved(fromUserId, assetId, amount, session);
  return credit(toUserId, assetId, amount, session);
};

module.exports = {
  getBalance,
  getFreeBalance,
  credit,
  debit,
  ensureTreasuryInitialized,
  transfer,
  reserveTokens,
  releaseReservedTokens,
  debitReserved,
  transferFromReserved,
};
