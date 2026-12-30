const { success, error } = require("../utils/response");
const { MESSAGES } = require("../applicationConstants");
const {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  platformSettingsUpdate,
  investors,
  getAdminInvestorById,
  getAdminOwnerById,
  owners,
  getUsersForVerification: getUsersForVerificationService,
  getRegaAssetsForVerfication,
  RegaAssetVerification,
  getVaraDocumentsForVerification,
  VaraDocumentVerification,
  userVerification,
  verifyUserKyc,
  updateUserStatus,
  nafathUserVerification,
  verifyRejectRegaAssetService,
  getAdminAssets,
  approveAsset,
  rejectAsset,
  getPlatformAnalytics,
  getAdminDashboard,
  verifyRejectPropertyValuationReportService,
  getAdminAssetDetail,
  getVerificationDetail,
} = require("../services/adminService");
const adminLoanService = require("../services/adminLoanService");
const logs = require("../services/activityLogService");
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

const updatePlatformSettings = async (req, res, next) => {
  try {
    const { message, data } = await platformSettingsUpdate(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const getLogs = async (req, res, next) => {
  try {
    const { message, data } = await logs.getLogs(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
  }
};
const getInvestors = async (req, res, next) => {
  try {
    const data = await investors(req);
    // res.json({
    //   success: true,
    //   data: data.data,  
    //   pagination: data.pagination,
    // });
    success(res, data, "Investors get successfully");
  } catch (err) {
    error(res, err.message);
  }
};
const getAdminInvestorByIdController = async (req, res, next) => {
  try {
    const { message, data } = await getAdminInvestorById(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
  }
};

const getAdminOwnerByIdController = async (req, res, next) => {
  try {
    const { message, data } = await getAdminOwnerById(req);
    success(res, data, message);
  } catch (err) {
    const msg = err.message || "Failed to fetch owner details";
    if (msg === "User not found") {
      return error(res, msg, 404);
    }
    error(res, msg);
  }
};

const getOwners = async (req, res, next) => {
  try {
    const data = await owners(req);
    // console.log(data);
    // console.log("--------------------------------");
    // res.json({
    //   success: true,
    //   data: data.data,  
    //   pagination: data.pagination,
    // });
    success(res, data, "Owners get successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getUsersForVerification = async (req, res, next) => {
  try {
    const data = await getUsersForVerificationService(req);
    success(res, data, "Users for verification fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getRegaAssets = async (req, res, next) => {
  try {
    const { data } = await getRegaAssetsForVerfication(req);
    success(res, data, "Data get successfully");
  } catch (err) {
    error(res, err.message);
  }
};

// const verifyRegaAsset = async (req, res, next) => {
//   try {
//     const { data } = await RegaAssetVerification(req);
//     success(res, data, "Data updated successfully");
//   } catch (err) {
//     error(res, err.message);
//   }
// };

const getVaraDocuments = async (req, res, next) => {
  try {
    const { data } = await getVaraDocumentsForVerification(req);
    success(res, data, "Data updated successfully");
  } catch (err) {
    error(res, err.message);
  }
};
const verifyVaraDocument = async (req, res, next) => {
  try {
    const { data } = await VaraDocumentVerification(req);
    success(res, data, "Data updated successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const verifyUser = async (req, res, next) => {
  try {
    const { message } = await userVerification(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const verifyKyc = async (req, res, next) => {
  try {
    const { message, data } = await verifyUserKyc(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
  }
};

const verifyNafathUser = async (req, res, next) => {
  try {
    const { message } = await nafathUserVerification(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const verifyRejectRegaAsset = async (req, res, next) => {
  try {
    const { message } = await verifyRejectRegaAssetService(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};
const verifyRejectPropertyValuationReport = async (req, res, next) => {
  try {
    const { message } = await verifyRejectPropertyValuationReportService(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};
const changeUserStatus = async (req, res, next) => {
  try {
    const { message } = await updateUserStatus(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const getAssets = async (req, res, next) => {
  try {
    const result = await getAdminAssets(req);
    // success(res, result, "Assets fetched successfully");

    res.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (err) {
    error(res, err.message);
  }
};

const getVerificationDetailController = async (req, res, next) => {
  try {
    const data = await getVerificationDetail(req);
    success(res, data, "Verification detail fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getAssetDetail = async (req, res, next) => {
  try {
    const result = await getAdminAssetDetail(req);
    success(res, result, "Asset fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const approveAssetController = async (req, res, next) => {
  try {
    const { message } = await approveAsset(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const rejectAssetController = async (req, res, next) => {
  try {
    const { message } = await rejectAsset(req);
    success(res, null, message);
  } catch (err) {
    error(res, err.message);
  }
};

const getPlatformAnalyticsController = async (req, res, next) => {
  try {
    const data = await getPlatformAnalytics();
    success(res, data, "Platform analytics fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getAdminDashboardController = async (req, res, next) => {
  try {
    const data = await getAdminDashboard(req);
    success(res, data, "Admin dashboard fetched successfully");
  } catch (err) {
    error(res, err.message);
  }
};

// Mortgage loans – admin
const getLoansController = async (req, res, next) => {
  try {
    const data = await adminLoanService.getLoans({
      status: req.query.status,
      tab: req.query.tab,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    success(res, data, "Loans fetched successfully");
  } catch (err) {
    next(err);
  }
};

const getLoansOverviewController = async (req, res, next) => {
  try {
    const data = await adminLoanService.getOverview();
    success(res, data, "Loans overview fetched successfully");
  } catch (err) {
    next(err);
  }
};

const getLoanByIdAdminController = async (req, res, next) => {
  try {
    const data = await adminLoanService.getLoanByIdAdmin(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: "Loan not found" });
    success(res, data, "Loan details fetched successfully");
  } catch (err) {
    next(err);
  }
};

const reviewLoanController = async (req, res, next) => {
  try {
    const data = await adminLoanService.reviewLoan(req.params.id, req.user.id, req.body);
    success(res, data, "Loan review submitted");
  } catch (err) {
    next(err);
  }
};

const signOffLoanController = async (req, res, next) => {
  try {
    const data = await adminLoanService.signOff(req.params.id, req.user.id, req.body);
    success(res, data, "Loan signed off and activated");
  } catch (err) {
    error(res, err.message);
  }
};

const stakingService = require("../services/stakingService");

const approveStakingPoolController = async (req, res, next) => {
  try {
    const { poolId } = req.body;
    const pool = await stakingService.approveStakingPool(poolId);
    success(res, pool, "Staking pool approved successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const rejectStakingPoolController = async (req, res, next) => {
  try {
    const { poolId, rejectionReason } = req.body;
    const pool = await stakingService.rejectStakingPool(poolId, rejectionReason);
    success(res, pool, "Staking pool rejected successfully");
  } catch (err) {
    error(res, err.message);
  }
};

const getAllStakingPoolsController = async (req, res, next) => {
  try {
    const status = req.query.status;
    const pools = await stakingService.getAllStakingPools({ status });
    success(res, pools, "Staking pools retrieved successfully");
  } catch (err) {
    error(res, err.message);
  }
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  updatePlatformSettings,
  getLogs,
  getInvestors,
  getAdminInvestorByIdController,
  getAdminOwnerByIdController,
  getOwners,
  getUsersForVerification,
  getRegaAssets,
  // verifyRegaAsset,
  getVaraDocuments,
  verifyVaraDocument,
  verifyUser,
  verifyKyc,
  verifyNafathUser,
  changeUserStatus,
  verifyRejectRegaAsset,
  getAssets,
  approveAssetController,
  rejectAssetController,
  getPlatformAnalyticsController,
  getAdminDashboardController,
  getLoansController,
  getLoansOverviewController,
  getLoanByIdAdminController,
  reviewLoanController,
  signOffLoanController,
  verifyRejectPropertyValuationReport,
  getVerificationDetailController,
  getAssetDetail,
  approveStakingPoolController,
  rejectStakingPoolController,
  getAllStakingPoolsController,
};

