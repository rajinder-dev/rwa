const Joi = require("joi");
const {
  ROLES,
} = require("../applicationConstants");

exports.assetIdParamSchema = Joi.object({
  id: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid asset id" }),
});

exports.assetRouteAssetIdParams = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid asset id" }),
});

exports.updateProfile = Joi.object({
  name: Joi.string().min(2).max(100),
  email: Joi.string().email(),
});

exports.deleteVaraDocumentSchema = Joi.object({
  documentType: Joi.string()
    .valid("passportDoc", "proofOfFundsDoc", "proofOfAddressDoc")
    .required(),
});

exports.varaVerificationDetail = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
  role: Joi.string().valid(ROLES.OWNER).required(),
});

exports.createStakingPool = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
  poolName: Joi.string().min(1).max(100).required(),
  annualYield: Joi.number().min(0).max(100).required(),
  lockPeriod: Joi.number().integer().min(1).required(),
  minStake: Joi.number().min(0).required(),
  targetStakeAmount: Joi.number().min(0).required(),
  benefits: Joi.array().items(Joi.string()).optional(),
});

