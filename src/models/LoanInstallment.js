const mongoose = require("mongoose");
const { INSTALLMENT_STATUS, LOAN_PAYMENT_METHOD } = require("../applicationConstants");

const LoanInstallmentSchema = new mongoose.Schema(
  {
    loanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Loan",
      required: true,
    },
    installmentNumber: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true },
    principal: { type: Number, required: true, min: 0 },
    interest: { type: Number, required: true, min: 0 },
    emi: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: INSTALLMENT_STATUS,
      default: INSTALLMENT_STATUS[0],
    },
    paidAt: { type: Date, default: null },
    amountPaid: { type: Number, default: null },
    paymentMethod: {
      type: String,
      enum: LOAN_PAYMENT_METHOD,
      default: null,
    },
    transactionRef: { type: String, default: null },
    txHash: { type: String, default: null },
  },
  { timestamps: true }
);

LoanInstallmentSchema.index({ loanId: 1 });
LoanInstallmentSchema.index({ loanId: 1, installmentNumber: 1 }, { unique: true });
LoanInstallmentSchema.index({ status: 1 });
LoanInstallmentSchema.index({ dueDate: 1 });

module.exports = mongoose.model("LoanInstallment", LoanInstallmentSchema);
