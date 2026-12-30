const mongoose = require("mongoose");
const Portfolio = require("../models/Portfolio");
const Asset = require("../models/Asset");
const PortfolioSnapshot = require("../models/PortfolioSnapshot");

/**
 * Compute total portfolio value for a user (tokens × current price per asset).
 * Uses Portfolio.tokenAmount as source of truth.
 */
const computePortfolioValue = async (userId) => {
  const uid = new mongoose.Types.ObjectId(userId);

  const [portfolios, assets] = await Promise.all([
    Portfolio.find({ userId: uid, tokenAmount: { $gt: 0 } }).lean(),
    Asset.find({}).select("tokenEconomics assetCategory").lean(),
  ]);

  const assetMap = Object.fromEntries(assets.map((a) => [a._id.toString(), a]));

  let totalValue = 0;
  portfolios.forEach((p) => {
    const tokens = p.tokenAmount ?? 0;
    const asset = assetMap[p.assetId?.toString()];
    const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
    totalValue += tokens * price;
  });

  return Math.round(totalValue * 100) / 100;
};

/**
 * Compute portfolio value for one user from pre-fetched data (no DB calls).
 * Uses Portfolio.tokenAmount as source of truth.
 */
const computeValueFromData = (uidStr, portfoliosByUser, assetMap) => {
  const portfolios = portfoliosByUser[uidStr] ?? [];

  let totalValue = 0;
  portfolios.forEach((p) => {
    const tokens = p.tokenAmount ?? 0;
    const asset = assetMap[p.assetId?.toString()];
    const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
    totalValue += tokens * price;
  });

  return Math.round(totalValue * 100) / 100;
};

/**
 * Create daily snapshots for yesterday for all users with portfolio activity.
 * Uses bulk fetches and bulkWrite - no DB queries inside loops.
 * Uses Portfolio.tokenAmount as source of truth.
 */
const createDailySnapshots = async () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);

  const userIds = (
    await Portfolio.distinct("userId", { tokenAmount: { $gt: 0 }, userId: { $ne: null } })
  )
    .filter(Boolean)
    .map((id) => id.toString());

  if (userIds.length === 0) {
    return { created: 0 };
  }

  const userIdObjIds = userIds.map((id) => new mongoose.Types.ObjectId(id));

  const [portfolios, assets] = await Promise.all([
    Portfolio.find({ userId: { $in: userIdObjIds }, tokenAmount: { $gt: 0 } }).lean(),
    Asset.find({}).select("tokenEconomics assetCategory").lean(),
  ]);

  const assetMap = Object.fromEntries(assets.map((a) => [a._id.toString(), a]));

  const portfoliosByUser = {};
  portfolios.forEach((p) => {
    const uidStr = p.userId?.toString();
    if (uidStr) {
      if (!portfoliosByUser[uidStr]) portfoliosByUser[uidStr] = [];
      portfoliosByUser[uidStr].push(p);
    }
  });

  const ops = userIds.map((uidStr) => {
    const totalValue = computeValueFromData(uidStr, portfoliosByUser, assetMap);
    return {
      updateOne: {
        filter: {
          userId: new mongoose.Types.ObjectId(uidStr),
          snapshotDate: yesterday,
        },
        update: { $set: { totalValue } },
        upsert: true,
      },
    };
  });

  const result = await PortfolioSnapshot.bulkWrite(ops);

  return {
    created: result.upsertedCount + result.modifiedCount,
  };
};

/**
 * Get snapshot totalValue for a user on a given date. Date is normalized to start of day.
 */
const getSnapshotForDate = async (userId, date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);

  const snapshot = await PortfolioSnapshot.findOne({
    userId: new mongoose.Types.ObjectId(userId),
    snapshotDate: d,
  }).lean();

  return snapshot?.totalValue ?? null;
};

module.exports = {
  computePortfolioValue,
  createDailySnapshots,
  getSnapshotForDate,
};
