const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const {
  STATUS,
  ROLES,
  KYC,
  LANGUAGE,
  CURRENCY,
  TIMEZONE,
  DATE_FORMAT,
  RISK_PROFILE,
  RISK_TOLERANCE,
  THEME,
  INVESTOR_TYPE,
  OWNER_TYPE,
  ID_TYPE,
  PRIMARY_ASSET_TYPE,
  ASSET_OWNED,
  INVESTMENT_EXPERIENCE,
  ANNUAL_INCOME,
  NET_WORTH,
  NUMBER_OF_EMPLOYEES,
  BUSINESS_TYPE,
  VERIFICATION_STATUS,
} = require("../applicationConstants");

const userSchema = new mongoose.Schema(
  {
    phoneNumber: { type: String, required: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES.ALL, required: true },
    investorType: { type: String, enum: Object.values(INVESTOR_TYPE) },
    ownerType: { type: String, enum: Object.values(OWNER_TYPE) },
    country: { type: String, required: true },

    ///////////Corporate type ///////////////////
    companyName: { type: String },
    licenseNumber: { type: String },
    businessType: { type: String, enum: Object.values(BUSINESS_TYPE) },
    taxIdNumber: { type: String },
    yearEstablished: { type: Number },
    numberOfEmployees: {
      type: Number,
      enum: Object.values(NUMBER_OF_EMPLOYEES),
    },
    businessAddress: { type: String },

    //////////Individual type ///////////////////
    firstName: { type: String },
    lastName: { type: String },
    dateOfBirth: { type: Date },
    nationality: { type: String },
    address: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    idType: { type: String, enum: Object.values(ID_TYPE) },
    idNumber: { type: String },
    ///////////////////////////////////
    primaryAssetType: { type: String, enum: Object.values(PRIMARY_ASSET_TYPE) },
    assetsOwned: {
      type: String,
      enum: Object.values(ASSET_OWNED).map((item) => item.key),
    },

    investmentExperience: {
      type: String,
      enum: Object.values(INVESTMENT_EXPERIENCE).map((item) => item.key),
    },
    annualIncome: { type: String,  default: "" },
    netWorth: { type: String,  default: "" },
    riskTolerance: {
      type: String,
      enum: Object.values(RISK_TOLERANCE).map((item) => item.key),
    },
    primaryInvestmentGoal: { type: String },

    idProofDocument: { type: String },
    addressProofDocument: { type: String },
    pdplConsent: { type: Boolean, default: false },
    privacyPolicy: { type: Boolean, default: false },
    accreditedInvestor: { type: Boolean, default: false },
    newInvestmentOpportunities: { type: Boolean, default: false },
    status: {
      type: String,
      enum: Object.values(STATUS),
      default: STATUS.INACTIVE,
    },
    kycStatus: {
      type: String,
      enum: Object.values(KYC),
      default: KYC.PENDING,
    },
    kycVerifiedAt: {
      type: Date,
      default: null,
    },
    verifiedByNafath: {
      type: Boolean,
      default: false,
    },
    nafathVerifiedAt: {
      type: Date,
      default: null,
    },
    nafathRejectionReason: {
      type: String,
      default: null,
    },
    nafathFilesNeedToBeUpdated: { type: [String], default: [] },

    nafathStatus: {
      type: String,
      enum: Object.values(VERIFICATION_STATUS),
      default: VERIFICATION_STATUS[0],
    },

    // nafathTransId: {
    //   type: String,
    //   default: null,
    // },
    // verifiedByREGA: {
    //   type: Boolean,
    //   default: false,
    // },
    // verifiedByREGA: {
    //   type: String,
    //   enum: Object.values(VERIFICATION_STATUS),
    //   default: VERIFICATION_STATUS[0], // IMPORTANT
    // },
    verifiedByVARA: {
      type: String,
      enum: Object.values(VERIFICATION_STATUS),
      default: VERIFICATION_STATUS[0], // IMPORTANT
    },
    verifiedByAdmin: {
      type: Boolean,
      default: false,
    },
    twoFactorAuthentication: {
      type: Boolean,
      default: false,
    },
    biometricAuthentication: {
      type: Boolean,
      default: false,
    },
    language: {
      type: String,
      enum: Object.values(LANGUAGE),
      default: LANGUAGE.ENGLISH,
    },
    currency: {
      type: String,
      enum: Object.values(CURRENCY),
      default: CURRENCY.AED,
    },
    timezone: {
      type: String,
      enum: Object.values(TIMEZONE),
      default: TIMEZONE.DUBAI,
    },
    dateFormat: {
      type: String,
      enum: Object.values(DATE_FORMAT),
      default: DATE_FORMAT.DD_MM_YYYY,
    },
    theme: { type: String, enum: Object.values(THEME), default: THEME.LIGHT },
    portfolioVisibility: { type: Boolean, default: false },
    activeTracking: { type: Boolean, default: false },
    thirdPartyDataSharing: { type: Boolean, default: false },
    autoReinvestDividends: { type: Boolean, default: false },
    newPropertyAlerts: { type: Boolean, default: false },
    minimumInvestmentAlerts: { type: Number },
    emailNotifications: { type: Boolean, default: true },
    smsNotifications: { type: Boolean, default: false },
    pushNotifications: { type: Boolean, default: false },
    payoutUpdates: { type: Boolean, default: true },
    tokenIssuance: { type: Boolean, default: true },
    complianceAlerts: { type: Boolean, default: true },
    propertyUpdates: { type: Boolean, default: true },
    marketingPromotions: { type: Boolean, default: false },

    loginAttempts: {
      type: Number,
      required: true,
      default: 0,
    },

    // 👇 Account lock time
    lockUntil: {
      type: Date,
      default: null,
    },

    // 👇 Optional: Log last login time
    lastLoginAt: {
      type: Date,
      default: null,
    },

    // 👇 Optional: Track IP of last login
    lastLoginIP: {
      type: String,
      default: null,
    },
    // Wallet fields
    walletAddress: {
      type: String,
      unique: true,
      sparse: true,
      default: undefined,
    },
    walletVerified: { type: Boolean, default: false },
    walletVerifiedAt: { type: Date, default: null },

    // nonce used for linking (rotated each request)
    walletNonce: {
      type: String,
      default: () => Math.floor(Math.random() * 1e9).toString(),
    },

    // SAR/cash balance for payouts and withdrawals (credited when payouts are paid)
    walletBalance: { type: Number, default: 0, min: 0 },

    stripeAccountId: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.statics.roles = ROLES.ALL;

userSchema.methods.isLocked = function () {
  return this.lockUntil && this.lockUntil > Date.now();
};

userSchema.methods.incrementLoginAttempts = function (maxAttempts) {
  const MAX_ATTEMPTS = maxAttempts;
  const LOCK_DURATION = 15 * 60 * 1000; // 15 minutes

  if (this.lockUntil && Date.now() > this.lockUntil) {
    this.loginAttempts = 1;
    this.lockUntil = undefined;
    return this.save();
  }

  this.loginAttempts += 1;

  if (this.loginAttempts >= MAX_ATTEMPTS) {
    this.lockUntil = new Date(Date.now() + LOCK_DURATION);
  }

  return this.save();
};

module.exports = mongoose.model("User", userSchema);
