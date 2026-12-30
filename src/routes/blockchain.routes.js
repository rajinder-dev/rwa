const router = require("express").Router();
const Joi = require("joi");
const {
  getTokenInfoController,
  getWalletBalanceController,
  getPropertyMetadataController,
  mintTokensController,
  burnTokensController,
  transferTokensController,
  freezeWalletController,
  freezePartialTokensController,
  unfreezePartialTokensController,
  pauseTokenController,
  unpauseTokenController,
  updateValuationController,
  recoverWalletController,
} = require("../controllers/blockchainController");
const auth = require("../middlewares/authMiddleware");
const role = require("../middlewares/roleMiddleware");
const { ROLES } = require("../applicationConstants");

// ── Validation Helpers ──────────────────────────────────────────────────

const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

const validateParams = (schema) => async (req, res, next) => {
  try {
    await schema.validateAsync(req.params);
    next();
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// ── Joi Schemas ─────────────────────────────────────────────────────────

const ethAddress = Joi.string().pattern(/^0x[a-fA-F0-9]{40}$/).required();
const mongoId = Joi.string().length(24).hex().required();

const assetIdParams = Joi.object({ assetId: mongoId });

const balanceParams = Joi.object({
  assetId: mongoId,
  walletAddress: ethAddress,
});

const mintSchema = Joi.object({
  toWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const burnSchema = Joi.object({
  fromWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const transferSchema = Joi.object({
  fromWallet: ethAddress.allow(null, "").optional(),
  toWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const freezeWalletSchema = Joi.object({
  walletAddress: ethAddress,
  freeze: Joi.boolean().required(),
});

const freezePartialSchema = Joi.object({
  walletAddress: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const valuationSchema = Joi.object({
  newValuation: Joi.number().integer().positive().required(),
});

const recoverSchema = Joi.object({
  lostWallet: ethAddress,
  newWallet: ethAddress,
  investorOnchainID: ethAddress,
});

// ── Read Routes (Admin + Owner) ─────────────────────────────────────────

router.get(
  "/token/:assetId/info",
  auth, role([ROLES.ADMIN, ROLES.OWNER]),
  validateParams(assetIdParams),
  getTokenInfoController
);

router.get(
  "/token/:assetId/balance/:walletAddress",
  auth, role([ROLES.ADMIN, ROLES.OWNER, ROLES.INVESTOR]),
  validateParams(balanceParams),
  getWalletBalanceController
);

router.get(
  "/token/:assetId/property",
  auth, role([ROLES.ADMIN, ROLES.OWNER]),
  validateParams(assetIdParams),
  getPropertyMetadataController
);

// ── Write Routes (Admin Only) ───────────────────────────────────────────

router.post(
  "/token/:assetId/mint",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(mintSchema),
  mintTokensController
);

router.post(
  "/token/:assetId/burn",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(burnSchema),
  burnTokensController
);

router.post(
  "/token/:assetId/transfer",
  auth, role([ROLES.ADMIN, ROLES.OWNER]),
  validateParams(assetIdParams),
  validator(transferSchema),
  transferTokensController
);

router.post(
  "/token/:assetId/freeze-wallet",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(freezeWalletSchema),
  freezeWalletController
);

router.post(
  "/token/:assetId/freeze-tokens",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(freezePartialSchema),
  freezePartialTokensController
);

router.post(
  "/token/:assetId/unfreeze-tokens",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(freezePartialSchema),
  unfreezePartialTokensController
);

router.post(
  "/token/:assetId/pause",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  pauseTokenController
);

router.post(
  "/token/:assetId/unpause",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  unpauseTokenController
);

router.post(
  "/token/:assetId/update-valuation",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(valuationSchema),
  updateValuationController
);

router.post(
  "/token/:assetId/recover-wallet",
  auth, role([ROLES.ADMIN]),
  validateParams(assetIdParams),
  validator(recoverSchema),
  recoverWalletController
);

module.exports = router;
