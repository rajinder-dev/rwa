const mongoose = require("mongoose");
const Payout = require("../models/Payout");
const Portfolio = require("../models/Portfolio");
const Asset = require("../models/Asset");
const User = require("../models/User");
const Investment = require("../models/Investment");
const Transaction = require("../models/Transaction");
const blockchainService = require("../blockchain");
const {
  ASSET_VERIFICATION_STATUS,
  PAYOUT_TYPE,
  PAYOUT_STATUS,
  PAYOUT_DAY_MONTHLY,
  PAYOUT_DAY_QUARTERLY,
  PAYOUT_DAY_ANNUAL,
  PAYMENT_METHOD,
} = require("../applicationConstants");
const {
  getPreviousPayoutPeriod,
  computeDailyAccrualPayout,
} = require("../commonFunctions");

const paymentService = require("./paymentService");

const DEFAULT_PAYOUT_TYPE = PAYOUT_TYPE.RENTAL;

const getPeriodLabel = (date, frequency) => {
  const d = new Date(date);
  const freq = (frequency || "monthly").toLowerCase();
  if (freq.includes("quarter") || freq === "quarterly") {
    const q = Math.floor(d.getMonth() / 3) + 1;
    return `Q${q} ${d.getFullYear()}`;
  }
  if (freq.includes("annual") || freq.includes("year") || freq === "annual") {
    return `${d.getFullYear()}`;
  }
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
};

const getScheduledDate = (periodEndDate, frequency) => {
  const end = new Date(periodEndDate);
  const freq = (frequency || "monthly").toLowerCase();
  if (freq.includes("quarter") || freq === "quarterly") {
    end.setMonth(end.getMonth() + 1);
    end.setDate(PAYOUT_DAY_QUARTERLY);
  } else if (
    freq.includes("annual") ||
    freq.includes("year") ||
    freq === "annual"
  ) {
    end.setFullYear(end.getFullYear() + 1);
    end.setMonth(0);
    end.setDate(PAYOUT_DAY_ANNUAL);
  } else {
    end.setMonth(end.getMonth() + 1);
    end.setDate(PAYOUT_DAY_MONTHLY);
  }
  return end;
};

const computeAssetPayouts = async (asset, now = new Date()) => {
  const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
  if (totalSupply <= 0) return [];

  const totalAssetValue = asset.financialDetails?.totalAssetValue ?? 0;
  const rentalYield = asset.financialDetails?.rentalYield ?? 0;
  if (totalAssetValue <= 0 || rentalYield <= 0) return [];

  const dividendFrequency =
    asset.financialDetails?.dividendFrequency || "monthly";

  const { periodStart, periodEnd } = getPreviousPayoutPeriod(
    dividendFrequency,
    now,
  );
  const periodLabel = getPeriodLabel(periodStart, dividendFrequency);
  const scheduledDate = getScheduledDate(periodStart, dividendFrequency);
  const dailyYieldPerToken =
    (totalAssetValue * (rentalYield / 100)) / (365 * totalSupply);

  const [portfolios, primaryBuys, secondaryTrades] = await Promise.all([
    Portfolio.find({ assetId: asset._id, userId: { $ne: null } })
      .select("userId tokenAmount")
      .lean(),
    Investment.find({
      assetId: asset._id,
      createdAt: { $lt: now },
    })
      .select("userId tokensPurchased createdAt")
      .lean(),
    Transaction.find({
      assetId: asset._id,
      type: "SECONDARY_TRADE",
      status: "CONFIRMED",
      createdAt: { $lt: now },
    })
      .select("fromUserId toUserId tokens createdAt")
      .lean(),
  ]);

  const eventsByUser = new Map();
  const candidateUserIds = new Set();

  for (const inv of primaryBuys) {
    const uid = inv.userId.toString();
    candidateUserIds.add(uid);
    if (!eventsByUser.has(uid)) eventsByUser.set(uid, []);
    eventsByUser.get(uid).push({
      date: new Date(inv.createdAt),
      deltaTokens: inv.tokensPurchased,
    });
  }
  for (const tx of secondaryTrades) {
    const fromId = tx.fromUserId?.toString();
    const toId = tx.toUserId?.toString();
    if (fromId) {
      candidateUserIds.add(fromId);
      if (!eventsByUser.has(fromId)) eventsByUser.set(fromId, []);
      eventsByUser.get(fromId).push({
        date: new Date(tx.createdAt),
        deltaTokens: -tx.tokens,
      });
    }
    if (toId) {
      candidateUserIds.add(toId);
      if (!eventsByUser.has(toId)) eventsByUser.set(toId, []);
      eventsByUser.get(toId).push({
        date: new Date(tx.createdAt),
        deltaTokens: tx.tokens,
      });
    }
  }

  const balanceByUser = new Map();
  for (const p of portfolios) {
    const uid = p.userId.toString();
    balanceByUser.set(uid, p.tokenAmount);
    candidateUserIds.add(uid);
  }

  const rows = [];
  for (const uid of candidateUserIds) {
    const events = eventsByUser.get(uid) || [];
    const currentBalance = balanceByUser.get(uid) ?? 0;
    const deltasAfterPeriodEnd = events
      .filter((e) => e.date >= periodEnd)
      .reduce((s, e) => s + e.deltaTokens, 0);
    const balanceAtPeriodEnd = currentBalance - deltasAfterPeriodEnd;
    const inPeriodEvents = events.filter(
      (e) => e.date >= periodStart && e.date < periodEnd,
    );
    const inPeriodNetDelta = inPeriodEvents.reduce(
      (s, e) => s + e.deltaTokens,
      0,
    );
    const startingTokens = Math.max(0, balanceAtPeriodEnd - inPeriodNetDelta);

    const amount = computeDailyAccrualPayout({
      events: inPeriodEvents,
      startingTokens,
      periodStart,
      periodEnd,
      dailyYieldPerToken,
    });

    if (amount < 0.01) continue;

    rows.push({
      userId: new mongoose.Types.ObjectId(uid),
      assetId: asset._id,
      type: DEFAULT_PAYOUT_TYPE,
      period: periodLabel,
      periodEnd,
      tokens: Math.max(0, balanceAtPeriodEnd),
      amount: Math.round(amount * 100) / 100,
      currency: "SAR",
      scheduledDate,
      status: PAYOUT_STATUS[0],
    });
  }

  return rows;
};

const createScheduledPayouts = async () => {
  const assets = await Asset.find({
    status: {
      $in: [ASSET_VERIFICATION_STATUS[2], ASSET_VERIFICATION_STATUS[4]],
    },
    "financialDetails.rentalYield": { $gt: 0 },
    "financialDetails.totalAssetValue": { $gt: 0 },
    "financialDetails.dividendFrequency": { $exists: true, $ne: "" },
  })
    .select("_id financialDetails tokenEconomics")
    .lean();

  if (assets.length === 0) return { created: 0 };

  const assetIds = assets.map((a) => a._id);
  const existingPayouts = await Payout.find({ assetId: { $in: assetIds } })
    .select("userId assetId period")
    .lean();
  const existingKeySet = new Set(
    existingPayouts.map((p) => `${p.userId}|${p.assetId}|${p.period}`),
  );

  const now = new Date();
  const toInsert = [];
  for (const asset of assets) {
    const rows = await computeAssetPayouts(asset, now);
    for (const row of rows) {
      const key = `${row.userId}|${row.assetId}|${row.period}`;
      if (existingKeySet.has(key)) continue;
      toInsert.push(row);
      existingKeySet.add(key);
    }
  }

  if (toInsert.length === 0) return { created: 0 };

  await Payout.insertMany(toInsert);
  return { created: toInsert.length };
};

const recomputePendingPayouts = async ({ periodLabel, assetId } = {}) => {
  const filter = { status: PAYOUT_STATUS[0] };
  if (periodLabel) filter.period = periodLabel;
  if (assetId) filter.assetId = new mongoose.Types.ObjectId(assetId);

  const pending = await Payout.find(filter)
    .select("_id userId assetId period")
    .lean();
  if (pending.length === 0) return { updated: 0, skipped: 0 };

  const uniqueAssetIds = [
    ...new Set(pending.map((p) => p.assetId.toString())),
  ].map((s) => new mongoose.Types.ObjectId(s));
  const assets = await Asset.find({ _id: { $in: uniqueAssetIds } })
    .select("_id financialDetails tokenEconomics")
    .lean();
  const assetById = new Map(assets.map((a) => [a._id.toString(), a]));

  const now = new Date();
  const recomputedByKey = new Map();
  for (const asset of assets) {
    const rows = await computeAssetPayouts(asset, now);
    for (const r of rows) {
      const key = `${r.userId}|${r.assetId}|${r.period}`;
      recomputedByKey.set(key, r);
    }
  }

  const ops = [];
  let skipped = 0;
  for (const p of pending) {
    if (!assetById.has(p.assetId.toString())) {
      skipped += 1;
      continue;
    }
    const key = `${p.userId}|${p.assetId}|${p.period}`;
    const fresh = recomputedByKey.get(key);
    if (!fresh) {
      skipped += 1;
      continue;
    }
    ops.push({
      updateOne: {
        filter: { _id: p._id },
        update: {
          $set: {
            amount: fresh.amount,
            tokens: fresh.tokens,
          },
        },
      },
    });
  }

  if (ops.length === 0) return { updated: 0, skipped };
  await Payout.bulkWrite(ops);
  return { updated: ops.length, skipped };
};

const processDuePayouts = async () => {
  const today = new Date();
  today.setHours(23, 59, 59, 999);

  const pending = await Payout.find({
    status: PAYOUT_STATUS[0],
    scheduledDate: { $lte: today },
  })
    .populate("userId", "walletAddress")
    .populate("assetId", "basicInfo.assetName")
    .select("_id userId amount currency assetId period")
    .lean();

  if (pending.length === 0) return { paid: 0, failed: 0 };

  const transferOne = async (payout) => {
    const walletAddress =
      payout.userId?.walletAddress ??
      (payout.userId && typeof payout.userId === "object"
        ? payout.userId.walletAddress
        : null);
    if (!walletAddress || !String(walletAddress).trim()) {
      return {
        payoutId: payout._id,
        success: false,
        txHash: null,
        paidDate: null,
      };
    }
    const assetName =
      payout.assetId?.basicInfo?.assetName ??
      (payout.assetId && typeof payout.assetId === "object"
        ? payout.assetId.basicInfo?.assetName
        : null) ??
      payout.assetId;
    const memo = `Payout: ${assetName} - ${payout.period || ""}`.trim();
    try {
      const asset = await Asset.findById(payout.assetId)
        .select("_id createdBy")
        .populate("createdBy", "_id walletAddress");

      const toWallet = walletAddress;
      const fromWallet = asset?.createdBy?.walletAddress;

      const toUserId = payout.userId?._id?.toString();
      const fromUserId = asset?.createdBy?._id.toString();

      const pricePerToken = payout.assetId?.tokenEconomics?.tokenPriceUSD;
      const tokenAmount = payout.tokens;
      const totalAmount = payout.amount;
      const executionPricePerToken = pricePerToken;

      // const result = await blockchainService.transferPayout(
      //   payout.assetId.toString(),
      //   fromWallet,
      //   toWallet,
      //   payout.amount,
      // );
      // const success = result?.success === true && result?.txHash;
      // if (success == false) {
      //   return {
      //     success: false,
      //   };
      // }

      const payment = await paymentService.processPayment(
        {
          userId: toUserId,
          assetId: payout.assetId,
          ownerId: fromUserId,
          tokenAmount: tokenAmount,
          pricePerToken: executionPricePerToken,
          amount: totalAmount,
          fromWallet: fromWallet,
          toWallet: toWallet,
        },
        totalAmount,
        PAYMENT_METHOD.CRYPTO_WALLET,
      );
      if (!payment.success) {
        return {
          success: false,
        };
      }
      return {
        payoutId: payout._id,
        success: payment.success,
        txHash: payment.success ? payment.data.reference : null,
        paidDate: payment.success ? new Date() : null,
        paymentId: payment.success ? payment.data.paymentId : null,
      };
    } catch (err) {
      console.warn(
        `Payout ${payout._id} blockchain transfer failed:`,
        err.message,
      );
      return {
        payoutId: payout._id,
        success: false,
        txHash: null,
        paidDate: null,
      };
    }
  };

  const results = await Promise.all(pending.map(transferOne));

  const successful = results.filter((r) => r.success);
  if (successful.length > 0) {
    const payoutBulkOps = successful.map((r) => ({
      updateOne: {
        filter: { _id: r.payoutId },
        update: {
          status: PAYOUT_STATUS[1],
          paidDate: r.paidDate || new Date(),
          txHash: r.txHash || undefined,
          paymentId: r.paymentId || undefined,
        },
      },
    }));
    await Payout.bulkWrite(payoutBulkOps);
  }

  const failed = results.length - successful.length;
  return { paid: successful.length, failed };
};

const getIncomeOverview = async (userId) => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [totalAgg, monthAgg, upcomingAgg, streamsAgg] = await Promise.all([
    Payout.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(userId),
          status: PAYOUT_STATUS[1],
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Payout.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(userId),
          status: PAYOUT_STATUS[1],
          paidDate: { $gte: startOfMonth },
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Payout.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(userId),
          status: PAYOUT_STATUS[0],
          scheduledDate: { $gte: now },
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    // Payout.distinct("assetId", {
    //   userId: new mongoose.Types.ObjectId(userId),
    //   status: PAYOUT_STATUS[0],
    //   scheduledDate: { $gte: now },
    // }),
    Portfolio.find({
      userId: new mongoose.Types.ObjectId(userId),
      tokenAmount: { $gt: 0 },
      reservedAmount: { $lte: 0 },
    }),
    // Asset.find({
    //   status: ASSET_VERIFICATION_STATUS[2],
    //   createdBy: new mongoose.Types.ObjectId(userId),
    // }),
  ]);

  return {
    totalIncomeEarned: totalAgg[0]?.total ?? 0,
    thisMonth: monthAgg[0]?.total ?? 0,
    nextPayoutsEst: upcomingAgg[0]?.total ?? 0,
    activeStreams: streamsAgg?.length ?? 0,
  };
};

const getIncomeTrend = async (userId, months = 12) => {
  const start = new Date();
  start.setMonth(start.getMonth() - months);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  const pipeline = [
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        status: PAYOUT_STATUS[1],
        paidDate: { $gte: start },
      },
    },
    {
      $group: {
        _id: {
          year: { $year: "$paidDate" },
          month: { $month: "$paidDate" },
        },
        amount: { $sum: "$amount" },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
  ];

  const result = await Payout.aggregate(pipeline);
  return result.map((r) => ({
    month: `${r._id.year}-${String(r._id.month).padStart(2, "0")}`,
    amount: Math.round(r.amount * 100) / 100,
  }));
};

const formatPayoutRow = (p) => {
  const asset = p.assetId;
  const assetId =
    asset?._id?.toString?.() ||
    (typeof asset === "object" ? asset?.toString?.() : asset);
  return {
    _id: p._id,
    asset: {
      assetId,
      name: asset?.basicInfo?.assetName ?? "-",
      imageUrl: asset?.assetImages?.mainImage?.fileUrl ?? null,
      category: asset?.assetCategory?.name ?? null,
    },
    type: (p.type || DEFAULT_PAYOUT_TYPE)
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    period: p.period,
    tokens: p.tokens,
    amount: p.amount,
    currency: p.currency || "SAR",
    date: p.paidDate
      ? new Date(p.paidDate).toISOString().split("T")[0]
      : p.scheduledDate
        ? new Date(p.scheduledDate).toISOString().split("T")[0]
        : null,
    status:
      p.status === PAYOUT_STATUS[1]
        ? "Paid"
        : p.status === PAYOUT_STATUS[0]
          ? "Scheduled"
          : p.status,
  };
};

const getPayoutHistory = async (userId, opts = {}) => {
  const { page = 1, limit = 20, assetId, type, from, to } = opts;
  const skip = (page - 1) * limit;

  const filter = {
    userId: new mongoose.Types.ObjectId(userId),
    status: PAYOUT_STATUS[1],
  };
  if (assetId) filter.assetId = new mongoose.Types.ObjectId(assetId);
  if (type) filter.type = type;
  if (from) filter.paidDate = { ...filter.paidDate, $gte: new Date(from) };
  if (to) filter.paidDate = { ...filter.paidDate, $lte: new Date(to) };

  const [items, total] = await Promise.all([
    Payout.find(filter)
      .populate({
        path: "assetId",
        select: "basicInfo assetImages assetCategory",
        populate: { path: "assetCategory", select: "name" },
      })
      .sort({ paidDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payout.countDocuments(filter),
  ]);

  return {
    items: items.map(formatPayoutRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
};

const getUpcomingSchedule = async (userId, opts = {}) => {
  const { page = 1, limit = 20, assetId, type } = opts;
  const skip = (page - 1) * limit;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filter = {
    userId: new mongoose.Types.ObjectId(userId),
    status: PAYOUT_STATUS[0],
    scheduledDate: { $gte: today },
  };
  if (assetId) filter.assetId = new mongoose.Types.ObjectId(assetId);
  if (type) filter.type = type;

  const [items, total] = await Promise.all([
    Payout.find(filter)
      .populate({
        path: "assetId",
        select: "basicInfo assetImages assetCategory",
        populate: { path: "assetCategory", select: "name" },
      })
      .sort({ scheduledDate: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payout.countDocuments(filter),
  ]);

  return {
    items: items.map(formatPayoutRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
};

const getMyPayouts = async (req) => {
  const userId = req.user.id;
  const view = req.query.view;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const opts = {
    page,
    limit,
    assetId: req.query.assetId,
    type: req.query.type,
  };

  if (view === "overview") {
    const data = await getIncomeOverview(userId);
    return { message: "Payout overview fetched successfully", data };
  }
  if (view === "trend") {
    const data = await getIncomeTrend(userId, parseInt(req.query.months) || 12);
    return { message: "Income trend fetched successfully", data };
  }
  if (view === "history") {
    const data = await getPayoutHistory(userId, {
      ...opts,
      from: req.query.from,
      to: req.query.to,
    });
    return { message: "Payout history fetched successfully", data };
  }
  if (view === "upcoming") {
    const data = await getUpcomingSchedule(userId, opts);
    return { message: "Upcoming schedule fetched successfully", data };
  }

  const [overview, trend, history, upcoming] = await Promise.all([
    getIncomeOverview(userId),
    getIncomeTrend(userId, 12),
    getPayoutHistory(userId, { page: 1, limit: 10 }),
    getUpcomingSchedule(userId, { page: 1, limit: 10 }),
  ]);

  return {
    message: "Payouts fetched successfully",
    data: {
      overview,
      trend,
      history,
      upcoming,
    },
  };
};

const getMyWallet = async (req) => {
  const userId = req.user.id;
  const [user, totalPaidAgg] = await Promise.all([
    User.findById(userId)
      .select("walletAddress walletVerified walletBalance")
      .lean(),
    Payout.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(userId),
          status: PAYOUT_STATUS[1],
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  return {
    message: "Wallet fetched successfully",
    data: {
      walletAddress: user?.walletAddress ?? null,
      walletVerified: user?.walletVerified ?? false,
      walletBalance: user?.walletBalance ?? 0,
      totalEarned: totalPaidAgg[0]?.total ?? 0,
    },
  };
};

const requestWithdrawal = async () => ({
  message:
    "Withdrawal requests are processed separately. Your available balance is in walletBalance.",
  data: null,
});

module.exports = {
  createScheduledPayouts,
  recomputePendingPayouts,
  processDuePayouts,
  getIncomeOverview,
  getIncomeTrend,
  getPayoutHistory,
  getUpcomingSchedule,
  getMyPayouts,
  getMyWallet,
  requestWithdrawal,
};
