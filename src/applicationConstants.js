// const { PartitionDateSource } = require("@aws-sdk/client-s3");

module.exports = {
  // 🔐 Roles
  ROLES: {
    ADMIN: "admin",
    OWNER: "assetOwner",
    INVESTOR: "investor",
    ALL: ["admin", "assetOwner", "investor"],
  },
  INVESTOR_TYPE: {
    INDIVIDUAL: "individual",
    INSTITUTION: "institution",
  },
  OWNER_TYPE: {
    INDIVIDUAL: "individual",
    CORPORATE: "corporate",
  },
  ID_TYPE: {
    PASSPORT: "passport",
    NATIONAL_ID: "national_id",
    DRIVER_LICENSE: "driver_license",
  },

  SIZE_UNIT: {
    SQ_FT: "sq ft",
    SQ_M: "sq m",
    ACRES: "acres",
  },

  ASSET_CATEGORIES: {
    REAL_ESTATE: "Real Estate",
    RENEWABLE_ENERGY: "Renewable Energy",
    COMMODITIES: "Commodities",
    ART_AND_COLLECTIBLES: "Art and Collectibles",
    LUXURY_GOODS: "Luxury Goods",
    SUPPLY_CHAIN_AND_INVENTORY: "Supply Chain and Inventory",
    EQUIPMENT_AND_MACHINERY: "Equipment & Machinery",
    DEBT_INSTRUMENTS: "Debt Instruments",
    ISLAMIC_FINANCE: "Islamic Finance",
  },

  VERIFICATION_TYPES: {
    TAQEEM_VALUATION: "Taqeem Valuation",
    REGA_VERIFICATION: "REGA Verification",
  },
  VERIFICATION_TEXT: {
    TAQEEM_VALUATION: "Saudi Authority for Accredited Valuers",
    REGA_VERIFICATION: "Real Estate General Authority",
  },

  DOCUMENTS_TYPES: ["application/pdf", "image/jpeg", "image/png", "image/jpg"],
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10 MB

  // ASSET_OWNED: {
  //   ONE: "1",
  //   TWO_TO_FIVE: "2-5",
  //   SIX_TO_TEN: "6-10",
  //   TEN_PLUS: "10+",
  // },

  ASSET_OWNED: {
    ONE: { key: "1", label: "Asset" },
    TWO_TO_FIVE: { key: "2-5", label: "Assets" },
    SIX_TO_TEN: { key: "6-10", label: "Assets" },
    TEN_PLUS: { key: "10+", label: "Assets" },
  },
  // INVESTMENT_EXPERIENCE: {
  //   BEGINNER: "beginner",
  //   INTERMEDIATE: "intermediate",
  //   EXPERIENCED: "experienced",
  //   EXPERT: "expert",
  // },
  INVESTMENT_EXPERIENCE: {
    BEGINNER: { key: "Beginner", label: "0-2 years" },
    INTERMEDIATE: { key: "Intermediate", label: "2-5 years" },
    EXPERIENCED: { key: "Experienced", label: "5-10 years" },
    EXPERT: { key: "Expert", label: "10+ years" },
  },
  RISK_TOLERANCE: {
    CONSERVATIVE: { key: "Conservative", label: "Minimal Risk" },
    MODERATE: { key: "Moderate", label: "Balanced approach" },
    AGGRESSIVE: { key: "Aggressive", label: "High growth potential" },
  },

  ANNUAL_INCOME: {
    LESS_THAN_50K: "Less than $50,000",
    BETWEEN_50K_AND_100K: "$50,000 - $100,000",
    BETWEEN_100K_AND_250K: "$100,000 - $250,000",
    BETWEEN_250K_AND_500K: "$250,000 - $500,000",
    MORE_THAN_500K: "$500,000+",
  },

  NET_WORTH: {
    LESS_THAN_100K: "Less than $100,000",
    BETWEEN_100K_AND_500K: "$100,000 - $500,000",
    BETWEEN_500K_AND_1M: "$500,000 - $1M",
    BETWEEN_1M_AND_5M: "$1M - $5M",
    MORE_THAN_5M: "$5M+",
  },

  PRIMARY_ASSET_TYPE: {
    REAL_ESTATE: "Real Estate",
    COMMODITIES: "Commodities",
    LUXURY_GOODS: "Luxury Goods",
    // ART_AND_COLLECTIBLES: "Art and Collectibles",
    // RENEWABLE_ENERGY: "Renewable Energy",
    // EQUIPMENT_AND_MACHINERY: "Equipment and Machinery",
    // OTHER: "Other",
  },
  BUSINESS_TYPE: {
    LIMITED_LIABILITY_COMPANY: "Limited Liability Company (LLC)",
    CORPORATION: "Corporation",
    PARTNERSHIP: "Partnership",
    TRUST: "Trust",
    INVESTMENT_FUND: "Investment Fund",
  },

  NUMBER_OF_EMPLOYEES: {
    ONE_TO_TEN: "1-10",
    ELEVEN_TO_FIFTY: "11-50",
    FIFTY_ONE_TO_TWO_HUNDRED: "51-200",
    TWO_HUNDRED_ONE_TO_FIVE_HUNDRED: "201-500",
    MORE_THAN_FIVE_HUNDRED: "500+",
  },

  FEATURES_AND_AMENITIES: [
    "Swimming Pool",
    "Gym & Spa",
    "24/7 Security",
    "Concierge Service",
    "Underground Parking",
    "Kids Play Area",
    "BBQ Area",
    "Marina Views",
    "Beach Access",
    "Metro Access",
    "High-Speed Elevators",
    "Business Lounge",
    "Covered Parking",
    "Garden",
    "Rooftop Terrace",
  ],
  PROPERTY_TYPE: ["Residential", "Commercial", "Industrial", "Land", "Retail"],

  LICENSE_TYPE: ["Holding Company", "Commercial", "Trading", "Professional"],
  // 💬 Messages
  MESSAGES: {
    USER_CREATED:
      "Your account has been created successfully. We're verifying your information with our admin team.",
    LOGIN_SUCCESS: "You have successfully signed in to your account.",
    UNAUTHORIZED: "You are not authorized to access this resource.",
    FORBIDDEN: "You do not have permission to access this resource.",
    INVALID_CREDENTIALS: "The email or password you entered is incorrect. Please try again.",
    USER_CREATION_FAILED: "The user creation failed. Please try again.",
    EMAIL_ALREADY_EXISTS: "The email address you entered is already in use. Please use a different email.",
    PROFILE_FETCHED: "Your profile has been fetched successfully.",
    RESET_LINK_SENT: "A password reset link has been sent to your email",
    PASSWORD_RESET_SUCCESS: "The password has been reset successfully",
    LOGOUT_SUCCESS: "You have been logged out successfully",
    PASSWORD_NOT_MATCH: "The passwords you entered do not match. Please try again.",
    PROFILE_UPDATED: "Your profile has been updated successfully",
    FAQ_GET_SUCCESS: "Frequently asked questions have been fetched successfully",
    PLATFORM_UPDATED: "Platform settings have been updated successfully",
    DATA_GET_SUCCESS: "Data has been fetched successfully",
    ACCOUNT_LOCKED: "Your account is locked. Please try again later",
    REGA_VERIFICATION_UPDATED: "REGA verification has been updated successfully",
    UNDER_REVIEW: "Your account is under review by the admin.",
    INACTIVE: "Your account is inactive. Please contact the admin.",
    SUSPENDED: "Your account is Suspended. Please contact the admin",
  },

  LOGS_MESSAGES: {
    admin: "Admin",
    owner: "Owner",
    investor: "Investor",
  },

  // 🔒 Token Types
  TOKEN_TYPES: {
    RWA_BLACKLIST: "rwa_blacklist:",
    RWA_USER_DETAILS: "rwa_user_details:",
  },
  STATUS: {
    ACTIVE: "Active",
    INACTIVE: "Inactive",
    SUSPENDED: "Suspended",
  },
  KYC: {
    VERIFIED: "Verified",
    PENDING: "Pending",
    UNDER_REVIEW: "Under Review",
    REJECTED: "Rejected",
  },
  VERIFY: {
    TRUE: true,
    FALSE: false,
  },
  LANGUAGE: {
    ENGLISH: "English",
    URDU: "Urdu",
    HINDI: "Hindi",
  },
  CURRENCY: {
    AED: "AED",
    USD: "USD",
    EUR: "EUR",
    GBP: "GBP",
  },
  TIMEZONE: {
    DUBAI: "Dubai(UTC+4)",
    LONDON: "London(UTC+0)",
    NEW_YORK: "New_York(UTC-5)",
    SINGAPORE: "Singapore(UTC+8)",
  },
  DATE_FORMAT: {
    DD_MM_YYYY: "DD-MM-YYYY",
    MM_DD_YYYY: "MM-DD-YYYY",
    YYYY_MM_DD: "YYYY-MM-DD",
  },
  THEME: {
    LIGHT: "Light",
    DARK: "Dark",
    SYSTEM: "System",
  },
  RISK_PROFILE: {
    CONSERVATIVE: "Conservative",
    MODERATE: "Moderate",
    AGGRESSIVE: "Aggressive",
  },
  NOTIFICATION_TYPES: {
    PAYOUT_UPDATE: "Payout Update",
    TOKEN_ISSUANCE: "Token Issuance",
    COMPLIANCE_ALERTS: "Compliance Alerts",
    PROPERTY_UPDATES: "Property Updates",
    MARKETING_PROMOTIONS: "Marketing Promotions",
  },
  NOTIFICATION_CHANNELS: {
    EMAIL: "Email",
    SMS: "SMS",
    PUSH: "Push",
  },
  PLATFORM_CONFIG: "PLATFORM_CONFIG",
  PLATFORM_ALLOWED_FIELDS: [
    "newUserRegistration",
    "assetListingApproval",
    "kycVerification",
    "maintenanceMode",
    "platformFee",
    "minimumInvestment",
    "twoFactoAuthenticationForAdmin",
    "emailVerification",
    "thirdPartyApiAccess",
    "sessionTimeout",
    "maxLoginAttempts",
    "bankName",
    "bankAccountNumber",
    "bankIban",
    "bankBeneficiaryName",
  ],
  VERIFICATION_STATUS: [
    "Pending Review",
    "Approved",
    "Under Review",
    "Rejected",
  ],
  ASSET_VERIFICATION_STATUS: [
    "Pending",
    "Approved",
    "Active",
    "Rejected",
    "Funded",
  ],
  // "Under Review",

  PAYMENT_METHOD: {
    SAR_BANK_TRANSFER: "SAR_BANK_TRANSFER",
    CREDIT_DEBIT_CARD: "CREDIT_DEBIT_CARD",
    CRYPTO_WALLET: "CRYPTO_WALLET",
  },

  PAYMENT_STATUS: ["PENDING", "COMPLETED", "FAILED"],

  INVESTMENT_STATUS: ["Pending", "Completed", "Failed", "Cancelled"],

  ORDER_SIDE: { SELL: "sell", BUY: "buy" },
  ORDER_TYPE: { MARKET: "market", LIMIT: "limit" },
  ORDER_STATUS: ["OPEN", "PARTIALLY_FILLED", "FILLED", "CANCELLED"],
  SECONDARY_TRADING_FEE_PERCENT: 0.25,

  // Liquidity classification by 24h volume (USD)
  LIQUIDITY_THRESHOLD_HIGH: 1000000,
  LIQUIDITY_THRESHOLD_MEDIUM: 100000,

  PAYOUT_TYPE: {
    RENTAL: "rental",
    DIVIDEND: "dividend",
    CAPITAL_GAINS: "capital_gains",
    REVENUE_SHARE: "revenue_share",
    STORAGE_FEE_REBATE: "storage_fee_rebate",
  },

  // Payout payment date offset: monthly=10th of next month, quarterly=15th, annual=15th Jan
  PAYOUT_DAY_MONTHLY: 10,
  PAYOUT_DAY_QUARTERLY: 15,
  PAYOUT_DAY_ANNUAL: 15,
  PAYOUT_STATUS: ["Pending", "Paid", "Cancelled"],
  WALLET_TX_TYPE: {
    PAYOUT_CREDIT: "payout_credit",
    WITHDRAWAL: "withdrawal",
  },
  WITHDRAWAL_STATUS: ["Pending", "Completed", "Failed", "Cancelled"],

  // Mortgage loan
  LOAN_STATUS: [
    "PENDING_REVIEW",
    "REJECTED",
    "APPROVED",
    "AWAITING_INVESTOR_SIGNATURE",
    "AWAITING_ADMIN_SIGNOFF",
    "ACTIVE",
    "REPAID",
  ],
  LOAN_PURPOSE: ["investment-in-other-assets", "business-expansion", "personal-use", "debt-refinancing", "other"],
  INSTALLMENT_STATUS: ["PENDING", "PAID", "OVERDUE"],
  LOAN_PAYMENT_METHOD: ["SADAD", "CRYPTO", "CARD", "BANK_TRANSFER"],
  MAX_LOAN_LTV_PERCENT: 70,

  LOGS_LEVEL: {
    INFO: "info",
    SUCCESS: "success",
    WARNING: "warning",
    ERROR: "error",
  },

  SPV_STRUCTURE_TYPE: {
    LIMITED_LIABILITY_COMPANY: "Limited Liability Company (LLC)",
    PRIVATE_LIMITED_COMPANY: "Private Limited Company(LTD)",
    SEGREGATED_PORTFOLIO_COMPANY: "Segregated Portfolio Company(SPC)",
    TRUST: "Trust",
    FOUNDATION: "Foundation",
  },

  ENERGY_TYPE: {
    SOLAR: "Solar",
    WIND: "Wind",
    HYDRO: "Hydro",
    GEOTHERMAL: "Geothermal",
    BIOMASS: "Biomass",
  },

  ENERGY_UNIT: {
    MW: "MW",
    KW: "KW",
    GW: "GW",
  },

  COMMODITY_TYPE: {
    GOLD: "Gold",
    SILVER: "Silver",
    PLATINUM: "Platinum",
    PALLADIUM: "Palladium",
    CRUDE_OIL: "Crude Oil",
    OTHER: "Other",
  },

  ART_CONDITION: {
    MINT: "Mint",
    EXCELLENT: "Excellent",
    GOOD: "Good",
    FAIR: "Fair",
  },
  LUXURY_CONDITION: {
    MINT: "Mint/Unworn",
    EXCELLENT: "Excellent",
    GOOD: "Good",
    FAIR: "Fair",
  },
  INVENTORY_TYPE: {
    RAW_MATERIAL: "Raw Material",
    FINISHED_GOODS: "Finished Goods",
    WORK_IN_PROGRESS: "Work In Progress",
    TRADING_GOODS: "Trading Goods",
  },

  CREDIT_RATING: {
    AAA: "AAA",
    AA: "AA",
    A: "A",
    BBB: "BBB",
    BB: "BB",
    UNRATED: "Unrated",
  },

  ISLAMIC_FINANCE_PRODUCT_TYPE: {
    SUKUK: "Sukuk (Islamic Bond)",
    MURABAHA: "Murabaha (Cost-Plus)",
    IJARA: "Ijara (Lease)",
    MUSHARAKA: "Musharaka (Partnership)",
    MUDARABA: "Mudaraba (Profit-Sharing)",
  },

  FAQ: [
    {
      question: "How does VARA compliance protect my investment?",
      answer:
        "VARA (Virtual Assets Regulatory Authority) compliance ensures that all tokenized assets meet strict regulatory standards, protecting your investment through oversight, transparency requirements, and investor protection measures.",
    },
    {
      question: "What is the role of DLD in tokenization?",
      answer:
        "The Dubai Land Department (DLD) verifies property ownership and ensures legal compliance for all tokenized real estate assets, providing an additional layer of security and legitimacy.",
    },
    {
      question: "How are rental payouts calculated?",
      answer:
        "Rental payouts are calculated based on your token ownership percentage. If you own 5% of the tokens, you receive 5% of the net rental income after property management fees and expenses.",
    },
    {
      question: "Can I sell my tokens on secondary markets?",
      answer:
        "Yes, tokens can be traded on VARA-approved secondary markets, subject to regulatory requirements and platform availability. This provides liquidity for your real estate investments.",
    },
    {
      question: "What happens with escrow funds at Zand Bank?",
      answer:
        "All investor funds are held in secure escrow accounts at Zand Bank until tokenization is complete. This ensures your investment is protected and only released when all regulatory requirements are met.",
    },
  ],
};
