const Joi = require("joi");
const {
  STATUS,
  VERIFICATION_STATUS,
  PAYOUT_TYPE,
  KYC,
} = require("../applicationConstants");

/** GET /investors/:investorId */
exports.investorIdParam = Joi.object({
  investorId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid investor id" }),
});

/** GET /investors/:investorId ?page=&limit= */
exports.investorDetailQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

/** GET /owners/:ownerId */
exports.ownerIdParam = Joi.object({
  ownerId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid owner id" }),
});

/** Unified admin verification detail: GET ?type=NAFATH|REGA|VARA|TAUFEEQ&id=ObjectId */
exports.verificationDetailQuery = Joi.object({
  type: Joi.string().valid("NAFATH", "REGA", "VARA", "TAUFEEQ").required(),
  id: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid id" }),
});

exports.updatePlatformSettings = Joi.object({
  newUserRegistration: Joi.boolean(),
  assetListingApproval: Joi.boolean(),
  kycVerification: Joi.boolean(),
  maintenanceMode: Joi.boolean(),
  platformFee: Joi.number(),
  minimumInvestment: Joi.number(),

  twoFactoAuthenticationForAdmin: Joi.boolean(),
  emailVerification: Joi.number(),
  thirdPartyApiAccess: Joi.boolean(),
  sessionTimeout: Joi.number(),
  maxLoginAttempts: Joi.number(),
});

exports.verifyRegaAsset = Joi.object({
  regaId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid regaId",
    }),
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
  status: Joi.boolean().required(),
});

exports.verifyVaraDocument = Joi.object({
  varaId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid varaId",
    }),
  // userId: Joi.string()
  //   .pattern(/^[0-9a-fA-F]{24}$/)
  //   .required()
  //   .messages({
  //     "string.pattern.base": "Invalid userId",
  //   }),
  status: Joi.string().valid(...Object.values(VERIFICATION_STATUS)).required(),
  rejectionReason: Joi.string().allow("", null).optional(),
  filesNeedToBeUpdated: Joi.array().items(Joi.string()).optional(),
});

exports.verifyRejectRegaAsset = Joi.object({
  regaId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid regaId",
    }),
  // userId: Joi.string()
  //   .pattern(/^[0-9a-fA-F]{24}$/)
  //   .required()
  //   .messages({
  //     "string.pattern.base": "Invalid userId",
  //   }),
  status: Joi.boolean().required(),
  rejectionReason: Joi.string().allow("", null).optional(),
  filesNeedToBeUpdated: Joi.array().items(Joi.string()).optional(),
});

exports.verifyRejectPropertyValuationReport = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid assetId",
    }),
  isValuationReportVerified: Joi.string().valid(...Object.values(VERIFICATION_STATUS)).required(),
  rejectionReason: Joi.string().allow("", null).optional(),
  filesNeedToBeUpdated: Joi.array().items(Joi.string()).optional(),
});

exports.verifyUser = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
});

/** Admin sets user KYC status (Verified / Pending / Under Review) */
exports.verifyKyc = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid userId" }),
  kycStatus: Joi.string()
    .valid(...Object.values(KYC))
    .required(),
});

exports.verifyNafathUser = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
  nafathStatus: Joi.string()
    .valid(...Object.values(VERIFICATION_STATUS))
    .required(),
  rejectionReason: Joi.string().allow("", null).optional(),
  filesNeedToBeUpdated: Joi.array().items(Joi.string()).optional(),
});

exports.usersForVerification = Joi.object({
  role: Joi.string().valid("investor", "owner", "assetowner").required(),
  search: Joi.string().allow("", null).optional(),
  type: Joi.string().valid("ALL", "NAFATH", "REGA", "VARA").required(),
  status: Joi.string().valid("All", ...Object.values(VERIFICATION_STATUS)).required(),
  page: Joi.number().required(),
  limit: Joi.number().required(),
});

exports.changeUserStatus = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "Invalid userId",
    }),
  status: Joi.string()
    .valid(...Object.values(STATUS))
    .required(),
});

exports.rejectAsset = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
  rejectionReason: Joi.string().allow("", null).required(),
  filesNeedToBeUpdated: Joi.array().items(Joi.string()).optional(),
});

exports.approvesset = Joi.object({
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
});

exports.createPayout = Joi.object({
  userId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid userId" }),
  assetId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid assetId" }),
  amount: Joi.number().min(0.01).required(),
  type: Joi.string()
    .valid(...Object.values(PAYOUT_TYPE))
    .optional(),
  periodStart: Joi.date().optional(),
  periodEnd: Joi.date().optional(),
  memo: Joi.string().allow("", null).optional(),
});

exports.approveStakingPool = Joi.object({
  poolId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid poolId" }),
});

exports.rejectStakingPool = Joi.object({
  poolId: Joi.string()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({ "string.pattern.base": "Invalid poolId" }),
  rejectionReason: Joi.string().min(1).max(500).required(),
});

