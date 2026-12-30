const router = require("express").Router();
const {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getInvestableAssets,
  getAssetByIdController,
  getDashboardController,
  createStripePaymentIntentController,
  investInAsset,
  getMyInvestedAssetsController,
  getMyTokensSummaryController,
  getAssetSummaryController,
  getMyPayoutsController,
  getMyWalletController,
  requestWithdrawalController,
  getPendingDuesController,
  getMyLoansController,
  getCollateralPreviewController,
  getLoanByIdController,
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
} = require("../controllers/investorController");

const {
  getAssetCategory,
} = require("../controllers/ownerController");
const {
  getProfile,
  changePassword,
  updateProfileSettings,
  getFaq,
} = require("../controllers/commonController");
const auth = require("../middlewares/authMiddleware");
const role = require("../middlewares/roleMiddleware");
const { ROLES } = require("../applicationConstants");
const validate = require("../validations/commonValidator");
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

router.get("/get-profile", auth, role([ROLES.INVESTOR]), getProfile);
router.get("/dashboard", auth, role([ROLES.INVESTOR]), getDashboardController);

router.get("/assets", auth, role([ROLES.INVESTOR]), getInvestableAssets);
router.get("/my-investments", auth, role([ROLES.INVESTOR]), getMyInvestedAssetsController);
router.get("/my-tokens-summary", auth, role([ROLES.INVESTOR]), getMyTokensSummaryController);
router.get("/assets/:assetId/summary", auth, role([ROLES.INVESTOR]), getAssetSummaryController);
router.get("/assets/:assetId", auth, role([ROLES.INVESTOR]), getAssetByIdController);
router.post(
  "/payments/stripe/intent",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.createStripePaymentIntent),
  createStripePaymentIntentController
);
router.post(
  "/invest",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.createInvestment),
  investInAsset
);
router.post(
  "/change-password",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.changePassword),
  changePassword
);
router.post(
  "/update-profile-settings",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.updateProfileSettings),
  updateProfileSettings
);

router.get("/payouts", auth, role([ROLES.INVESTOR]), getMyPayoutsController);
router.get("/wallet", auth, role([ROLES.INVESTOR]), getMyWalletController);
router.post(
  "/withdraw",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.requestWithdrawal),
  requestWithdrawalController
);

router.get("/loans/:id/pending-dues", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getPendingDuesController);
router.get("/loans", auth, role([ROLES.INVESTOR]), getMyLoansController);
router.get("/loans/:assetId/collateral-preview", auth, role([ROLES.INVESTOR]), getCollateralPreviewController);
router.post("/loans/apply", auth, role([ROLES.INVESTOR]), validator(loanValidate.applyLoan), applyLoanController);
router.get("/loans/:id", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getLoanByIdController);
router.post("/loans/:id/initiate-sign", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), initiateSignController);
router.post("/loans/:id/confirm-sign", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), validator(loanValidate.confirmSign), confirmSignController);
router.get("/loans/:id/repay", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getRepayController);
router.get("/loans/:id/schedule", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getScheduleController);
router.get("/loans/:id/history", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getHistoryController);
router.post("/loans/:id/pay-installment", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), validator(loanValidate.payInstallment), payInstallmentController);
router.get("/loans/:id/agreement", auth, role([ROLES.INVESTOR]), validateParams(loanValidate.loanIdParam), getAgreementController);


router.get(
  "/staking/pools",
  auth,
  role([ROLES.INVESTOR]),
  getActiveStakingPoolsController
);

router.get(
  "/staking/my-stakings",
  auth,
  role([ROLES.INVESTOR]),
  getMyStakingsController
);

router.post(
  "/staking/stake",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.stakeInPool),
  stakeInPoolController
);

// GET ASSET CATEGORY
router.get("/assetCategory", auth, role([ROLES.INVESTOR]), getAssetCategory);

router.get("/get-faq", auth, role([ROLES.INVESTOR]), getFaq);
router.get(
  "/get-notifications",
  auth,
  role([ROLES.INVESTOR]),
  getNotifications
);
router.post(
  "/mark-notification-read",
  auth,
  role([ROLES.INVESTOR]),
  validator(validate.markNotificationAsRead),
  markNotificationAsRead
);
router.post(
  "/mark-all-notifications-read",
  auth,
  role([ROLES.INVESTOR]),
  markAllNotificationsAsRead
);

module.exports = router;
