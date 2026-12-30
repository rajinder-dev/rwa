const mongoose = require("mongoose");
const Loan = require("../models/Loan");
const LoanInstallment = require("../models/LoanInstallment");
const loanService = require("./loanService");
const paymentService = require("./paymentService");
const User = require("../models/User");
const {
  LOAN_STATUS,
  INSTALLMENT_STATUS,
  ROLES,
} = require("../applicationConstants");

const getLoans = async (opts = {}) => {
  const { status, tab, search, page = 1, limit = 20 } = opts;
  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);
  const filter = {};

  const STATUS_GROUPS = {
    pending: ["PENDING_REVIEW", "APPROVED", "AWAITING_INVESTOR_SIGNATURE"],
    signoff: ["AWAITING_ADMIN_SIGNOFF"],
    active: ["ACTIVE"],
    repaid: ["REPAID", "DEFAULTED"],
  };

  if (tab && tab.toLowerCase() !== "all" && tab.toLowerCase() !== "all loans") {
    const tabName = tab.toLowerCase().trim();
    if (STATUS_GROUPS[tabName]) {
      filter.status = { $in: STATUS_GROUPS[tabName] };
    }
  } else if (status) {
    filter.status = status;
  }

  if (search) {
    filter.$or = [
      { loanId: new RegExp(search, "i") },
    ];
  }

  const [loans, total, allStatuses] = await Promise.all([
    Loan.find(filter)
      .populate("userId", "firstName lastName email profileImage")
      .populate("assetId", "basicInfo.assetName")
      .sort({ appliedAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    Loan.countDocuments(filter),
    Loan.aggregate([
      { $match: {} }, // Match all for global counts
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ])
  ]);

  const rawCounts = {};
  allStatuses.forEach(s => { rawCounts[s._id] = s.count; });

  const counts = {
    all: allStatuses.reduce((acc, curr) => acc + curr.count, 0),
    pending: STATUS_GROUPS.pending.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    signoff: STATUS_GROUPS.signoff.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    active: STATUS_GROUPS.active.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
    repaid: STATUS_GROUPS.repaid.reduce((acc, s) => acc + (rawCounts[s] || 0), 0),
  };

  const items = await Promise.all(loans.map(async (l) => {
    let activeDetails = null;
    if (STATUS_GROUPS.active.includes(l.status) || STATUS_GROUPS.repaid.includes(l.status)) {
      try {
        activeDetails = await loanService.getRepayOverview(l._id, l.userId?._id || l.userId);
      } catch (err) {
        console.error("Failed to load active loan details for", l._id, err);
      }
    }

    return {
      _id: l._id,
      loanId: l.loanId,
      userId: l.userId?._id,
      user: l.userId ? {
        name: `${l.userId.firstName || ""} ${l.userId.lastName || ""}`.trim() || l.userId.email,
        email: l.userId.email,
        profileImage: l.userId.profileImage || null
      } : null,
      assetId: l.assetId?._id,
      assetName: l.assetId?.basicInfo?.assetName,
      amount: l.amount,
      currency: l.currency,
      interestRate: l.interestRate,
      ltvRatio: l.ltvRatio,
      termMonths: l.termMonths,
      monthlyPayment: l.monthlyPayment,
      status: l.status,
      appliedAt: l.appliedAt,
      reviewedAt: l.reviewedAt,
      disbursedAt: l.disbursedAt,
      totalRepaid: l.totalRepaid,
      repaidPercentage: l.totalRepaid > 0 && l.amount > 0 ? Math.round((l.totalRepaid / l.amount) * 1000) / 10 : 0,
      bankPartner: l.bankPartner,
      activeDetails,
    };
  }));

  return {
    counts,
    items,
    pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) || 1 },
  };
};

const getOverview = async () => {
  const [total, pendingReview, active, repaid, rejected] = await Promise.all([
    Loan.countDocuments(),
    Loan.countDocuments({ status: LOAN_STATUS[0] }),
    Loan.countDocuments({ status: LOAN_STATUS[5] }),
    Loan.countDocuments({ status: LOAN_STATUS[6] }),
    Loan.countDocuments({ status: LOAN_STATUS[1] }),
  ]);

  const disbursedAgg = await Loan.aggregate([
    { $match: { status: { $in: [LOAN_STATUS[5], LOAN_STATUS[6]] } } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  const disbursedAmount = disbursedAgg[0]?.total ?? 0;

  return {
    totalLoans: total,
    pendingReview,
    active,
    repaid,
    rejected,
    disbursedAmount,
    defaultRate: total > 0 ? Math.round((rejected / total) * 1000) / 10 : 0,
  };
};

const getLoanByIdAdmin = async (loanId) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;
  const loan = await Loan.findById(id)
    .populate("userId", "firstName lastName email phoneNumber")
    .populate("assetId", "basicInfo tokenEconomics")
    .populate("reviewedBy", "firstName lastName")
    .lean();
  return loan;
};

const reviewLoan = async (loanId, adminId, body) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;

  const loan = await Loan.findOne({ _id: id, status: LOAN_STATUS[0] }).lean();
  if (!loan) {
    throw new Error("Loan not found or not pending review.");
  }

  const { action, rejectionReason } = body;
  if (action === "reject") {
    await Loan.updateOne(
      { _id: id },
      {
        status: LOAN_STATUS[1],
        reviewedAt: new Date(),
        reviewedBy: adminId,
        rejectionReason: rejectionReason || "Rejected by admin",
      }
    );
    return { success: true, status: LOAN_STATUS[1] };
  }

  if (action === "approve") {
    await Loan.updateOne(
      { _id: id },
      {
        status: LOAN_STATUS[2],
        reviewedAt: new Date(),
        reviewedBy: adminId,
        rejectionReason: null,
      }
    );
    return { success: true, status: LOAN_STATUS[2] };
  }

  throw new Error("Invalid action. Use approve or reject.");
};

const createInstallmentsForLoan = async (loanId) => {
  const [existing, loan] = await Promise.all([
    LoanInstallment.countDocuments({ loanId }),
    Loan.findById(loanId).lean(),
  ]);
  if (existing > 0 || !loan || loan.status !== LOAN_STATUS[5]) return;

  const disbursedAt = loan.disbursedAt || new Date();
  const firstDueDate = new Date(disbursedAt);
  firstDueDate.setMonth(firstDueDate.getMonth() + 1);

  const schedule = loanService.calculateAmortization(
    loan.amount,
    loan.interestRate,
    loan.termMonths,
    firstDueDate
  );

  const docs = schedule.map((row) => ({
    loanId: loan._id,
    installmentNumber: row.installmentNumber,
    dueDate: row.dueDate,
    principal: row.principal,
    interest: row.interest,
    emi: row.emi,
    balanceAfter: row.balanceAfter,
    status: INSTALLMENT_STATUS[0],
  }));

  if (docs.length > 0) {
    await LoanInstallment.insertMany(docs);
  }
};

const signOff = async (loanId, adminId, body) => {
  const id = mongoose.Types.ObjectId.isValid(loanId) ? new mongoose.Types.ObjectId(loanId) : null;
  if (!id) return null;

  const loan = await Loan.findOne({ _id: id, status: LOAN_STATUS[4] }).lean();
  if (!loan) {
    throw new Error("Loan not found or not awaiting admin sign-off.");
  }

  const { signatureData, notes } = body;
  const now = new Date();

  const [admin, user] = await Promise.all([
    User.findOne({ _id: adminId }).select("walletAddress").lean(),
    User.findOne({ _id: loan.userId }).select("walletAddress").lean(),
  ]);
  if (!admin) {
    throw new Error("Admin not found.");
  }
  const investmentMock = {
    assetId: loan.assetId,
    fromWallet: admin.walletAddress,
    toWallet: user.walletAddress,
    amount: loan.amount,
    userId: loan.userId,
    loanId: loan._id,
  };


  const cryptoResult = await paymentService.processCryptoPayment(investmentMock, loan.amount);
  if (!cryptoResult.success) {
    throw new Error(`Crypto payment failed for loan ${loan._id}: ${cryptoResult.message}`);
  } else {
    const updateLoan = await Loan.updateOne(
      { _id: id },
      {
        status: LOAN_STATUS[5],
        adminSignedAt: now,
        adminSignatureUrl: signatureData || null,
        adminSignNotes: notes || null,
        disbursedAt: now,
      }
    );
    if (updateLoan.modifiedCount > 0) {
      await createInstallmentsForLoan(id);
    }
  }

  return { success: true, status: LOAN_STATUS[5], disbursedAt: now };
};

module.exports = {
  getLoans,
  getOverview,
  getLoanByIdAdmin,
  reviewLoan,
  signOff,
  createInstallmentsForLoan,
};
