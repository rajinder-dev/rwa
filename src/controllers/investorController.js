const { success, error } = require("../utils/response");
const { MESSAGES } = require("../applicationConstants");
const {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getActiveAssets,
  getAssetById,
  createStripePaymentIntent,
  createInvestment,
  getMyInvestedAssets,
  getMyTokensSummary,
  getAssetSummary,
} = require("../services/investorService");
const payoutService = require("../services/payoutService");
const loanService = require("../services/loanService");
const dashboardService = require("../services/dashboardService");
const { client } = require("../config/redis");

const getNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const cached = req.query.cached === "true" || false;
    // Cache key with pagination
    const cacheKey = `notifications:${userId}`;

    // Disable browser cache
    res.setHeader("Cache-Control", "no-store");

    // Check Redis cache
    const cachedData = await client.get(cacheKey);

    if (cachedData && cached) {
      return res.status(304).end();
    }
    const { message, data } = await getMyNotifications(req);
    await client.set(cacheKey, "true");
    return res.status(200).json({ success: true, message: message, data });
    // success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const markNotificationAsRead = async (req, res, next) => {
  try {
    const { message } = await markNotificationRead(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const markAllNotificationsAsRead = async (req, res, next) => {
  try {
    const { message } = await markAllNotificationsRead(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
    next(err);
  }
};

const getInvestableAssets = async (req, res, next) => {
  try {
    const { message, data } = await getActiveAssets(req);
    // success(res, data, message);
    res.json({
      success: true,
      data: data.assets,
      pagination: data.pagination,
    });
  } catch (err) {
    error(res, err.message);
    next(err);
  }
};

const getAssetByIdController = async (req, res, next) => {
  try {
    const { message, data } = await getAssetById(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const investInAsset = async (req, res, next) => {
  try {
    const { message, data } = await createInvestment(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const createStripePaymentIntentController = async (req, res, next) => {
  try {
    const { message, data } = await createStripePaymentIntent(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
  }
};

const getMyInvestedAssetsController = async (req, res, next) => {
  try {
    const { message, data } = await getMyInvestedAssets(req);
    // success(res, data, message);
    res.json({
      success: true,
      data: data.assets,
      pagination: data.pagination,
    });
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getMyTokensSummaryController = async (req, res, next) => {
  try {
    const { message, data } = await getMyTokensSummary(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getAssetSummaryController = async (req, res, next) => {
  try {
    const { message, data } = await getAssetSummary(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getDashboardController = async (req, res, next) => {
  try {
    const data = await dashboardService.getDashboard(req.user.id, req.query.period);
    success(res, data, "Dashboard fetched successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getMyPayoutsController = async (req, res, next) => {
  try {
    const { message, data } = await payoutService.getMyPayouts(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

// const getPayoutOverviewController = async (req, res, next) => {
//   try {
//     const userId = req.user.id;
//     const data = await payoutService.getIncomeOverview(userId);
//     success(res, data, "Payout overview fetched successfully");
//   } catch (err) {
//     next(err);
//   }
// };

// const getPayoutTrendController = async (req, res, next) => {
//   try {
//     const userId = req.user.id;
//     const months = parseInt(req.query.months) || 12;
//     const data = await payoutService.getIncomeTrend(userId, months);
//     success(res, data, "Income trend fetched successfully");
//   } catch (err) {
//     next(err);
//   }
// };

// const getPayoutHistoryController = async (req, res, next) => {
//   try {
//     const userId = req.user.id;
//     const opts = {
//       page: parseInt(req.query.page) || 1,
//       limit: parseInt(req.query.limit) || 20,
//       assetId: req.query.assetId,
//       type: req.query.type,
//       from: req.query.from,
//       to: req.query.to,
//     };
//     const data = await payoutService.getPayoutHistory(userId, opts);
//     success(res, data, "Payout history fetched successfully");
//   } catch (err) {
//     next(err);
//   }
// };

// const getPayoutUpcomingController = async (req, res, next) => {
//   try {
//     const userId = req.user.id;
//     const opts = {
//       page: parseInt(req.query.page) || 1,
//       limit: parseInt(req.query.limit) || 20,
//       assetId: req.query.assetId,
//       type: req.query.type,
//     };
//     const data = await payoutService.getUpcomingSchedule(userId, opts);
//     success(res, data, "Upcoming schedule fetched successfully");
//   } catch (err) {
//     next(err);
//   }
// };

const getMyWalletController = async (req, res, next) => {
  try {
    const { message, data } = await payoutService.getMyWallet(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const requestWithdrawalController = async (req, res, next) => {
  try {
    const { message, data } = await payoutService.requestWithdrawal(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getPendingDuesController = async (req, res, next) => {
  try {
    const data = await loanService.getPendingDues(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "No pending dues found for this loan" });
    success(res, data, "Pending dues fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

// Mortgage loan – investor
const getMyLoansController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status, tab, page = 1, limit = 20 } = req.query;
    const data = await loanService.getMyLoans(userId, { status, tab, page, limit });
    success(res, data, "Loans fetched successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getLoanByIdController = async (req, res, next) => {
  try {
    const data = await loanService.getLoanById(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Loan details fetched successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getCollateralPreviewController = async (req, res, next) => {
  try {
    const data = await loanService.getCollateralPreview(req.user.id, req.params.assetId);
    success(res, data, "Collateral preview fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const applyLoanController = async (req, res, next) => {
  try {
    const loan = await loanService.applyLoan(req.user.id, req.body);
    success(res, loan, "Loan application submitted successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const initiateSignController = async (req, res, next) => {
  try {
    const data = await loanService.initiateSign(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Signing initiated");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const confirmSignController = async (req, res, next) => {
  try {
    const data = await loanService.confirmSign(req.params.id, req.user.id, req.body);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Signature confirmed");
  } catch (err) {
    error(res, err.message);
    //next(err);
  }
};

const getRepayController = async (req, res, next) => {
  try {
    const data = await loanService.getRepayOverview(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found or not active" });
    success(res, data, "Repay overview fetched successfully");
  } catch (err) {
    error(res, err.message);
    //next(err);
  }
};

const getScheduleController = async (req, res, next) => {
  try {
    const data = await loanService.getSchedule(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Schedule fetched successfully");
  } catch (err) {
    error(res, err.message);
    //next(err);
  }
};

const getHistoryController = async (req, res, next) => {
  try {
    const data = await loanService.getHistory(req.params.id, req.user.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Payment history fetched successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const payInstallmentController = async (req, res, next) => {
  try {
    const result = await loanService.payInstallment(req.params.id, req.user.id, req.body);
    const message = result.message || "Payment recorded successfully";
    const data = result.status === "completed" ? result.data : result;
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getAgreementController = async (req, res, next) => {
  try {
    const url = await loanService.getAgreement(req.params.id, req.user.id);
    if (!url) return res.status(404).json({ success: false, message: "Agreement not found" });
    success(res, { agreementUrl: url }, "Agreement URL fetched");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const stakingService = require("../services/stakingService");

const getActiveStakingPoolsController = async (req, res, next) => {
  try {
    const category = req.query.category;
    if (!category) {
      return res.status(400).json({ success: false, message: "Category ID is required" });
    }
    const investorId = req.user.id;
    const pools = await stakingService.getActiveStakingPools({ category }, investorId);
    success(res, pools, "Active staking pools fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getMyStakingsController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const stakings = await stakingService.getMyStakings(userId);
    success(res, stakings, "My staking positions fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const stakeInPoolController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { poolId, amountInSAR } = req.body;
    const position = await stakingService.stakeInPool(userId, poolId, amountInSAR);
    success(res, position, "Successfully staked in pool");
  } catch (err) {
    error(res, err.message);
  }
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getInvestableAssets,
  getAssetByIdController,
  createStripePaymentIntentController,
  getDashboardController,
  investInAsset,
  getMyInvestedAssetsController,
  getMyTokensSummaryController,
  getAssetSummaryController,
  getMyPayoutsController,
  getMyWalletController,
  requestWithdrawalController,
  getPendingDuesController,
  getMyLoansController,
  getLoanByIdController,
  getCollateralPreviewController,
  applyLoanController,
  initiateSignController,
  confirmSignController,
  getRepayController,
  getScheduleController,
  getHistoryController,
  payInstallmentController,
  getAgreementController,
  getActiveStakingPoolsController,
  getMyStakingsController,
  stakeInPoolController,
};

