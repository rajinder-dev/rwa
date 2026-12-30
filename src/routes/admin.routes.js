const router = require("express").Router();
const {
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
  changeUserStatus,
  verifyNafathUser,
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
  getAssetDetail,
  getVerificationDetailController,
  approveStakingPoolController,
  rejectStakingPoolController,
  getAllStakingPoolsController,
} = require("../controllers/adminController");
const {
  getProfile,
  changePassword,
  getPlatformSettings,
} = require("../controllers/commonController");
const auth = require("../middlewares/authMiddleware");
const role = require("../middlewares/roleMiddleware");
const { ROLES } = require("../applicationConstants");
const validate = require("../validations/adminValidator");
const loanValidate = require("../validations/loanValidator");
const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const validateParams = (schema) => async (req, res, next) => {
  try {
    await schema.validateAsync(req.params);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const validateQuery = (schema) => async (req, res, next) => {
  try {
    req.query = await schema.validateAsync(req.query);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

router.get("/get-notifications", auth, role([ROLES.ADMIN]), getNotifications);
router.post(
  "/mark-notification-read",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.markNotificationAsRead),
  markNotificationAsRead
);
router.post(
  "/mark-all-notifications-read",
  auth,
  role([ROLES.ADMIN]),
  markAllNotificationsAsRead
);

router.get("/get-profile", auth, role([ROLES.ADMIN]), getProfile);
router.post("/change-password", auth, role([ROLES.ADMIN]), changePassword);

router.post(
  "/update-platform-settings",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.updatePlatformSettings),
  updatePlatformSettings
);

router.get(
  "/get-platform-settings",
  auth,
  role([ROLES.ADMIN]),
  getPlatformSettings
);
router.get("/get-logs", auth, role([ROLES.ADMIN]), getLogs);
router.get("/get-investors", auth, role([ROLES.ADMIN]), getInvestors);
router.get(
  "/investors/:investorId",
  auth,
  role([ROLES.ADMIN]),
  validateParams(validate.investorIdParam),
  validateQuery(validate.investorDetailQuery),
  getAdminInvestorByIdController
);
router.get("/get-owners", auth, role([ROLES.ADMIN]), getOwners);
router.get(
  "/owners/:ownerId",
  auth,
  role([ROLES.ADMIN]),
  validateParams(validate.ownerIdParam),
  getAdminOwnerByIdController
);
////Get all users for nafath, rega, vara verification
router.get(
  "/get-users-for-verification",
  auth,
  role([ROLES.ADMIN]),
  getUsersForVerification
);

/** Unified verification detail: ?type=NAFATH|REGA|VARA|TAUFEEQ&id=ObjectId */
router.get(
  "/verification/detail",
  auth,
  role([ROLES.ADMIN]),
  validateQuery(validate.verificationDetailQuery),
  getVerificationDetailController
);
router.get(
  "/get-rega-assets-for-verification",
  auth,
  role([ROLES.ADMIN]),
  getRegaAssets
);
// router.post(
//   "/verify-rega-asset",
//   auth,
//   role([ROLES.ADMIN]),
//   validator(validate.verifyRegaAsset),
//   verifyRegaAsset
// );
router.get(
  "/get-vara-documents-for-verification",
  auth,
  role([ROLES.ADMIN]),
  getVaraDocuments
);
router.post(
  "/verify-vara-document",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyVaraDocument),
  verifyVaraDocument
);
router.post(
  "/verify-user",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyUser),
  verifyUser
);

router.post(
  "/kyc/verify",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyKyc),
  verifyKyc
);

router.post(
  "/verify-reject-nafath-user",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyNafathUser),
  verifyNafathUser
);

router.post(
  "/verify-reject-rega-asset",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyRejectRegaAsset),
  verifyRejectRegaAsset
);

router.post(
  "/verify-reject-taufeeq",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.verifyRejectPropertyValuationReport),
  verifyRejectPropertyValuationReport
);
router.post(
  "/change-user-status",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.changeUserStatus),
  changeUserStatus
);

// Admin home dashboard (KPIs, activity, pending KYC & assets)
router.get("/dashboard", auth, role([ROLES.ADMIN]), getAdminDashboardController);

// Platform Analytics
router.get("/analytics", auth, role([ROLES.ADMIN]), getPlatformAnalyticsController);

// Asset Management
router.get("/assets", auth, role([ROLES.ADMIN]), getAssets);
router.get("/assetDetail/:assetId", auth, role([ROLES.ADMIN]), getAssetDetail);
router.post("/asset/approve", auth, role([ROLES.ADMIN]), validator(validate.approvesset), approveAssetController);
router.post(
  "/asset/reject",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.rejectAsset),
  rejectAssetController
);

// Mortgage loans
router.get("/loans", auth, role([ROLES.ADMIN]), getLoansController);
router.get("/loans/overview", auth, role([ROLES.ADMIN]), getLoansOverviewController);
router.get("/loans/:id", auth, role([ROLES.ADMIN]), validateParams(loanValidate.loanIdParam), getLoanByIdAdminController);
router.post("/loans/:id/review", auth, role([ROLES.ADMIN]), validateParams(loanValidate.loanIdParam), validator(loanValidate.reviewLoan), reviewLoanController);
router.post("/loans/:id/sign-off", auth, role([ROLES.ADMIN]), validateParams(loanValidate.loanIdParam), validator(loanValidate.signOff), signOffLoanController);

router.post(
  "/staking/approve",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.approveStakingPool),
  approveStakingPoolController
);

router.post(
  "/staking/reject",
  auth,
  role([ROLES.ADMIN]),
  validator(validate.rejectStakingPool),
  rejectStakingPoolController
);

router.get(
  "/staking/pools",
  auth,
  role([ROLES.ADMIN]),
  getAllStakingPoolsController
);


module.exports = router;
