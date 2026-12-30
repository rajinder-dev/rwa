const Joi = require("joi");
const { LOAN_PURPOSE, LOAN_PAYMENT_METHOD } = require("../applicationConstants");

const objectIdHex = /^[0-9a-fA-F]{24}$/;

exports.applyLoan = Joi.object({
  assetId: Joi.string().pattern(objectIdHex).required(),
  amount: Joi.number().min(1).required(),
  interestRate: Joi.number().min(0).max(100).optional(),
  termMonths: Joi.number().integer().min(1).max(360).required(),
  purpose: Joi.string().valid(...LOAN_PURPOSE).required(),
  annualIncome: Joi.number().min(0).optional(), // optional just in case
  employmentStatus: Joi.string().allow("", null).optional(),
});

exports.loanIdParam = Joi.object({
  id: Joi.string().pattern(objectIdHex).required(),
});

exports.confirmSign = Joi.object({
  envelopeId: Joi.string().allow("", null).optional(),
  signatureData: Joi.string().required(),
});

exports.payInstallment = Joi.object({
  installmentNumber: Joi.number().integer().min(1).required(),
  amount: Joi.number().required(),
});

exports.reviewLoan = Joi.object({
  action: Joi.string().valid("approve", "reject").required(),
  rejectionReason: Joi.string().allow("", null).optional(),
});

exports.signOff = Joi.object({
  signatureData: Joi.string().required(),
  notes: Joi.string().allow("", null).optional(),
});
