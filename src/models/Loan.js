const mongoose = require("mongoose");
const {
  LOAN_STATUS,
  LOAN_PURPOSE,
} = require("../applicationConstants");

const LoanSchema = new mongoose.Schema(
  {
    loanId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
      required: true,
    },
    collateralTokens: { type: Number, required: true, min: 0 },
    collateralOwnershipPercent: { type: Number, default: null },
    collateralValueAtLoan: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "SAR" },
    interestRate: { type: Number, required: true, min: 0 },
    termMonths: { type: Number, required: true, min: 1 },
    monthlyPayment: { type: Number, required: true, min: 0 },
    purpose: {
      type: String,
      enum: LOAN_PURPOSE,
      default: LOAN_PURPOSE[0],
    },
    ltvRatio: { type: Number, default: null },
    bankPartner: { type: String, default: null },
    status: {
      type: String,
      enum: LOAN_STATUS,
      default: LOAN_STATUS[0],
    },
    creditScore: { type: Number, default: null },
    annualIncome: { type: Number, default: null },
    employmentStatus: { type: String, default: null },
    appliedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectionReason: { type: String, default: null },
    investorSignedAt: { type: Date, default: null },
    investorSignature: { type: String, default: null },
    docusignEnvelopeId: { type: String, default: null },
    adminSignedAt: { type: Date, default: null },
    adminSignatureUrl: { type: String, default: null },
    adminSignNotes: { type: String, default: null },
    disbursedAt: { type: Date, default: null },
    totalRepaid: { type: Number, default: 0 },
    documents: [
      {
        type: { type: String, required: true },
        fileUrl: { type: String, required: true },
        status: { type: String, default: "uploaded" },
      },
    ],
    agreementUrl: { type: String, default: null },
  },
  { timestamps: true }
);

LoanSchema.index({ userId: 1 });
LoanSchema.index({ assetId: 1 });
LoanSchema.index({ status: 1 });
LoanSchema.index({ appliedAt: -1 });

module.exports = mongoose.model("Loan", LoanSchema);
