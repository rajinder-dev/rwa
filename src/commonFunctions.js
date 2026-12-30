const mongoose = require("mongoose");
// const { Asset, Investment, Transaction, Payout } = require("../models");
const Asset = require("./models/Asset");
const Investment = require("./models/Investment");
const Transaction = require("./models/Transaction");
const Payout = require("./models/Payout");
const { getSignObjectS3 } = require("./config/aws.js");

const round = (num) => Math.round(num * 100) / 100;

const sum = (arr, key) => arr.reduce((acc, item) => acc + (item[key] || 0), 0);

/** ================= DB HELPERS ================= */

const getAsset = (assetId) => {
  return Asset.findById(assetId)
    .populate("assetCategory", "name")
    .populate("basicInfo.completeAddress.country", "name")
    .populate("basicInfo.completeAddress.state", "name")
    .populate("basicInfo.completeAddress.city", "name")
    .lean();
};

const getPrimaryInvestments = (userId, assetId) => {
  return Investment.find({ userId, assetId }).sort({ createdAt: 1 }).lean();
};

const getSecondaryTransactions = (assetId, userIdStr) => {
  return Transaction.find({
    assetId,
    type: "SECONDARY_TRADE",
    status: "CONFIRMED",
    $or: [{ fromUserId: userIdStr }, { toUserId: userIdStr }],
  })
    .sort({ createdAt: 1 })
    .lean();
};

const getYearlyPayouts = (userId, assetId, start, end) => {
  return Payout.find({
    userId,
    assetId,
    status: "Paid",
    paidDate: { $ne: null, $gte: start, $lte: end },
  })
    .select("amount type paidDate")
    .lean();
};

/** ================= PAYOUT PERIOD HELPERS ================= */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const getCurrentPayoutPeriod = (dividendFrequency, now = new Date()) => {
  const freq = (dividendFrequency || "monthly").toLowerCase();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  let periodStart, periodEnd, periodsPerYear;

  if (freq.includes("quarter")) {
    periodsPerYear = 4;
    const q = Math.floor(m / 3);
    periodStart = new Date(Date.UTC(y, q * 3, 1));
    periodEnd = new Date(Date.UTC(y, q * 3 + 3, 1));
  } else if (freq.includes("annual") || freq.includes("year")) {
    periodsPerYear = 1;
    periodStart = new Date(Date.UTC(y, 0, 1));
    periodEnd = new Date(Date.UTC(y + 1, 0, 1));
  } else {
    periodsPerYear = 12;
    periodStart = new Date(Date.UTC(y, m, 1));
    periodEnd = new Date(Date.UTC(y, m + 1, 1));
  }

  return { periodStart, periodEnd, periodsPerYear };
};

const getPreviousPayoutPeriod = (dividendFrequency, now = new Date()) => {
  const freq = (dividendFrequency || "monthly").toLowerCase();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  let periodStart, periodEnd, periodsPerYear;

  if (freq.includes("quarter")) {
    periodsPerYear = 4;
    const currentQ = Math.floor(m / 3);
    const prevQ = currentQ === 0 ? 3 : currentQ - 1;
    const prevQYear = currentQ === 0 ? y - 1 : y;
    periodStart = new Date(Date.UTC(prevQYear, prevQ * 3, 1));
    periodEnd = new Date(Date.UTC(prevQYear, prevQ * 3 + 3, 1));
  } else if (freq.includes("annual") || freq.includes("year")) {
    periodsPerYear = 1;
    periodStart = new Date(Date.UTC(y - 1, 0, 1));
    periodEnd = new Date(Date.UTC(y, 0, 1));
  } else {
    periodsPerYear = 12;
    periodStart = new Date(Date.UTC(y, m - 1, 1));
    periodEnd = new Date(Date.UTC(y, m, 1));
  }

  return { periodStart, periodEnd, periodsPerYear };
};

const computeDailyAccrualPayout = ({
  events,
  startingTokens,
  periodStart,
  periodEnd,
  dailyYieldPerToken,
}) => {
  if (dailyYieldPerToken <= 0 || periodEnd <= periodStart) return 0;

  const sorted = [...events].sort((a, b) => a.date - b.date);
  let tokens = Math.max(0, startingTokens);
  let cursor = periodStart;
  let total = 0;

  for (const ev of sorted) {
    const segDays = (ev.date - cursor) / MS_PER_DAY;
    if (segDays > 0) total += tokens * segDays * dailyYieldPerToken;
    tokens = Math.max(0, tokens + ev.deltaTokens);
    cursor = ev.date;
  }
  const trailingDays = (periodEnd - cursor) / MS_PER_DAY;
  if (trailingDays > 0) total += tokens * trailingDays * dailyYieldPerToken;

  return total;
};

/** ================= LOGIC HELPERS ================= */

const calculatePercentage = (value, total) =>
  total > 0 ? (value / total) * 100 : 0;

const formatLocation = (asset) => {
  const country = asset.basicInfo?.completeAddress?.country;
  const state = asset.basicInfo?.completeAddress?.state;
  const city = asset.basicInfo?.completeAddress?.city;

  return (
    [city?.name, state?.name, country?.name].filter(Boolean).join(", ") || "-"
  );
};

const buildTransactionLedger = (buys, trades, userIdStr) => {
  return [
    ...buys.map((i) => ({
      type: "buy",
      tokenAmount: i.tokensPurchased,
      createdAt: i.createdAt,
    })),
    ...trades.map((t) => ({
      type: t.fromUserId === userIdStr ? "sell" : "buy",
      tokenAmount: t.tokens,
      createdAt: t.createdAt,
    })),
  ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

/** ================= GROWTH ================= */

const applyDelta = (current, tx) => {
  const delta = tx.type === "buy" ? tx.tokenAmount : -tx.tokenAmount;
  return Math.max(0, current + delta);
};

const calculateGrowth = ({
  ledger,
  yearStart,
  currentMonth,
  tokenPrice,
  expectedROI,
}) => {
  let runningTokens = 0;
  let index = 0;

  while (
    index < ledger.length &&
    new Date(ledger[index].createdAt) < yearStart
  ) {
    runningTokens = applyDelta(runningTokens, ledger[index]);
    index++;
  }

  const yearStartValue = runningTokens * tokenPrice;
  const targetEndValue =
    expectedROI > 0 ? yearStartValue * (1 + expectedROI / 100) : yearStartValue;

  const growth = [];

  for (let m = 0; m <= currentMonth; m++) {
    const monthEnd = new Date(yearStart.getFullYear(), m + 1, 0, 23, 59, 59);

    while (
      index < ledger.length &&
      new Date(ledger[index].createdAt) <= monthEnd
    ) {
      runningTokens = applyDelta(runningTokens, ledger[index]);
      index++;
    }

    const actualValue = round(runningTokens * tokenPrice);
    const targetValue =
      yearStartValue > 0
        ? round(
            yearStartValue + (targetEndValue - yearStartValue) * ((m + 1) / 12),
          )
        : 0;

    growth.push({
      month: `${yearStart.getFullYear()}-${String(m + 1).padStart(2, "0")}`,
      actualValue,
      targetValue,
    });
  }

  return { investmentValueGrowth: growth };
};

/** ================= INCOME ================= */

const calculateIncome = (payouts, year, currentMonth, PAYOUT_TYPE) => {
  const monthly = Array.from({ length: currentMonth + 1 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, "0")}`,
    rentalIncome: 0,
    capitalGain: 0,
  }));

  let rental = 0,
    dividend = 0,
    capital = 0;

  payouts.forEach((p) => {
    const date = new Date(p.paidDate);
    const idx = date.getMonth();
    const amt = p.amount || 0;

    if (p.type === PAYOUT_TYPE.RENTAL || p.type === PAYOUT_TYPE.REVENUE_SHARE) {
      if (idx <= currentMonth) monthly[idx].rentalIncome += amt;
      rental += amt;
    } else if (p.type === PAYOUT_TYPE.CAPITAL_GAINS) {
      if (idx <= currentMonth) monthly[idx].capitalGain += amt;
      capital += amt;
    } else if (p.type === PAYOUT_TYPE.DIVIDEND) {
      dividend += amt;
      if (idx <= currentMonth) monthly[idx].rentalIncome += amt;
    }
  });

  return {
    monthlyIncomeDistribution: monthly.map((m) => ({
      ...m,
      rentalIncome: round(m.rentalIncome),
      capitalGain: round(m.capitalGain),
    })),
    incomeDistribution: {
      labels: ["Rental Income", "Dividends", "Capital Gains"],
      values: [round(rental), round(dividend), round(capital)],
      total: round(rental + dividend + capital),
    },
  };
};

/** ================= PERFORMANCE ================= */

const calculatePerformance = ({
  investmentValueGrowth,
  gainPercent,
  expectedROI,
}) => {
  const vsTarget = expectedROI ? round(gainPercent - expectedROI) : gainPercent;

  return {
    vsTargetROI: {
      value: vsTarget,
      label:
        vsTarget >= 0
          ? `Outperforming by ${vsTarget}%`
          : `Underperforming by ${Math.abs(vsTarget)}%`,
    },
    annualizedReturn: {
      value: gainPercent,
      label: "Based on current performance",
    },
    sharpeRatio: {
      value: null,
      label: "Risk-adjusted returns",
    },
    valueGrowthTrend: investmentValueGrowth,
  };
};

/** ================= FORMATTERS ================= */

const formatTransactions = (buys, trades, userIdStr) => {
  return [
    ...buys.map((i) => ({
      _id: i._id,
      type: "buy",
      tokenAmount: i.tokensPurchased,
      amount: i.amountPaid,
      createdAt: i.createdAt,
      paymentMethod:
        i.paymentMethod === "CARD"
          ? "Card"
          : i.paymentMethod === "CRYPTO"
            ? "Crypto"
            : i.paymentMethod,
      transactionId:
        i.paymentMethod === "CRYPTO" ? i.txHash : i.stripePaymentIntentId,
      marketType: "Primary", // primary or secondary
    })),
    ...trades.map((t) => ({
      _id: t._id,
      type: t.fromUserId.toString() === userIdStr ? "sell" : "buy",
      tokenAmount: t.tokens,
      amount: t.totalAmount,
      createdAt: t.createdAt,
      paymentMethod: "Crypto",
      transactionId: t.txHash,
      marketType: "Secondary",
    })),
  ]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 20);
};

const extractDocuments = (asset) => {
  const legal = asset.documentation?.legalDocuments?.find((d) => d?.fileUrl);
  const title = asset.documentation?.titleDeed?.fileUrl
    ? asset.documentation.titleDeed
    : null;
  const spv = asset.spvDetails?.spvDocuments?.find((d) => d?.fileUrl);
  const rega = asset.documentation?.regaCertificate?.fileUrl
    ? asset.documentation.regaCertificate
    : null;
  const valuation = asset.financialDetails?.valuationReport?.fileUrl
    ? asset.financialDetails.valuationReport
    : null;

  return {
    ...(legal && { legalDocument: legal }),
    ...(title && { titleDeed: title }),
    ...(spv && { spvDocument: spv }),
    ...(rega && { regaCertificate: rega }),
    ...(valuation && { valuationReport: valuation }),
  };
};

const signFile = async (file) => {
  if (!file?.fileUrl) return file;

  const signed = await getSignObjectS3(file.fileUrl);

  return {
    ...file,
    fileUrl: signed?.signedUrl || signed,
  };
};

const signFileArray = async (files = []) => {
  return Promise.all(files.map(signFile));
};

module.exports = {
  getAsset,
  getPrimaryInvestments,
  getSecondaryTransactions,
  getYearlyPayouts,
  calculateGrowth,
  calculateIncome,
  calculatePerformance,
  formatTransactions,
  extractDocuments,
  formatLocation,
  sum,
  calculatePercentage,
  getCurrentPayoutPeriod,
  getPreviousPayoutPeriod,
  computeDailyAccrualPayout,

  signFile,
  signFileArray,
};
