const router = require("express").Router();
const {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  varaVerification,
  updateVaraDocument,
  createAsset,
  getAllAssets,
  getMyAssets,
  getAssetsByCategoryName,
  getAssetById,
  updateAsset,
  deleteAsset,
  getAssetCategory,
  getMyAssetById,
  getAssetInvestors,
  mintAssetTokens,
  connectStripeAccount,
  getStripeStatus,
  createStakingPoolController,
  getOwnerStakingPoolsController,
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
const upload = require("../config/multerConfig");
const ownerValidate = require("../validations/ownerValidation");

const validator_ = require("../middlewares/validate");
const {
  createAssetSchema,
  updateAssetSchema,
} = require("../validations/assetValidations");

const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

router.get("/get-profile", auth, role([ROLES.OWNER]), getProfile);
router.post(
  "/change-password",
  auth,
  role([ROLES.OWNER]),
  validator(validate.changePassword),
  changePassword
);
router.post(
  "/update-profile-settings",
  auth,
  role([ROLES.OWNER]),
  validator(validate.updateProfileSettings),
  updateProfileSettings
);

router.get("/get-faq", auth, role([ROLES.OWNER]), getFaq);
router.get("/get-notifications", auth, role([ROLES.OWNER]), getNotifications);
router.post(
  "/mark-notification-read",
  auth,
  role([ROLES.OWNER]),
  validator(validate.markNotificationAsRead),
  markNotificationAsRead
);
router.post(
  "/mark-all-notifications-read",
  auth,
  role([ROLES.OWNER]),
  markAllNotificationsAsRead
);

router.post(
  "/vara-verification-detail",
  // auth,
  // role([ROLES.OWNER]),
  validator(ownerValidate.varaVerificationDetail),
  upload([
    { name: "passportDoc", maxCount: 1 },
    { name: "proofOfFundsDoc", maxCount: 1 },
    { name: "proofOfAddressDoc", maxCount: 1 },
  ]),
  varaVerification
);

router.post(
  "/update-vara-verification-document",
  auth,
  role([ROLES.OWNER]),
  upload([
    { name: "passportDoc", maxCount: 1 },
    { name: "proofOfFundsDoc", maxCount: 1 },
    { name: "proofOfAddressDoc", maxCount: 1 },
  ]),
  updateVaraDocument
);

// ___________________________________
router.post(
  "/create-asset",
  auth,
  role([ROLES.OWNER]),
  upload([
    { name: "mainImage", maxCount: 1 },
    { name: "galleryImages", maxCount: 8 },
    { name: "regaCertificate", maxCount: 1 },
    { name: "legalDocuments", maxCount: 1 },
    { name: "spvDocuments", maxCount: 1 },
    { name: "spvSignature", maxCount: 1 },
    { name: "valuationReport", maxCount: 1 },
    { name: "titleDeed", maxCount: 1 },
  ]),
  createAsset
);

// GET MY ASSETS (owner's assets only)
router.get("/my-assets", auth, role([ROLES.OWNER]), getMyAssets);

// GET ALL ASSETS (owner's assets)
router.get("/assets", auth, role([ROLES.OWNER]), getAllAssets);

// GET BY CATEGORY NAME
router.get(
  "/assets/category/:name",
  auth,
  role([ROLES.OWNER]),
  getAssetsByCategoryName
);

// GET BY ASSET ID
router.get("/assets/:id", auth, role([ROLES.OWNER]), getAssetById);


// UPDATE ASSET
router.put(
  "/assets/:id",
  auth,
  role([ROLES.OWNER]),
  validator_(ownerValidate.assetIdParamSchema, "params"),
  upload([
    { name: "mainImage", maxCount: 1 },
    { name: "galleryImages", maxCount: 8 },
    { name: "regaCertificate", maxCount: 1 },
    { name: "legalDocuments", maxCount: 10 },
    { name: "spvDocuments", maxCount: 5 },
    { name: "valuationReport", maxCount: 5 },
    { name: "titleDeed", maxCount: 1 },
  ]),
  updateAsset
);

// DELETE ASSET
router.delete("/assets/:id", auth, role([ROLES.OWNER]), deleteAsset);

// GET ASSET CATEGORY
router.get("/assetCategory", auth, role([ROLES.OWNER]), getAssetCategory);

// Investors & funding — primary investments for an asset (owner must own asset)
router.get(
  "/asset/:assetId/investors",
  auth,
  role([ROLES.OWNER]),
  validator_(ownerValidate.assetRouteAssetIdParams, "params"),
  getAssetInvestors
);

//get asset by assetId
router.get("/asset/:assetId", auth, role([ROLES.OWNER]), getMyAssetById);

// MINT TOKENS — owner triggers minting after admin approves asset
router.post(
  "/asset/:assetId/mint",
  auth,
  role([ROLES.OWNER]),
  mintAssetTokens
);

router.post(
  "/connect-stripe-account",
  auth,
  role([ROLES.OWNER]),
  connectStripeAccount
);

router.get(
  "/get-stripe-status",
  auth,
  role([ROLES.OWNER]),
  getStripeStatus
);

router.post(
  "/staking/create",
  auth,
  role([ROLES.OWNER]),
  validator(ownerValidate.createStakingPool),
  createStakingPoolController
);

router.get(
  "/staking/my-pools",
  auth,
  role([ROLES.OWNER]),
  getOwnerStakingPoolsController
);



module.exports = router;
