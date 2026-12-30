const mongoose = require("mongoose");
const Loan = require("../models/Loan");
const LoanInstallment = require("../models/LoanInstallment");
const Portfolio = require("../models/Portfolio");
const Asset = require("../models/Asset");
const paymentService = require("./paymentService");
const User = require("../models/User");
const {
  LOAN_STATUS,
  INSTALLMENT_STATUS,
  LOAN_PAYMENT_METHOD,
  MAX_LOAN_LTV_PERCENT,
  ASSET_VERIFICATION_STATUS,
  PAYMENT_METHOD,
  INVESTMENT_STATUS,
  ROLES,
} = require("../applicationConstants");

const mapLoanPaymentMethodToPaymentMethod = (loanMethod) => {
  const map = {
    SADAD: PAYMENT_METHOD.SAR_BANK_TRANSFER,
    BANK_TRANSFER: PAYMENT_METHOD.SAR_BANK_TRANSFER,
    CARD: PAYMENT_METHOD.CREDIT_DEBIT_CARD,
    CRYPTO: PAYMENT_METHOD.CRYPTO_WALLET,
  };
  return map[loanMethod] || PAYMENT_METHOD.SAR_BANK_TRANSFER;
};

/**
 * Amortization: returns array of { installmentNumber, dueDate, principal, interest, emi, balanceAfter }
 * No DB calls.
 */
function calculateAmortization(principal, annualRatePercent, termMonths, firstDueDate) {
  const r = annualRatePercent / 100 / 12;
  const emi =
    r <= 0
      ? principal / termMonths
      : (principal * r * Math.pow(1 + r, termMonths)) /
      (Math.pow(1 + r, termMonths) - 1);
  const schedule = [];
  let balance = principal;
  const roundedEmi = Math.round(emi * 100) / 100;

  for (let i = 1; i <= termMonths; i++) {
    const interest = Math.round(balance * r * 100) / 100;
    const principalPart = Math.round((roundedEmi - interest) * 100) / 100;
    balance = Math.round((balance - principalPart) * 100) / 100;
    if (i === termMonths) balance = 0;
    const dueDate = new Date(firstDueDate);
    dueDate.setMonth(firstDueDate.getMonth() + (i - 1));
    schedule.push({
      installmentNumber: i,
      dueDate: dueDate,
      principal: principalPart,
      interest,
      emi: roundedEmi,
      balanceAfter: balance,
    });
  }
  return schedule;
}

async function generateLoanId() {
  const year = new Date().getFullYear();
  const prefix = `LOAN-${year}-`;
  const last = await Loan.findOne({ loanId: new RegExp(`^${prefix}`) })
    .sort({ loanId: -1 })
    .select("loanId")
    .lean();
  let seq = 1;
  if (last?.loanId) {
    const match = last.loanId.match(new RegExp(`${prefix}(\\d+)`));
    if (match) seq = parseInt(match[1], 10) + 1;
  }
  return `${prefix}${String(seq).padStart(3, "0")}`;
}

const getActiveLoanCollateral = async (userId, assetId) => {
  const activeStatuses = [
    LOAN_STATUS[0], // PENDING_REVIEW
    LOAN_STATUS[2], // APPROVED
    LOAN_STATUS[3], // AWAITING_INVESTOR_SIGNATURE
    LOAN_STATUS[4], // AWAITING_ADMIN_SIGNOFF
    LOAN_STATUS[5], // ACTIVE
  ];

  const loans = await Loan.find({
    userId,
    assetId: new mongoose.Types.ObjectId(assetId),
    status: { $in: activeStatuses }
  }).select("collateralTokens").lean();

  return loans.reduce((sum, loan) => sum + (loan.collateralTokens || 0), 0);
};

const getCollateralPreview = async (userId, assetId) => {
  const assetIdObj = new mongoose.Types.ObjectId(assetId);
  console.log(userId, assetIdObj);
  const [portfolio, asset] = await Promise.all([
    Portfolio.findOne({ userId, assetId: assetIdObj }).lean(),
    Asset.findOne({
      _id: assetIdObj,
      status: ASSET_VERIFICATION_STATUS[2], // Active
    })
      .select("tokenEconomics basicInfo assetImages")
      .lean(),
  ]);

  if (!portfolio || portfolio.tokenAmount <= 0) {
    throw new Error("You do not own tokens in this asset or amount is zero.");
  }
  if (!asset) {
    throw new Error("Asset not found or not active.");
  }

  const activeLoanCollateral = await getActiveLoanCollateral(userId, assetIdObj);
  const freeTokens = portfolio.tokenAmount - (portfolio.reservedAmount || 0) - activeLoanCollateral;
  if (freeTokens <= 0) {
    throw new Error("You do not have any free tokens to use as collateral.");
  }

  const tokensToUse = freeTokens;
  const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
  const collateralValue = tokensToUse * pricePerToken;
  const maxLoanAmount = collateralValue > 0 ? collateralValue * (MAX_LOAN_LTV_PERCENT / 100) : 0;


  return {
    assetId: asset._id,
    assetName: asset.basicInfo?.assetName,
    mainImage: asset.assetImages?.mainImage || null,
    tokensOwned: tokensToUse,
    collateralValue: Math.round(collateralValue * 100) / 100,
    maxLoanAmount: Math.round(maxLoanAmount * 100) / 100,
    ltvPercent: MAX_LOAN_LTV_PERCENT,
  };
};

const applyLoan = async (userId, body) => {
  const { assetId, amount, termMonths, purpose, annualIncome, employmentStatus } = body;
  const interestRate = body.interestRate != null ? Number(body.interestRate) : 8;
  const assetIdObj = new mongoose.Types.ObjectId(assetId);

  const [portfolio, asset] = await Promise.all([
    Portfolio.findOne({ userId, assetId: assetIdObj }).lean(),
    Asset.findOne({
      _id: assetIdObj,
      status: ASSET_VERIFICATION_STATUS[2],
    })
      .select("tokenEconomics financialDetails basicInfo")
      .lean(),
  ]);

  if (!portfolio || portfolio.tokenAmount <= 0) {
    throw new Error("You do not own tokens in this asset or amount is zero.");
  }
  if (!asset) {
    throw new Error("Asset not found or not active.");
  }

  const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
  if (totalSupply <= 0) {
    throw new Error("Asset has no token supply.");
  }

  const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
  if (pricePerToken <= 0) {
    throw new Error("Asset token price is invalid.");
  }

  const activeLoanCollateral = await getActiveLoanCollateral(userId, assetIdObj);
  const freeTokens = portfolio.tokenAmount - (portfolio.reservedAmount || 0) - activeLoanCollateral;
  if (freeTokens <= 0) {
    throw new Error("You do not have any free tokens to use as collateral.");
  }

  // Validate LTV against the user's free portfolio holding
  const totalPortfolioValue = freeTokens * pricePerToken;
  const portfolioLtv = totalPortfolioValue > 0 ? (amount / totalPortfolioValue) * 100 : 0;

  if (portfolioLtv > MAX_LOAN_LTV_PERCENT) {
    throw new Error(`Loan amount exceeds maximum LTV (${MAX_LOAN_LTV_PERCENT}% of your available free portfolio).`);
  }

  // Require collateral value to simply match the requested amount
  const requiredCollateralValue = amount;
  const tokensToUse = requiredCollateralValue / pricePerToken;

  if (tokensToUse > freeTokens) {
    throw new Error(`Loan amount exceeds your available free collateral.`);
  }

  const collateralValue = tokensToUse * pricePerToken;
  // We store the actual portfolio LTV percent to reflect the risk of the loan vs their active holdings
  const ltv = portfolioLtv;

  const r = interestRate / 100 / 12;
  const monthlyPayment =
    r <= 0
      ? amount / termMonths
      : (amount * r * Math.pow(1 + r, termMonths)) /
      (Math.pow(1 + r, termMonths) - 1);

  const loanId = await generateLoanId();
  const ownershipPercent = totalSupply > 0 ? (tokensToUse / totalSupply) * 100 : 0;

  const loan = await Loan.create({
    loanId,
    userId,
    assetId: assetIdObj,
    collateralTokens: tokensToUse,
    collateralOwnershipPercent: Math.round(ownershipPercent * 100) / 100,
    collateralValueAtLoan: Math.round(collateralValue * 100) / 100,
    amount,
    interestRate,
    termMonths,
    monthlyPayment: Math.round(monthlyPayment * 100) / 100,
    purpose: purpose || "personal",
    ltvRatio: Math.round(ltv * 100) / 100,
    status: LOAN_STATUS[0],
    annualIncome: annualIncome ?? null,
    employmentStatus: employmentStatus ?? null,
    creditScore: null,
    documents: [],
  });

  return loan;
};

const getMyLoans = async (userId, opts = {}) => {
  const { status, tab, page = 1, limit = 20 } = opts;
  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);
  const filter = { userId: new mongoose.Types.ObjectId(userId) };

  const STATUS_GROUPS = {
    pending: ["PENDING_REVIEW"],
    sign: ["APPROVED", "AWAITING_INVESTOR_SIGNATURE"],
    final: ["AWAITING_ADMIN_SIGNOFF"],
    active: ["ACTIVE", "REPAID", "DEFAULTED"],
  };

  if (tab && tab.toLowerCase() !== "all") {
    const tabName = tab.toLowerCase();
    if (STATUS_GROUPS[tabName]) {
      filter.status = { $in: STATUS_GROUPS[tabName] };
    }
  } else if (status) {
    filter.status = status;
  }

  const [loans, total, allStatuses] = await Promise.all([
    Loan.find(filter)
      .populate("assetId", "basicInfo.assetName tokenEconomics assetImages.mainImage")
      .sort({ appliedAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    Loan.countDocuments(filter),
    Loan.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ])
  ]);

  const rawCounts = {};
  allStatuses.forEach(s => { rawCounts[s._id] = s.count; });

  const counts = {
    all: allStatuses.reduce((acc, curr) => acc + curr.count, 0),
    pending: STATUS_GROUPS.pending.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    sign: STATUS_GROUPS.sign.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    final: STATUS_GROUPS.final.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    active: STATUS_GROUPS.active.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
  };

  const items = await Promise.all(loans.map(async (l) => {
    let activeDetails = null;
    if (STATUS_GROUPS.active.includes(l.status)) {
      try {
        activeDetails = await getRepayOverview(l._id, userId);
      } catch (err) {
        console.error("Failed to load active loan details for", l._id, err);
      }
    }

    return {
      _id: l._id,
      loanId: l.loanId,
      assetId: l.assetId?._id,
      assetName: l.assetId?.basicInfo?.assetName,
      collateralOwnershipPercent: l.collateralOwnershipPercent,
      amount: l.amount,
      currency: l.currency,
      interestRate: l.interestRate,
      termMonths: l.termMonths,
      monthlyPayment: l.monthlyPayment,
      status: l.status,
      appliedAt: l.appliedAt,
      disbursedAt: l.disbursedAt,
      totalRepaid: l.totalRepaid,
      collateralTokens: l.collateralTokens,
      approvedAt: l.reviewedAt,
      activeDetails,
    };
  }));

  return {
    counts,
    items,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit)) || 1
    },
  };
};

const getLoanById = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId })
    .populate("assetId", "basicInfo tokenEconomics assetImages")
    .lean();
  return loan;
};

const getRepayOverview = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;

  const [loan, installments] = await Promise.all([
    Loan.findOne({ _id: id, userId })
      .populate("assetId", "basicInfo.assetName tokenEconomics")
      .lean(),
    LoanInstallment.find({ loanId: id }).sort({ installmentNumber: 1 }).lean(),
  ]);

  const activeStatuses = ["ACTIVE", "REPAID", "DEFAULTED"];
  if (!loan || !activeStatuses.includes(loan.status)) return null;

  const paid = installments.filter((i) => i.status === INSTALLMENT_STATUS[1]);
  const nextDue = installments.find((i) => i.status === INSTALLMENT_STATUS[0] || i.status === INSTALLMENT_STATUS[2]);
  const totalPaid = paid.reduce((s, i) => s + (i.amountPaid ?? i.emi), 0);
  const interestPaid = paid.reduce((s, i) => s + (i.interest || 0), 0);
  const totalInterest = installments.reduce((s, i) => s + (i.interest || 0), 0);
  const remainingBalance = nextDue ? nextDue.balanceAfter + nextDue.principal : 0;

  const totalSupply = loan.assetId?.tokenEconomics?.totalSupply ?? 1;
  const ownershipPercent = totalSupply > 0 ? (loan.collateralTokens / totalSupply) * 100 : 0;
  const collateralValue = loan.collateralValueAtLoan ?? loan.amount;

  return {
    loanId: loan.loanId,
    currency: loan.currency || "SAR",
    remainingBalance: Math.round(remainingBalance * 100) / 100,
    nextDue: nextDue
      ? {
        date: nextDue.dueDate,
        amount: nextDue.emi,
        principal: nextDue.principal,
        interest: nextDue.interest,
        installmentNumber: nextDue.installmentNumber,
        daysRemaining: Math.ceil((new Date(nextDue.dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
      }
      : null,
    paymentProgress: {
      paidCount: paid.length,
      totalCount: installments.length,
      percentComplete: installments.length > 0 ? Math.round((paid.length / installments.length) * 100) : 0,
      monthsRemaining: installments.length - paid.length,
      totalPaid: Math.round(totalPaid * 100) / 100,
    },
    originalLoan: loan.amount,
    interestPaid: Math.round(interestPaid * 100) / 100,
    interestRemaining: Math.round((totalInterest - interestPaid) * 100) / 100,
    interestRate: loan.interestRate,
    termMonths: loan.termMonths,
    monthlyPayment: loan.monthlyPayment,
    disbursedDate: loan.disbursedAt,
    nextDueDate: nextDue?.dueDate ?? null,
    collateral: {
      assetName: loan.assetId?.basicInfo?.assetName,
      ownershipPercent: Math.round(ownershipPercent * 100) / 100,
      value: collateralValue,
      locked: true,
    },
    agreementUrl: loan.agreementUrl ? `/api/investor/loans/${loan._id}/agreement` : null,
  };
};

const getSchedule = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId }).select("_id loanId status").lean();
  if (!loan) return null;

  const installments = await LoanInstallment.find({ loanId: id }).sort({ installmentNumber: 1 }).lean();
  const schedule = installments.map((i) => ({
    installmentNumber: i.installmentNumber,
    dueDate: i.dueDate,
    principal: i.principal,
    interest: i.interest,
    emi: i.emi,
    balance: i.balanceAfter,
    status: i.status === INSTALLMENT_STATUS[1] ? "Paid" : i.status === INSTALLMENT_STATUS[2] ? "Overdue" : "Due",
    paidAt: i.paidAt,
  }));

  return { loanId: loan.loanId, schedule };
};

const getHistory = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId }).select("_id loanId").lean();
  if (!loan) return null;

  const payments = await LoanInstallment.find({
    loanId: id,
    status: INSTALLMENT_STATUS[1],
  })
    .sort({ installmentNumber: 1 })
    .lean();

  return {
    loanId: loan.loanId,
    payments: payments.map((p) => ({
      installmentNumber: p.installmentNumber,
      date: p.paidAt,
      amount: p.amountPaid ?? p.emi,
      principal: p.principal,
      interest: p.interest,
      status: "Paid",
      paymentMethod: p.paymentMethod,
      transactionRef: p.transactionRef ?? null,
      txHash: p.txHash ?? null,
    })),
    totalRecorded: payments.length,
  };
};

const payInstallment = async (loanId, userId, body) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;

  const loan = await Loan.findOne({ _id: id, userId }).lean();
  if (!loan || loan.status !== LOAN_STATUS[5]) {
    throw new Error("Loan not found or not active.");
  }

  // const { installmentNumber, amount, paymentMethod, transactionRef, txHash, cardToken } = body;
  const { installmentNumber, amount } = body;
  let installment;

  if (installmentNumber != null) {
    installment = await LoanInstallment.findOne({
      loanId: id,
      installmentNumber,
      status: { $in: [INSTALLMENT_STATUS[0], INSTALLMENT_STATUS[2]] },
    }).lean();
  } else {
    installment = await LoanInstallment.findOne({
      loanId: id,
      status: { $in: [INSTALLMENT_STATUS[0], INSTALLMENT_STATUS[2]] },
    })
      .sort({ installmentNumber: 1 })
      .lean();
  }

  if (!installment) {
    throw new Error("No due installment found to pay.");
  }

  const payAmount = amount != null ? amount : installment.emi;
  if (payAmount < installment.emi * 0.99) {
    throw new Error("Payment amount is less than the due EMI.");
  }

  // const method = paymentMethod || LOAN_PAYMENT_METHOD[0];
  // const mappedPaymentMethod = mapLoanPaymentMethodToPaymentMethod(method);
  // const paymentContext = {
  //   type: "LOAN_INSTALLMENT",
  //   loanId: id,
  //   installmentNumber: installment.installmentNumber,
  //   userId,
  // };

  // const paymentResult = await paymentService.processPayment(
  //   paymentContext,
  //   payAmount,
  //   mappedPaymentMethod,
  //   {
  //     cryptoTransactionHash: txHash || transactionRef,
  //     cardToken,
  //   }
  // );

  const [admin, user] = await Promise.all([
    User.findOne({ role: ROLES[0] }).select("walletAddress").lean(),
    User.findOne({ _id: loan.userId }).select("walletAddress").lean(),
  ]);

  const investmentMock = {
    assetId: loan.assetId,
    fromWallet: user.walletAddress,
    toWallet: admin.walletAddress,
    amount: payAmount,
    userId: loan.userId,
    loanId: loan._id,
  };

  const paymentResult = await paymentService.processCryptoPayment(investmentMock, payAmount);

  if (!paymentResult.success) {
    throw new Error(`Crypto payment failed for installment ${installment.installmentNumber} of loan ${loan._id}: ${paymentResult.message}`);
  }

  const ref = paymentResult.data.reference;
  const now = new Date();
  await Promise.all([
    LoanInstallment.updateOne(
      { _id: installment._id },
      {
        status: INSTALLMENT_STATUS[1],
        paidAt: now,
        amountPaid: Math.round(payAmount * 100) / 100,
        paymentMethod: PAYMENT_METHOD.CRYPTO_WALLET,
        transactionRef: ref || null,
        txHash: ref,
      }
    ),
    Loan.updateOne(
      { _id: id },
      { $inc: { totalRepaid: Math.round(payAmount * 100) / 100 } }
    ),
  ]);

  const remaining = await LoanInstallment.countDocuments({
    loanId: id,
    status: { $in: [INSTALLMENT_STATUS[0], INSTALLMENT_STATUS[2]] },
  });

  if (remaining === 0) {
    await Loan.updateOne({ _id: id }, { status: LOAN_STATUS[6] });
  }

  const repayOverview = await getRepayOverview(loanId, userId);
  return {
    status: "completed",
    message: "Payment recorded successfully",
    data: repayOverview,
    paymentInstructions: null,
  };
};

const initiateSign = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId }).lean();
  // if (!loan || loan.status !== LOAN_STATUS[2] || loan.status !== LOAN_STATUS[3]) {
  //   throw new Error("Loan not found or not in APPROVED state.");
  // }
  const allowedStatuses = [LOAN_STATUS[2], LOAN_STATUS[3]];

  if (!loan || !allowedStatuses.includes(loan.status)) {
    throw new Error("Loan not found or not in a valid state.");
  }
  await Loan.updateOne(
    { _id: id },
    { status: LOAN_STATUS[3] }
  );
  return {
    success: true,
    signingUrl: null, // No external redirect needed for in-app signature
    message: "Loan is ready for signature. Please capture user signature.",
  };
};

const confirmSign = async (loanId, userId, body) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId }).lean();
  if (!loan || loan.status !== LOAN_STATUS[3]) {
    throw new Error("Loan not found or not awaiting investor signature.");
  }
  await Loan.updateOne(
    { _id: id },
    {
      status: LOAN_STATUS[4],
      investorSignedAt: new Date(),
      docusignEnvelopeId: body.envelopeId || null,
      investorSignature: body.signatureData || null,
    }
  );
  return { success: true, status: LOAN_STATUS[4] };
};

const getPendingDues = async (loanId, userId) => {
  const overview = await getRepayOverview(loanId, userId);
  if (overview && overview.nextDue) {
    return {
      ...overview,
      allowedPaymentMethods: ["CRYPTO_WALLET"],
    };
  }
  return null;
};

const getAgreement = async (loanId, userId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findOne({ _id: id, userId }).select("agreementUrl").lean();
  return loan?.agreementUrl || null;
};

module.exports = {
  calculateAmortization,
  generateLoanId,
  getActiveLoanCollateral,
  getCollateralPreview,
  applyLoan,
  getMyLoans,
  getLoanById,
  getRepayOverview,
  getSchedule,
  getHistory,
  payInstallment,
  initiateSign,
  confirmSign,
  getAgreement,
  getPendingDues,
};
