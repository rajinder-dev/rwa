const Joi = require("joi");
const {
  LANGUAGE,
  CURRENCY,
  TIMEZONE,
  DATE_FORMAT,
  THEME,
  RISK_PROFILE,
  RISK_TOLERANCE,
  PAYMENT_METHOD,
} = require("../applicationConstants");

exports.changePassword = Joi.object({
  currentPassword: Joi.string().min(6).max(128).required(),
  newPassword: Joi.string().min(6).max(128).required(),
});

exports.updateProfileSettings = Joi.object({
  twoFactorAuthentication: Joi.boolean(),
  biometricAuthentication: Joi.boolean(),
  language: Joi.string().valid(...Object.values(LANGUAGE)),
  currency: Joi.string().valid(...Object.values(CURRENCY)),
  timezone: Joi.string().valid(...Object.values(TIMEZONE)),
  dateFormat: Joi.string().valid(...Object.values(DATE_FORMAT)),
  theme: Joi.string().valid(...Object.values(THEME)),
  portfolioVisibility: Joi.boolean(),
  activeTracking: Joi.boolean(),
  thirdPartyDataSharing: Joi.boolean(),
  riskTolerance: Joi.string().valid(
    ...Object.values(RISK_TOLERANCE).map((item) => item.key)
  ),
  autoReinvestDividends: Joi.boolean(),
  newPropertyAlerts: Joi.boolean(),
  minimumInvestmentAlerts: Joi.number(),
  emailNotifications: Joi.boolean(),
  smsNotifications: Joi.boolean(),
  pushNotifications: Joi.boolean(),
  payoutUpdates: Joi.boolean(),
  tokenIssuance: Joi.boolean(),
  complianceAlerts: Joi.boolean(),
  propertyUpdates: Joi.boolean(),
  marketingPromotions: Joi.boolean(),
});

exports.markNotificationAsRead = Joi.object({
  notificationId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid notificationId",
    }),
});

exports.startNafathValidation = Joi.object({
  idNumber: Joi.string()
    .length(10)
    .pattern(/^[0-9]+$/)
    .required(),
});

exports.statusNafathValidation = Joi.object({
  transId: Joi.string().required(),
});

exports.createInvestment = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
  tokenAmount: Joi.number().min(0.0001).required(),
  paymentMethod: Joi.string()
    .valid(...Object.values(PAYMENT_METHOD))
    .required(),
  cryptoTransactionHash: Joi.string().allow("", null).optional(),
  cardToken: Joi.string().allow("", null).optional(),
  paymentIntentId: Joi.string().allow("", null).optional(),
});

exports.createStripePaymentIntent = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
  tokenAmount: Joi.number().min(0.0001).required(),
  ownerId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid ownerId" }),
});

exports.requestWithdrawal = Joi.object({
  amount: Joi.number().min(0.01).required(),
});

exports.verifyWalletValidation = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
  address: Joi.string().required(),
  signature: Joi.string().required(),
  message: Joi.string().required(),
});

exports.stakeInPool = Joi.object({
  poolId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid poolId" }),
  amountInSAR: Joi.number().min(0.01).required(),
});

