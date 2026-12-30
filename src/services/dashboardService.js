const mongoose = require("mongoose");
const Portfolio = require("../models/Portfolio");
const Investment = require("../models/Investment");
const Asset = require("../models/Asset");
const Payout = require("../models/Payout");
const payoutService = require("./payoutService");
const { PAYOUT_STATUS } = require("../applicationConstants");


const getRoiLabel = (roi) => {
  if (roi >= 10) return "High";
  if (roi >= 5) return "Medium";
  return "Low";
};

/**
 * Builds the investor dashboard: summary and assetDistribution.
 *
 * @param {string|mongoose.Types.ObjectId} userId - Authenticated investor user id.
 * @param {string} [period="this_year"] - Reserved for future filtering (unused today).
 * @returns {Promise<{
 *   summary: {
 *     totalPortfolio: number,
 *     monthlyIncome: number,
 *     totalInvestment: number,
 *     totalAssets: number,
 *     averageROI: number,
 *     roiLabel: string
 *   },
 *   assetDistribution: Array<{ categoryName: string, value: number }>
 * }>}
 */

const getDashboard = async (userId, period = "this_year") => {
  const uid = new mongoose.Types.ObjectId(userId);
  const now = new Date();

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [portfolios, investmentAgg, assets, incomeOverview, thisMonthIncomeAgg] =
    await Promise.all([
      Portfolio.find({ userId: uid, tokenAmount: { $gt: 0 } }).lean(),
      Investment.aggregate([
        { $match: { userId: uid } },
        { $group: { _id: null, total: { $sum: "$amountPaid" } } },
      ]),
      Asset.find({})
        .select("tokenEconomics assetCategory financialDetails.expectedROI")
        .populate("assetCategory", "name")
        .lean(),
      payoutService.getIncomeOverview(userId),
      Payout.aggregate([
        {
          $match: {
            userId: uid,
            status: PAYOUT_STATUS[1],
            paidDate: { $gte: startOfMonth },
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

  // assetId string -> Asset document (tokenEconomics, financialDetails.expectedROI, assetCategory).
  const assetMap = Object.fromEntries(assets.map((a) => [a._id.toString(), a]));

  // totalPortfolio: sum of (tokenAmount * tokenPriceUSD) per Portfolio row.
  // averageROI: mean of Asset.financialDetails.expectedROI across held assets.
  let totalPortfolio = 0;
  const categoryValues = {};
  let assetsWithHoldings = 0;
  const expectedROIs = [];

  portfolios.forEach((p) => {
    const tokens = p.tokenAmount ?? 0;
    const assetIdStr = p.assetId?.toString();
    const asset = assetMap[assetIdStr];
    const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
    const value = tokens * price;
    totalPortfolio += value;
    if (tokens > 0 && value > 0) assetsWithHoldings++;

    const expectedROI = asset?.financialDetails?.expectedROI;
    if (expectedROI != null && !Number.isNaN(Number(expectedROI))) {
      expectedROIs.push(Number(expectedROI));
    }

    const catName = asset?.assetCategory?.name ?? "Other";
    categoryValues[catName] = (categoryValues[catName] || 0) + value;
  });

  // totalInvestment: sum of Investment.amountPaid for userId.
  const totalInvestment = investmentAgg[0]?.total ?? 0;
  const monthlyIncome = incomeOverview.thisMonth ?? thisMonthIncomeAgg[0]?.total ?? 0;

  const averageROI =
    expectedROIs.length > 0
      ? Math.round((expectedROIs.reduce((s, r) => s + r, 0) / expectedROIs.length) * 10) / 10
      : 0;

  // assetDistribution: portfolio value grouped by assetCategory.name.
  const assetDistribution = Object.entries(categoryValues).map(([categoryName, value]) => ({
    categoryName,
    value: Math.round(value * 100) / 100,
  }));

  return {
    summary: {
      totalPortfolio: Math.round(totalPortfolio * 100) / 100,
      monthlyIncome: Math.round(monthlyIncome * 100) / 100,
      totalInvestment: Math.round(totalInvestment * 100) / 100,
      totalAssets: assetsWithHoldings || portfolios.length,
      averageROI,
      roiLabel: getRoiLabel(averageROI),
    },
    assetDistribution,
  };
};

// const getDashboard = async (userId, period = "this_year") => {
//   // ObjectId for MongoDB queries (Portfolio, Investment, Payout, LoanInstallment).
//   const uid = new mongoose.Types.ObjectId(userId);
//   const now = new Date();

//   // Calendar bounds for payout aggregates (this month vs last month).
//   const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
//   const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
//   const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

//   // Parallel fetch: portfolios, investments, assets, payouts, installments (no N+1).
//   const [
//     portfolios,
//     investmentAgg,
//     assets,
//     incomeOverview,
//     thisMonthIncomeAgg,
//     lastMonthIncomeAgg,
//     investmentByMonthAgg,
//     payoutByDayAgg,
//     expenseByDayAgg,
//   ] = await Promise.all([
//     Portfolio.find({ userId: uid, tokenAmount: { $gt: 0 } }).lean(),
//     Investment.aggregate([
//       { $match: { userId: uid } },
//       { $group: { _id: null, total: { $sum: "$amountPaid" } } },
//     ]),
//     Asset.find({})
//       .select("tokenEconomics assetCategory financialDetails.expectedROI")
//       .populate("assetCategory", "name")
//       .lean(),
//     payoutService.getIncomeOverview(userId),
//     Payout.aggregate([
//       {
//         $match: {
//           userId: uid,
//           status: PAYOUT_STATUS[1],
//           paidDate: { $gte: startOfMonth },
//         },
//       },
//       { $group: { _id: null, total: { $sum: "$amount" } } },
//     ]),
//     Payout.aggregate([
//       {
//         $match: {
//           userId: uid,
//           status: PAYOUT_STATUS[1],
//           paidDate: { $gte: startOfLastMonth, $lte: endOfLastMonth },
//         },
//       },
//       { $group: { _id: null, total: { $sum: "$amount" } } },
//     ]),
//     Investment.aggregate([
//       { $match: { userId: uid } },
//       {
//         $group: {
//           _id: {
//             year: { $year: "$createdAt" },
//             month: { $month: "$createdAt" },
//           },
//           invested: { $sum: "$amountPaid" },
//         },
//       },
//       { $sort: { "_id.year": 1, "_id.month": 1 } },
//     ]),
//     (() => {
//       // Last 7 days (inclusive): startOfRange … endOfRange for incomeVsExpenses payouts.
//       const endOfRange = new Date(now);
//       endOfRange.setHours(23, 59, 59, 999);
//       const startOfRange = new Date(now);
//       startOfRange.setDate(now.getDate() - 6);
//       startOfRange.setHours(0, 0, 0, 0);
//       return Payout.aggregate([
//         {
//           $match: {
//             userId: uid,
//             status: PAYOUT_STATUS[1],
//             paidDate: { $gte: startOfRange, $lte: endOfRange },
//           },
//         },
//         {
//           $group: {
//             _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidDate" } },
//             income: { $sum: "$amount" },
//           },
//         },
//       ]);
//     })(),
//     (() => {
//       // Same 7-day window for loan installment expenses (incomeVsExpenses).
//       const endOfRange = new Date(now);
//       endOfRange.setHours(23, 59, 59, 999);
//       const startOfRange = new Date(now);
//       startOfRange.setDate(now.getDate() - 6);
//       startOfRange.setHours(0, 0, 0, 0);
//       return LoanInstallment.aggregate([
//         {
//           $lookup: {
//             from: "loans",
//             localField: "loanId",
//             foreignField: "_id",
//             as: "loan",
//           },
//         },
//         { $unwind: "$loan" },
//         {
//           $match: {
//             "loan.userId": uid,
//             status: "PAID",
//             paidAt: { $gte: startOfRange, $lte: endOfRange },
//           },
//         },
//         {
//           $group: {
//             _id: { $dateToString: { format: "%Y-%m-%d", date: "$paidAt" } },
//             expenses: { $sum: "$amountPaid" },
//           },
//         },
//       ]);
//     })(),
//   ]);

//   // assetId string -> Asset document (tokenEconomics, financialDetails.expectedROI, assetCategory).
//   const assetMap = Object.fromEntries(assets.map((a) => [a._id.toString(), a]));

//   // totalPortfolio: sum of (tokenAmount * tokenPriceUSD) per Portfolio row.
//   // averageROI: mean of Asset.financialDetails.expectedROI across held assets.
//   let totalPortfolio = 0;
//   const categoryValues = {};
//   let assetsWithHoldings = 0;
//   const expectedROIs = [];

//   portfolios.forEach((p) => {
//     const tokens = p.tokenAmount ?? 0;
//     const assetIdStr = p.assetId?.toString();
//     const asset = assetMap[assetIdStr];
//     const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
//     const value = tokens * price;
//     totalPortfolio += value;
//     if (tokens > 0 && value > 0) assetsWithHoldings++;

//     const expectedROI = asset?.financialDetails?.expectedROI;
//     if (expectedROI != null && !Number.isNaN(Number(expectedROI))) {
//       expectedROIs.push(Number(expectedROI));
//     }

//     const catName = asset?.assetCategory?.name ?? "Other";
//     categoryValues[catName] = (categoryValues[catName] || 0) + value;
//   });

//   // totalInvestment: sum of Investment.amountPaid for userId.
//   const totalInvestment = investmentAgg[0]?.total ?? 0;
//   const monthlyIncome = incomeOverview.thisMonth ?? thisMonthIncomeAgg[0]?.total ?? 0;
//   const lastMonthIncome = lastMonthIncomeAgg[0]?.total ?? 0;
//   const monthlyIncomeChangePercent =
//     lastMonthIncome > 0 ? Math.round(((monthlyIncome - lastMonthIncome) / lastMonthIncome) * 1000) / 10 : 0;
//   const monthlyIncomeYieldPercent =
//     totalPortfolio > 0 ? Math.round((monthlyIncome / totalPortfolio) * 10000) / 100 : 0;

//   const averageROI =
//     expectedROIs.length > 0
//       ? Math.round((expectedROIs.reduce((s, r) => s + r, 0) / expectedROIs.length) * 10) / 10
//       : 0;

//   // totalPortfolioChangePercent vs PortfolioSnapshot 30 days ago (see portfolioSnapshotCron).
//   const previousDate = new Date(now);
//   previousDate.setDate(now.getDate() - 30);
//   previousDate.setHours(0, 0, 0, 0);
//   const previousValue = await portfolioSnapshotService.getSnapshotForDate(userId, previousDate);
//   const totalPortfolioChangePercent =
//     previousValue != null && previousValue > 0
//       ? Math.round(((totalPortfolio - previousValue) / previousValue) * 1000) / 10
//       : 0;

//   // portfolioGrowth: cumulative invested amount by calendar month (YTD through currentMonthKey).
//   const investmentByMonth = Object.fromEntries(
//     investmentByMonthAgg.map((r) => [
//       `${r._id.year}-${String(r._id.month).padStart(2, "0")}`,
//       r.invested,
//     ])
//   );
//   const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
//   const months = [];
//   const start = new Date(now.getFullYear(), 0, 1);
//   for (let i = 0; i < 12; i++) {
//     const d = new Date(start);
//     d.setMonth(start.getMonth() + i);
//     const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
//     if (key <= currentMonthKey) {
//       months.push({ month: key, invested: investmentByMonth[key] || 0 });
//     }
//   }
//   let cumulative = 0;
//   const portfolioGrowth = months.map((m) => {
//     cumulative += m.invested;
//     return { month: m.month, value: Math.round(cumulative * 100) / 100 };
//   });

//   // assetDistribution: portfolio value grouped by assetCategory.name.
//   const assetDistribution = Object.entries(categoryValues).map(([categoryName, value]) => ({
//     categoryName,
//     value: Math.round(value * 100) / 100,
//   }));

//   // incomeVsExpenses: 7 daily buckets (payout income vs paid loan installments).
//   const incomeByDate = Object.fromEntries(payoutByDayAgg.map((r) => [r._id, r.income]));
//   const expensesByDate = Object.fromEntries(expenseByDayAgg.map((r) => [r._id, r.expenses]));
//   const incomeVsExpenses = [];
//   for (let i = 6; i >= 0; i--) {
//     const d = new Date(now);
//     d.setDate(now.getDate() - i);
//     const dateKey = d.toISOString().split("T")[0];
//     const shortLabel = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
//     incomeVsExpenses.push({
//       date: dateKey,
//       label: shortLabel,
//       income: Math.round((incomeByDate[dateKey] || 10000) * 100) / 100,
//       expenses: Math.round((expensesByDate[dateKey] || 5000) * 100) / 100,
//     });
//   }

//   return {
//     summary: {
//       totalPortfolio: Math.round(totalPortfolio * 100) / 100,
//       totalPortfolioChangePercent,
//       monthlyIncome: Math.round(monthlyIncome * 100) / 100,
//       monthlyIncomeChangePercent,
//       monthlyIncomeYieldPercent,
//       totalInvestment: Math.round(totalInvestment * 100) / 100,
//       totalAssets: assetsWithHoldings || portfolios.length,
//       averageROI,
//       roiLabel: getRoiLabel(averageROI),
//     },
//     portfolioGrowth,
//     assetDistribution,
//     incomeVsExpenses,
//   };
// };

module.exports = { getDashboard };
