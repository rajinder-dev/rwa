const mongoose = require("mongoose");
const User = require("../models/User");
const Asset = require("../models/Asset");
const Investment = require("../models/Investment");
const Transaction = require("../models/Transaction");
const portfolioService = require("./portfolioService");
const Platform = require("../models/Platform");
const RegaVerification = require("../models/RegaVerification");
const VaraVerification = require("../models/VaraVerification");
const { sendTransactionalEmail: sendEmail } = require("./emailService");
const { client } = require("../config/redis");
const ActivityLog = require("../models/ActivityLog");
const {
  ROLES,
  MESSAGES,
  PLATFORM_ALLOWED_FIELDS,
  STATUS,
  TOKEN_TYPES,
  VERIFICATION_STATUS,
  ASSET_VERIFICATION_STATUS,
  INVESTMENT_STATUS,
  KYC,
  LOGS_LEVEL,
  ASSET_CATEGORIES,
  PAYMENT_METHOD,
} = require("../applicationConstants");

const { getSignObjectS3 } = require("../config/aws.js");
const blockchainService = require("../blockchain");
const notificationService = require("../services/notificationService");
const { sendNotificationToUser } = require("./notificationService.js");

/** MoM % for dashboard KPIs (same rounding as getPlatformAnalytics). */
const dashboardPctChange = (curr, prev) =>
  prev > 0
    ? Math.round(((curr - prev) / prev) * 1000) / 10
    : curr > 0
      ? 100
      : 0;

/** This-period count or amount as % of all-time total (e.g. 20 new this month / 100 users → 20%). */
const dashboardPctOfTotal = (part, whole) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : part > 0 ? 100 : 0;

const formatRelativeTime = (date) => {
  const ms = Date.now() - new Date(date).getTime();
  if (ms < 0) return "just now";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} sec ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? "" : "s"} ago`;
  const mo = Math.floor(day / 30);
  return `${mo} mo ago`;
};

const dashboardUserDisplayName = (u) => {
  if (!u) return "Unknown";
  return (
    u.companyName ||
    [u.firstName, u.lastName].filter(Boolean).join(" ") ||
    u.email ||
    "User"
  );
};

/** First legal doc, title deed, first SPV doc — flat optional keys (no arrays). */
const pickSingularAssetDocsForDashboard = (asset) => {
  const documentation = asset.documentation;
  const spvDetails = asset.spvDetails;
  const out = {};
  const legal = documentation?.legalDocuments?.find((d) => d?.fileUrl);
  if (legal) out.legalDocument = legal;
  if (documentation?.titleDeed?.fileUrl)
    out.titleDeed = documentation.titleDeed;
  const spv = spvDetails?.spvDocuments?.find((d) => d?.fileUrl);
  if (spv) out.spvDocument = spv;
  return out;
};

// ✅ Register function
const getMyNotifications = async (req, res) => {
  try {
    return await notificationService.getMyNotifications(req, res);
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

const markNotificationRead = async (req, res) => {
  try {
    return await notificationService.markNotificationRead(req, res);
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    return await notificationService.markAllNotificationsRead(req, res);
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

const platformSettingsUpdate = async (req) => {
  try {
    const userId = req.user.id;
    const role = req.user.role;

    // Only ADMIN should update platform settings
    if (role !== ROLES.ADMIN) {
      throw new Error("Only admin can update platform settings");
    }

    const data = req.body;

    // Get the only platform record (create if not exists)
    let platform = await Platform.findOne();

    if (!platform) {
      platform = new Platform(); // create default
    }

    // Update only allowed fields dynamically
    Object.keys(data).forEach((key) => {
      if (PLATFORM_ALLOWED_FIELDS.includes(key)) {
        platform[key] = data[key];
      }
    });

    await platform.save();

    return {
      message:
        MESSAGES.PLATFORM_UPDATED || "Platform settings updated successfully",
    };
  } catch (error) {
    console.log(error);
    throw new Error(error.message || "Update failed.");
  }
};

const investors = async (req) => {
  try {
    const { search, kycStatus, status, page = 1, limit = 10 } = req.query;

    const filter = { role: ROLES.INVESTOR };

    // 🔍 Search filter
    if (search) {
      filter.$or = [
        { name: new RegExp(search, "i") },
        { email: new RegExp(search, "i") },
      ];
    }

    // 🟦 KYC filter
    if (kycStatus) {
      filter.kycStatus = kycStatus;
    }

    // 🟩 Status filter
    if (status) {
      filter.status = status;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit, 10);

    const [data, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .skip(skip)
        .limit(limitNum)
        .sort({ createdAt: -1 })
        .lean(),

      User.countDocuments(filter),
    ]);

    let rows = data;
    if (data.length > 0) {
      const userIds = data.map((u) => u._id);
      const statsAgg = await Investment.aggregate([
        { $match: { userId: { $in: userIds } } },
        {
          $group: {
            _id: "$userId",
            totalInvested: { $sum: "$amountPaid" },
            assetIds: { $addToSet: "$assetId" },
          },
        },
        {
          $project: {
            _id: 1,
            totalInvested: 1,
            totalAssetsInvested: { $size: "$assetIds" },
          },
        },
      ]);
      const statsByUserId = Object.fromEntries(
        statsAgg.map((s) => [s._id.toString(), s]),
      );
      rows = data.map((u) => {
        const s = statsByUserId[u._id.toString()];
        return {
          ...u,
          // totalInvestedAmount: s
          //   ? Math.round(s.totalInvested * 100) / 100
          //   : 0,
          totalInvestedAmount: s ? s.totalInvested : 0,
          totalAssetsInvested: s ? s.totalAssetsInvested : 0,
        };
      });
    }

    return {
      page: parseInt(page, 10),
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
      data: rows,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

const owners = async (req) => {
  try {
    const { search, kycStatus, status, page = 1, limit = 10 } = req.query;

    const filter = { role: ROLES.OWNER };

    // 🔍 Search filter
    if (search) {
      filter.$or = [
        { name: new RegExp(search, "i") },
        { email: new RegExp(search, "i") },
      ];
    }

    // 🟦 KYC filter
    if (kycStatus) {
      filter.kycStatus = kycStatus;
    }

    // 🟩 Status filter
    if (status) {
      filter.status = status;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit, 10);

    const [data, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .skip(skip)
        .limit(limitNum)
        .sort({ createdAt: -1 })
        .lean(),

      User.countDocuments(filter),
    ]);

    let rows = data;
    if (data.length > 0) {
      const ownerIds = data.map((u) => u._id);
      const statsAgg = await Asset.aggregate([
        { $match: { createdBy: { $in: ownerIds } } },
        {
          $group: {
            _id: "$createdBy",
            assetsCreatedCount: { $sum: 1 },
            totalAssetsValue: {
              $sum: { $ifNull: ["$financialDetails.totalAssetValue", 0] },
            },
          },
        },
      ]);
      const statsByOwnerId = Object.fromEntries(
        statsAgg.map((s) => [s._id.toString(), s]),
      );
      rows = data.map((u) => {
        const s = statsByOwnerId[u._id.toString()];
        return {
          ...u,
          assetsCreatedCount: s ? s.assetsCreatedCount : 0,
          totalAssetsValue: s ? s.totalAssetsValue : 0,
          // totalAssetsValue: s
          //   ? Math.round(s.totalAssetsValue * 100) / 100
          //   : 0,
        };
      });
    }

    // console.log(rows);

    return {
      page: parseInt(page, 10),
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
      data: rows,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

const adminInvestorInvestmentPopulate = {
  path: "assetId",
  select:
    "basicInfo.assetName basicInfo.propertySpecifications.propertyType status tokenEconomics.tokenPriceUSD assetCategory",
  populate: { path: "assetCategory", select: "name" },
};

const mapAdminInvestorInvestmentRow = (inv, liveStatus, fundedStatus) => {
  const amountPaid = inv.amountPaid || 0;
  const asset = inv.assetId;
  const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
  const tokens = inv.tokensPurchased || 0;
  const currentValue = tokens * price;
  let roiPercent = null;
  if (amountPaid > 0) {
    roiPercent =
      Math.round(((currentValue - amountPaid) / amountPaid) * 10000) / 100;
  }
  return {
    investmentId: inv._id,
    assetId: asset?._id ?? inv.assetId,
    assetName: asset?.basicInfo?.assetName || "-",
    type:
      asset?.assetCategory?.name ||
      asset?.basicInfo?.propertySpecifications?.propertyType ||
      "-",
    paymentMethod: inv.paymentMethod,
    transactionId:
      inv.paymentMethod === "CRYPTO" ? inv.txHash : inv.stripePaymentIntentId,
    investedAmount: Math.round(amountPaid * 100) / 100,
    tokens,
    currentValue: Math.round(currentValue * 100) / 100,
    roiPercent,
    assetStatus: asset?.status ?? null,
    investedAt: inv.createdAt,
  };
};

const summarizeInvestorInvestments = (
  investmentsRaw,
  liveStatus,
  fundedStatus,
) => {
  const activeAssetIds = new Set();
  const fundedAssetIds = new Set();
  let totalInvested = 0;
  let portfolioValue = 0;
  for (const inv of investmentsRaw) {
    const amountPaid = inv.amountPaid || 0;
    totalInvested += amountPaid;
    const asset = inv.assetId;
    const price = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
    const tokens = inv.tokensPurchased || 0;
    const currentValue = tokens * price;
    portfolioValue += currentValue;
    if (asset && String(asset.status) === String(liveStatus)) {
      activeAssetIds.add(asset._id.toString());
    }
    if (asset && String(asset.status) === String(fundedStatus)) {
      fundedAssetIds.add(asset._id.toString());
    }
  }
  return {
    totalInvestedAmount: totalInvested,
    portfolioValue,
    activeAssetsCount: activeAssetIds.size,
    fundedAssetsCount: fundedAssetIds.size,
  };
};

// -------------------------------------------------------
// ADMIN: single investor profile (KPIs + investment rows)
// -------------------------------------------------------
const getAdminInvestorById = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error(MESSAGES.FORBIDDEN);
    }

    const { investorId } = req.params;
    if (!investorId) throw new Error("Investor ID is required");

    const page = Number(req.query.page) || 1;
    const limitNum = Number(req.query.limit) || 10;
    const skip = (page - 1) * limitNum;

    const user = await User.findById(investorId).select("-password").lean();
    if (!user) throw new Error("User not found");
    if (user.role !== ROLES.INVESTOR) {
      throw new Error("User is not an investor");
    }

    const displayName =
      user.companyName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.email;
    const location =
      [user.city, user.state, user.country].filter(Boolean).join(", ") ||
      user.address ||
      null;

    const profile = {
      _id: user._id,
      displayName,
      role: user.role,
      email: user.email,
      phoneNumber: user.phoneNumber,
      location,
      status: user.status,
      kycStatus: user.kycStatus,
      kycVerifiedAt: user.kycVerifiedAt,
      verifiedByAdmin: user.verifiedByAdmin,
      nafathStatus: user.nafathStatus,
      nafathId: user._id,
      investorType: user.investorType,
      createdAt: user.createdAt,
      profileImageUrl: null,
    };

    const oid = new mongoose.Types.ObjectId(investorId);
    const liveStatus = ASSET_VERIFICATION_STATUS[2];
    const fundedStatus = ASSET_VERIFICATION_STATUS[4];

    const [total, pageRaw, allForSummary] = await Promise.all([
      Investment.countDocuments({ userId: oid }),
      Investment.find({ userId: oid })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate(adminInvestorInvestmentPopulate)
        .lean(),
      Investment.find({ userId: oid })
        .sort({ createdAt: -1 })
        .populate(adminInvestorInvestmentPopulate)
        .lean(),
    ]);

    const summary = summarizeInvestorInvestments(
      allForSummary,
      liveStatus,
      fundedStatus,
    );

    const investments = {
      data: pageRaw.map((inv) =>
        mapAdminInvestorInvestmentRow(inv, liveStatus, fundedStatus),
      ),
      page,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    };

    const [idProofDocument, addressProofDocument] = await Promise.all([
      docFromUrl("ID Proof", user.idProofDocument || null, null),
      docFromUrl("Address Proof", user.addressProofDocument || null, null),
    ]);

    const documents = {
      idProofDocument,
      addressProofDocument,
    };

    return {
      message: "Investor details fetched successfully",
      data: { profile, summary, investments, documents },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch investor details");
  }
};

// -------------------------------------------------------
// ADMIN: single owner profile (asset KPIs only, no investments)
// -------------------------------------------------------
const getAdminOwnerById = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error(MESSAGES.FORBIDDEN);
    }

    const { ownerId } = req.params;
    if (!ownerId) throw new Error("Owner ID is required");

    const user = await User.findById(ownerId).select("-password").lean();
    const vara = await VaraVerification.findOne({ userId: ownerId }).lean();
    if (!user) throw new Error("User not found");
    if (user.role !== ROLES.OWNER) {
      throw new Error("User is not an owner");
    }

    const displayName =
      user.companyName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.email;
    const location =
      [user.city, user.state, user.country].filter(Boolean).join(", ") ||
      user.address ||
      null;

    const profile = {
      _id: user._id,
      displayName,
      role: user.role,
      email: user.email,
      phoneNumber: user.phoneNumber,
      location,
      status: user.status,
      kycStatus: user.kycStatus,
      kycVerifiedAt: user.kycVerifiedAt,
      verifiedByAdmin: user.verifiedByAdmin,
      nafathStatus: user.nafathStatus,
      nafathId: user._id,
      verifiedByVARA: user.verifiedByVARA,
      varaId: vara?._id,
      ownerType: user.ownerType,
      companyName: user.companyName,
      createdAt: user.createdAt,
      profileImageUrl: null,
    };

    const oid = new mongoose.Types.ObjectId(ownerId);
    const activeLabel = ASSET_VERIFICATION_STATUS[2];
    const fundedLabel = ASSET_VERIFICATION_STATUS[4];

    const [aggRow] = await Asset.aggregate([
      { $match: { createdBy: oid } },
      {
        $group: {
          _id: null,
          totalAssetsCreated: { $sum: 1 },
          totalAssetsValue: {
            $sum: { $ifNull: ["$financialDetails.totalAssetValue", 0] },
          },
          activeAssetsCount: {
            $sum: { $cond: [{ $eq: ["$status", activeLabel] }, 1, 0] },
          },
          fundedAssetsCount: {
            $sum: { $cond: [{ $eq: ["$status", fundedLabel] }, 1, 0] },
          },
        },
      },
    ]);

    const summary = {
      totalAssetsCreated: aggRow?.totalAssetsCreated ?? 0,
      totalAssetsValue: aggRow?.totalAssetsValue ?? 0,
      activeAssetsCount: aggRow?.activeAssetsCount ?? 0,
      fundedAssetsCount: aggRow?.fundedAssetsCount ?? 0,
    };

    const [idProofDocument, addressProofDocument] = await Promise.all([
      docFromUrl("ID Proof", user.idProofDocument || null, null),
      docFromUrl("Address Proof", user.addressProofDocument || null, null),
    ]);

    const documents = {
      idProofDocument,
      addressProofDocument,
    };

    return {
      message: "Owner details fetched successfully",
      data: { profile, summary, documents },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch owner details");
  }
};

const maskId = (str) => {
  if (!str || str.length < 4) return str || "";
  return str[0] + "*".repeat(Math.min(str.length - 2, 8)) + str.slice(-2);
};

const userIdLabel = (id) => `USR-${String(id).slice(-6).toUpperCase()}`;

const mimeFromFileType = (ft) => {
  if (!ft) return null;
  const t = String(ft).toLowerCase();
  if (t === "jpg" || t === "jpeg") return "image/jpeg";
  if (t === "png") return "image/png";
  if (t === "pdf") return "application/pdf";
  if (t === "zip") return "application/zip";
  return t.includes("/") ? t : `application/${t}`;
};

const docFromUrl = async (title, url, fileType) => {
  if (!url) return null;
  let outUrl = url;
  try {
    const signed = await getSignObjectS3(url);
    outUrl = signed?.signedUrl || signed?.url || signed || url;
  } catch {
    /* keep url */
  }
  return {
    title,
    mimeType: fileType, //mimeFromFileType(fileType) || "application/octet-stream",
    url: outUrl,
  };
};

const docFromFileObj = async (title, file) => {
  if (!file?.fileUrl) return null;
  return docFromUrl(title, file.fileUrl, file.fileType);
};

const formatRegaLocation = (loc) => {
  if (!loc) return null;
  if (typeof loc === "string") return loc;
  const parts = [
    loc.streetAddress,
    loc.city?.name || loc.city,
    loc.state?.name || loc.state,
    loc.country?.name || loc.country,
  ].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return null;
};

/**
 * GET ?type=NAFATH|REGA|VARA|TAUFEEQ&id=...
 * NAFATH: id = User._id | REGA: RegaVerification._id | VARA: VaraVerification._id | TAUFEEQ: Asset._id
 */
const getVerificationDetail = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error(MESSAGES.FORBIDDEN);
    }

    const { type, id } = req.query;

    const buildUserBlock = (u) => {
      if (!u) return null;
      const name =
        u.companyName ||
        [u.firstName, u.lastName].filter(Boolean).join(" ") ||
        u.email ||
        "-";
      return {
        name,
        userIdLabel: userIdLabel(u._id),
        nationalIdMasked: u.idNumber ? maskId(u.idNumber) : null,
        email: u.email,
        phoneNumber: u.phoneNumber,
      };
    };

    if (type === "NAFATH") {
      const user = await User.findById(id).select("-password").lean();
      if (!user) throw new Error("User not found");

      const documents = [];
      if (user.idProofDocument) {
        const d = await docFromUrl("ID proof", user.idProofDocument, null);
        if (d) documents.push(d);
      }
      if (user.addressProofDocument) {
        const d = await docFromUrl(
          "Address proof",
          user.addressProofDocument,
          null,
        );
        if (d) documents.push(d);
      }

      return {
        type: "NAFATH",
        verificationType: "Nafath Identity Verification",
        //displayId: `NF-${user.role === ROLES.INVESTOR ? "INV" : "OWN"}-${String(user._id).slice(-6).toUpperCase()}`,
        status: user.nafathStatus || VERIFICATION_STATUS[0],
        submittedAt: user.createdAt,
        user: buildUserBlock(user),
        documents,
        specific: {
          userId: user._id,
          verifiedByNafath: user.verifiedByNafath,
          nafathVerifiedAt: user.nafathVerifiedAt,
          nafathRejectionReason: user.nafathRejectionReason,
          role: user.role,
        },
      };
    }

    if (type === "REGA") {
      const rega = await RegaVerification.findById(id).lean();
      if (!rega) throw new Error("REGA verification not found");

      const user = await User.findById(rega.userId).select("-password").lean();
      const asset = await Asset.findById(rega.assetId)
        .select("basicInfo.assetName basicInfo.completeAddress")
        .populate("basicInfo.completeAddress.country", "name")
        .populate("basicInfo.completeAddress.state", "name")
        .populate("basicInfo.completeAddress.city", "name")
        .lean();

      const documents = [];
      const cert = await docFromFileObj(
        "REGA certificate",
        rega.regaCertificate,
      );
      if (cert) documents.push(cert);

      const loc =
        formatRegaLocation(rega.location) ||
        (asset?.basicInfo?.completeAddress
          ? [
              asset.basicInfo.completeAddress.city?.name,
              asset.basicInfo.completeAddress.state?.name,
              asset.basicInfo.completeAddress.country?.name,
            ]
              .filter(Boolean)
              .join(", ")
          : null);

      return {
        type: "REGA",
        verificationType: "REGA Property Verification",
        //displayId: `RG-${(rega.deedNumber || rega.crNumber || "XX").toString().replace(/\s/g, "").slice(0, 2).toUpperCase()}-${String(rega._id).slice(-3).padStart(3, "0")}`,
        status: rega.status || VERIFICATION_STATUS[0],
        submittedAt: rega.createdAt,
        user: buildUserBlock(user),
        documents,
        specific: {
          regaId: rega._id,
          assetId: rega.assetId,
          assetName: asset?.basicInfo?.assetName || null,
          ownerName: rega.ownerName,
          crNumber: rega.crNumber,
          deedNumber: rega.deedNumber,
          propertyType: rega.propertyType,
          location: loc,
          verifiedAt: rega.verifiedAt,
          rejectionReason: rega.rejectionReason,
        },
      };
    }

    if (type === "VARA") {
      const vara = await VaraVerification.findById(id).lean();
      if (!vara) throw new Error("VARA verification not found");

      const user = await User.findById(vara.userId).select("-password").lean();

      const documents = [];
      for (const [title, key] of [
        ["Passport", "passportDoc"],
        ["Proof of funds", "proofOfFundsDoc"],
        ["Proof of address", "proofOfAddressDoc"],
      ]) {
        const raw = vara[key];
        const d = raw
          ? typeof raw === "string"
            ? await docFromUrl(title, raw, null)
            : await docFromFileObj(title, raw)
          : null;
        if (d) documents.push(d);
      }

      return {
        type: "VARA",
        verificationType: "VARA Compliance Verification",
        // displayId: `VA-COM-${String(vara._id).slice(-3).padStart(3, "0")}`,
        status: vara.status || VERIFICATION_STATUS[0],
        submittedAt: vara.createdAt,
        user: buildUserBlock(user),
        documents,
        specific: {
          varaId: vara._id,
          passportNumberMasked: vara.passportNumber,
          cryptoWalletAddress: vara.cryptoWalletAddress,
          sourceOfFunds: vara.sourceOfFunds,
          tradingExperience: vara.tradingExperience,
          verifiedAt: vara.verifiedAt,
          rejectionReason: vara.rejectionReason,
        },
      };
    }

    if (type === "TAUFEEQ") {
      const asset = await Asset.findById(id)
        .populate("createdBy", "-password")
        .populate("basicInfo.completeAddress.country", "name")
        .populate("basicInfo.completeAddress.state", "name")
        .populate("basicInfo.completeAddress.city", "name")
        .populate("assetCategory", "name")
        .lean();

      if (!asset) throw new Error("Asset not found");

      const owner = asset.createdBy;
      const fd = asset.financialDetails || {};
      const vr = fd.valuationReport;

      const documents = [];
      if (vr?.fileUrl) {
        const d = await docFromFileObj("Valuation report", vr);
        if (d) documents.push(d);
      }

      // const addr = asset.basicInfo?.completeAddress;
      // const location = addr
      //   ? [addr.city?.name, addr.state?.name, addr.country?.name].filter(Boolean).join(", ") ||
      //     addr.streetAddress ||
      //     null
      //   : null;

      return {
        type: "TAUFEEQ",
        verificationType: "Valuation Report Documentation",
        // displayId: `TF-${String(asset._id).slice(-3).padStart(3, "0")}`,
        status: fd.isValuationReportVerified || VERIFICATION_STATUS[0],
        submittedAt: asset.createdAt,
        user: owner ? buildUserBlock(owner) : null,
        documents,
        specific: {
          assetId: asset._id,
          assetName: asset.basicInfo?.assetName,
          category: asset.assetCategory?.name || null,
          propertyType:
            asset.basicInfo?.propertySpecifications?.propertyType || null,
          //location,
          valuationReportVerifiedAt: fd.valuationReportVerifiedAt || null,
          rejectionReason: fd.rejectionReason || null,
        },
      };
    }

    throw new Error("Invalid verification type");
  } catch (err) {
    throw new Error(err.message || "Failed to fetch verification detail");
  }
};

const getUsersForVerification = async (req) => {
  try {
    const {
      role,
      tab,
      search,
      type,
      status: statusFilter,
      page = 1,
      limit = 10,
    } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit);

    // role=investor -> Nafath only | role=owner -> Nafath, REGA, VARA
    let roleFilter = null;
    if (role) {
      const r = String(role).toLowerCase();
      if (r === "investor") roleFilter = ROLES.INVESTOR;
      else if (r === "owner" || r === "assetowner") roleFilter = ROLES.OWNER;
    }

    const items = [];
    const searchRegex = search
      ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
      : null;
    // Investors: Nafath only (users pending Nafath verification)
    if (!roleFilter || roleFilter === ROLES.INVESTOR) {
      const nafathUsers = await User.find({
        role: ROLES.INVESTOR,
        // verifiedByAdmin: true
      })
        .select("-password")
        .sort({ createdAt: -1 })
        .lean();
      nafathUsers.forEach((u, i) => {
        const verificationStatus = u.nafathStatus || VERIFICATION_STATUS[0];
        if (
          statusFilter &&
          statusFilter !== "All Status" &&
          statusFilter.toLowerCase() !== verificationStatus.toLowerCase()
        )
          return;
        if (type && type !== "All Types" && type !== "NAFATH") return;
        const userName =
          u.companyName ||
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          u.email;
        const loc =
          [u.city, u.state, u.country].filter(Boolean).join(", ") ||
          u.address ||
          "-";
        const det = u.idNumber ? `ID: ${maskId(u.idNumber)}` : null;
        items.push({
          id: `NF-INV-${String(i + 1).padStart(3, "0")}`,
          recordId: u._id.toString(),
          type: "NAFATH",
          user: {
            name: userName,
            userId: `USR-${u._id.toString().slice(-6).toUpperCase()}`,
            email: u.email,
          },
          details: det,
          location: loc,
          status: verificationStatus,
          createdAt: u.createdAt,
          _searchStr: [userName, u.idNumber, u.email, loc, det]
            .filter(Boolean)
            .join(" "),
        });
      });
    }

    // Owners: Nafath, REGA and VARA (search applies across all three)
    if (!roleFilter || (roleFilter === ROLES.OWNER && !tab)) {
      const ownerNafathUsers = await User.find({
        role: ROLES.OWNER,
        // verifiedByAdmin: true
      })
        .select("-password")
        .sort({ createdAt: -1 })
        .lean();
      ownerNafathUsers.forEach((u, i) => {
        const verificationStatus = u.nafathStatus || VERIFICATION_STATUS[0];
        if (
          statusFilter &&
          statusFilter !== "All Status" &&
          statusFilter.toLowerCase() !== verificationStatus.toLowerCase()
        )
          return;
        if (type && type !== "All Types" && type !== "NAFATH") return;
        const userName =
          u.companyName ||
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          u.email;
        const loc =
          [u.city, u.state, u.country].filter(Boolean).join(", ") ||
          u.address ||
          "-";
        const det = u.idNumber ? `ID: ${maskId(u.idNumber)}` : null;
        items.push({
          id: `NF-OWN-${String(i + 1).padStart(3, "0")}`,
          recordId: u._id.toString(),
          type: "NAFATH",
          user: {
            name: userName,
            userId: `USR-${u._id.toString().slice(-6).toUpperCase()}`,
            email: u.email,
          },
          details: det,
          location: loc,
          status: verificationStatus,
          createdAt: u.createdAt,
          _searchStr: [userName, u.idNumber, u.email, loc, det]
            .filter(Boolean)
            .join(" "),
        });
      });

      const ownerUsers = await User.find({ role: ROLES.OWNER })
        .select(
          "_id firstName lastName companyName email city state country address idNumber",
        )
        .lean();
      const ownerIds = ownerUsers.map((u) => u._id.toString());
      const userMap = Object.fromEntries(
        ownerUsers.map((u) => [u._id.toString(), u]),
      );

      const regaFilter = ownerIds.length
        ? { userId: { $in: ownerIds } }
        : { userId: { $in: [] } };
      const varaFilter = ownerIds.length
        ? { userId: { $in: ownerIds } }
        : { userId: { $in: [] } };

      const [regaList, varaList] = await Promise.all([
        RegaVerification.find(regaFilter).sort({ createdAt: -1 }).lean(),
        VaraVerification.find(varaFilter).sort({ createdAt: -1 }).lean(),
      ]);

      regaList.forEach((r, i) => {
        const u = userMap[r.userId];
        if (!u) return;
        const verificationStatus = r.status || VERIFICATION_STATUS[0];
        if (
          statusFilter &&
          statusFilter !== "All Status" &&
          statusFilter.toLowerCase() !== verificationStatus.toLowerCase()
        )
          return;
        if (type && type !== "All Types" && type !== "REGA") return;
        const userName =
          u.companyName ||
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          "-";
        const det = `Deed: ${r.deedNumber} ${r.location || ""}`.trim();
        const loc =
          r.address || [u.city, u.country].filter(Boolean).join(", ") || "-";
        items.push({
          id: `RG-${(r.deedNumber || r.crNumber || "XX").slice(0, 2).toUpperCase()}-${String(i + 1).padStart(3, "0")}`,
          recordId: r._id.toString(),
          type: "REGA",
          user: {
            name: userName,
            userId: `USR-${r.userId.slice(-6).toUpperCase()}`,
            email: u?.email,
          },
          details: det,
          location: loc,
          status: verificationStatus,
          createdAt: r.createdAt,
          _searchStr: [
            userName,
            u?.email,
            r.deedNumber,
            r.crNumber,
            r.location,
            r.propertyType,
            loc,
            det,
          ]
            .filter(Boolean)
            .join(" "),
        });
      });

      varaList.forEach((v, i) => {
        const u = userMap[v.userId];
        if (!u) return;
        const verificationStatus = v.status || VERIFICATION_STATUS[0];
        if (
          statusFilter &&
          statusFilter !== "All Status" &&
          statusFilter.toLowerCase() !== verificationStatus.toLowerCase()
        )
          return;
        if (type && type !== "All Types" && type !== "VARA") return;
        const userName =
          u.companyName ||
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          "-";
        const det = v.passportNumber ? `ID: ${maskId(v.passportNumber)}` : null;
        const loc =
          [u.city, u.state, u.country].filter(Boolean).join(", ") ||
          u.address ||
          "-";
        items.push({
          id: `VA-COM-${String(i + 1).padStart(3, "0")}`,
          recordId: v._id.toString(),
          type: "VARA",
          user: {
            name: userName,
            userId: `USR-${v.userId.slice(-6).toUpperCase()}`,
            email: u?.email,
          },
          details: det,
          location: loc,
          status: verificationStatus,
          createdAt: v.createdAt,
          _searchStr: [
            userName,
            u?.email,
            v.passportNumber,
            u.city,
            u.address,
            loc,
            det,
          ]
            .filter(Boolean)
            .join(" "),
        });
      });
    }

    if (!roleFilter || (roleFilter === ROLES.OWNER && tab === "Taufeeq")) {
      const ownerTaufeeqUsers = await User.find({
        role: ROLES.OWNER,
        // verifiedByAdmin: true
      })
        .select("-password")
        .sort({ createdAt: -1 })
        .lean();

      //  const assets = await Asset.find({ createdBy: { $in: ownerTaufeeqUsers.map((u) => u._id) } }).sort({ createdAt: -1 }).lean();
      const assets = await Asset.find({
        createdBy: { $in: ownerTaufeeqUsers.map((u) => u._id) },
      })
        .populate(
          "createdBy",
          "companyName firstName lastName email city state country address idNumber",
        )
        .sort({ createdAt: -1 })
        .lean();
      assets.forEach((u, i) => {
        const verificationStatus =
          u.financialDetails.isValuationReportVerified ||
          VERIFICATION_STATUS[0];
        if (
          statusFilter &&
          statusFilter !== "All Status" &&
          statusFilter.toLowerCase() !== verificationStatus.toLowerCase()
        )
          return;
        // if (type && type !== "All Types" && type !== "NAFATH") return;
        const userName =
          u.createdBy?.companyName ||
          [u.createdBy?.firstName, u.createdBy?.lastName]
            .filter(Boolean)
            .join(" ") ||
          u.createdBy?.email;
        const loc =
          [u.createdBy?.city, u.createdBy?.state, u.createdBy?.country]
            .filter(Boolean)
            .join(", ") ||
          u.createdBy?.address ||
          "-";
        const det = u.createdBy?.idNumber
          ? `ID: ${maskId(u.createdBy?.idNumber)}`
          : null;
        items.push({
          id: `TF-${String(i + 1).padStart(3, "0")}`,
          recordId: u._id.toString(),
          type: "TAUFEEQ",
          user: {
            name: userName,
            userId: `USR-${u.createdBy?._id.toString().slice(-6).toUpperCase()}`,
            email: u.createdBy?.email,
          },
          details: det,
          location: loc,
          status: verificationStatus,
          createdAt: u.createdAt,
          _searchStr: [
            userName,
            u.createdBy?.idNumber,
            u.createdBy?.email,
            loc,
            det,
          ]
            .filter(Boolean)
            .join(" "),
        });
      });
    }

    // Apply search across all items (name, ID, deed, location)
    let filteredItems = items;
    if (searchRegex) {
      filteredItems = items.filter(
        (it) => it._searchStr && searchRegex.test(it._searchStr),
      );
    }

    // Remove _searchStr from output
    filteredItems.forEach((it) => delete it._searchStr);

    // Sort all by createdAt desc
    filteredItems.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const total = filteredItems.length;
    const paginatedData = filteredItems.slice(skip, skip + limitNum);

    return {
      data: paginatedData,
      total,
      page: parseInt(page),
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch users for verification");
  }
};

const getRegaAssetsForVerfication = async (req) => {
  try {
    const { page = 1, limit = 10 } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const filter = {}; // add search, kyc, status here

    const [data, total] = await Promise.all([
      RegaVerification.find(filter)
        .skip(skip)
        .limit(Number(limit))
        .sort({ createdAt: -1 }),

      RegaVerification.countDocuments(filter),
    ]);

    return {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      totalPages: Math.ceil(total / limit),
      data,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

// const RegaAssetVerification = async (req) => {
//   try {
//     const role = req.user.role;

//     if (role !== ROLES.ADMIN) {
//       throw new Error("Only admin can update REGA verification");
//     }

//     const { regaId, status, userId } = req.body;
//     // NOTE: rega relates to which user? must come in body

//     const isVerified = status === true || status === "true";

//     // Build update data
//     const updateData = {
//       status: isVerified,
//       verifiedAt: isVerified ? new Date() : undefined,
//     };

//     // Update REGA record
//     const regaVerification = await RegaVerification.findByIdAndUpdate(
//       regaId,
//       { $set: updateData },
//       { new: true, runValidators: true }
//     );

//     if (!regaVerification) {
//       throw new Error("REGA verification record not found");
//     }

//     // Update user's REGA status **ONLY if verified**
//     if (isVerified && userId) {
//       const user = await User.findByIdAndUpdate(
//         userId,
//         { $set: { verifiedByREGA: true } },
//         { new: true, runValidators: true }
//       );

//       await client.set(
//         `${TOKEN_TYPES.RWA_USER_DETAILS}${user._id}`,
//         JSON.stringify(user)
//       );
//     }

//     return {
//       message:
//         MESSAGES.REGA_VERIFICATION_UPDATED ||
//         "REGA verification updated successfully",
//     };
//   } catch (err) {
//     throw new Error(err.message || "Failed to update REGA verification");
//   }
// };

const getVaraDocumentsForVerification = async (req) => {
  try {
    const { page = 1, limit = 10 } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const filter = {}; // add search, kyc, status here

    const [data, total] = await Promise.all([
      VaraVerification.find(filter)
        .skip(skip)
        .limit(Number(limit))
        .sort({ createdAt: -1 }),

      VaraVerification.countDocuments(filter),
    ]);

    return {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      totalPages: Math.ceil(total / limit),
      data,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

const VaraDocumentVerification = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update VARA verification");
    }

    const { varaId, status, rejectionReason, filesNeedToBeUpdated } = req.body;
    if (!varaId) throw new Error("VARA ID is required");

    // Fetch record first to check current status
    const varaVerification = await VaraVerification.findById(varaId);
    if (!varaVerification) {
      throw new Error("VARA verification record not found");
    }

    // If already verified & trying to verify again → block
    if (varaVerification.status === VERIFICATION_STATUS[1]) {
      throw new Error("This VARA verification is already approved");
    }

    let user;
    const userDetails = await client.get(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${varaVerification.userId}`,
    );

    if (!userDetails) {
      user = await User.findById(varaVerification.userId);

      if (!user) {
        throw new Error("User record not found");
      }
    } else {
      user = JSON.parse(userDetails);
    }

    // Build update data dynamically
    const updateData = {};

    updateData.status = status;
    updateData.verifiedAt =
      status === VERIFICATION_STATUS[1] ? new Date() : null;
    updateData.rejectionReason =
      status === VERIFICATION_STATUS[1]
        ? null
        : rejectionReason?.trim() || null;
    updateData.filesNeedToBeUpdated = filesNeedToBeUpdated || [];
    // Update only required fields
    await VaraVerification.updateOne({ _id: varaId }, { $set: updateData });

    // Update user VARA status if verification successful
    if (status === VERIFICATION_STATUS[1]) {
      const userUpdated = await User.findByIdAndUpdate(
        varaVerification.userId,
        { $set: { verifiedByVARA: VERIFICATION_STATUS[1] } },
        { new: true, projection: { password: 0 } }, // return updated doc without password
      );

      await client.set(
        `${TOKEN_TYPES.RWA_USER_DETAILS}${userUpdated._id}`,
        JSON.stringify(userUpdated),
      );
    }
    try {
      let subject = "VARA Verification";
      let text = "Your VARA verification is updated by admin.";
      if (status === VERIFICATION_STATUS[1]) {
        subject = "VARA Verification Approved";
        text = "Your VARA verification has been Approved by admin";
      } else {
        subject = "VARA Verification Rejected";
        text =
          rejectionReason?.trim()?.length > 0
            ? `Your VARA verification has been rejected by admin. Reason: ${rejectionReason.trim()}`
            : "Your VARA verification has been Rejected by admin.";
      }
      await Promise.all([
        sendEmail({
          to: user.email,
          subject: subject,
          text: text,
        }).catch((err) => {
          console.log("Error sending email to user while verifying VARA", err);
        }),
        sendNotificationToUser(user._id, "Verification", text, subject).catch(
          (err) => {
            console.log(
              "Error sending notification to Owner while updating asset",
              err,
            );
          },
        ),
      ]);
    } catch (err) {
      console.log("Error sending email:", err);
    }
    return {
      success: true,
      message: "VARA verification updated successfully",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to update VARA verification");
  }
};

const userVerification = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update user verification");
    }

    const { userId } = req.body;
    if (!userId) throw new Error("User ID is required");

    // Fetch record first to check current status
    const userVerification = await User.findById(userId);
    if (!userVerification) {
      throw new Error("User record not found");
    }

    // If already verified & trying to verify again → block
    if (userVerification.verifiedByAdmin) {
      throw new Error("This user is already verified by admin");
    }

    const accountVerification = await User.findOneAndUpdate(
      { _id: userId },
      { $set: { verifiedByAdmin: true, status: STATUS.ACTIVE } },
      { new: true }, // return updated document
    );

    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${accountVerification._id}`,
      JSON.stringify(accountVerification),
    );

    // Send email (using your utility)
    try {
      const loginLink = `${process.env.BASE_URL}/api/auth/login`;
      await sendEmail({
        to: accountVerification.email,
        subject: "Account Verification",
        text: `Your Account is verified by admin. Click here to login : ${loginLink}`,
      });
    } catch (err) {
      console.log("Error sending email:", err);
    }

    return {
      success: true,
      message: "The user has been successfully verified.",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to verify the user.");
  }
};

const updateUserStatus = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update user verification");
    }

    const { userId, status } = req.body;
    if (!userId) throw new Error("User ID is required");

    // Fetch record first to check current status
    const userVerification = await User.findById(userId);
    if (!userVerification) {
      throw new Error("User record not found");
    }

    // If already verified & trying to verify again → block
    // if (!userVerification.verifiedByAdmin) {
    //   throw new Error("This user is not verified by admin.");
    // }

    const accountVerification = await User.findOneAndUpdate(
      { _id: userId },
      { $set: { status: status } },
      { new: true }, // return updated document
    );

    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${accountVerification._id}`,
      JSON.stringify(accountVerification),
    );

    // Send email (using your utility)
    try {
      let subject = "Account Activate";
      let text = "Your Account is activated by admin.";
      if (status === STATUS.INACTIVE) {
        subject = "Account Inactive";
        text = "Your Account is inactive by admin.";
      }
      await sendEmail({
        to: accountVerification.email,
        subject: subject,
        text: text,
      });
    } catch (err) {
      console.log("Error sending email:", err);
    }

    return {
      success: true,
      message: "User status updated successfully",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to update user verification");
  }
};

const nafathUserVerification = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update user verification");
    }

    const { userId, nafathStatus, rejectionReason, filesNeedToBeUpdated } =
      req.body;
    if (!userId) throw new Error("User ID is required");

    // Fetch record first to check current status
    const userVerification = await User.findById(userId);
    if (!userVerification) {
      throw new Error("User record not found");
    }

    let user;
    const userDetails = await client.get(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${userId}`,
    );

    if (!userDetails) {
      user = await User.findById(userId);

      if (!user) {
        throw new Error("User record not found");
      }
    } else {
      user = JSON.parse(userDetails);
    }

    // If already verified & trying to verify again → block
    if (user.verifiedByNafath) {
      throw new Error("This user is already verified by Nafath.");
    }

    const isRejected = nafathStatus === "Rejected";
    const updateFields = isRejected
      ? {
          verifiedByNafath: false,
          nafathVerifiedAt: null,
          nafathStatus: VERIFICATION_STATUS[3],
          nafathRejectionReason: rejectionReason?.trim() || null,
          nafathFilesNeedToBeUpdated: filesNeedToBeUpdated || [],
        }
      : {
          verifiedByNafath: true,
          nafathVerifiedAt: new Date(),
          nafathStatus: VERIFICATION_STATUS[1],
          nafathRejectionReason: null,
        };

    const nafathVerification = await User.findOneAndUpdate(
      { _id: userId },
      { $set: updateFields },
      { new: true }, // return updated document
    );

    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${nafathVerification._id}`,
      JSON.stringify(nafathVerification),
    );

    // Send email (using your utility)
    try {
      let subject = "Nafath Verification";
      let text = "Your Nafath verification is updated by admin.";
      if (isRejected) {
        subject = "Nafath Verification Rejected";
        text =
          rejectionReason?.trim()?.length > 0
            ? `Your Nafath verification has been rejected by admin. Reason: ${rejectionReason.trim()}`
            : "Your Nafath verification has been Rejected by admin.";
      } else {
        subject = "Nafath Verification Approved";
        text = "Your Nafath verification has been Approved by admin";
      }
      await Promise.all([
        sendEmail({
          to: nafathVerification.email,
          subject: subject,
          text: text,
        }).catch((err) => {
          console.log(
            "Error sending email to user while verifying Nafath",
            err,
          );
        }),
        sendNotificationToUser(
          nafathVerification._id,
          "Verification",
          text,
          subject,
        ).catch((err) => {
          console.log(
            "Error sending email to user while verifying Nafath",
            err,
          );
        }),
      ]);
    } catch (err) {
      console.log("Error sending email:", err);
    }

    return {
      success: true,
      message: "Nafath verification updated successfully",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to update nafath verification");
  }
};
const verifyRejectRegaAssetService = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update REGA verification");
    }

    const { regaId, status, rejectionReason, filesNeedToBeUpdated } = req.body;
    if (!regaId) throw new Error("REGA ID is required");

    const isVerified = status === true || status === "true";

    // Fetch record first to check current status
    const regaVerification = await RegaVerification.findById(regaId);
    if (!regaVerification) {
      throw new Error("REGA verification record not found");
    }

    // If already verified & trying to verify again → block
    if (regaVerification.status === VERIFICATION_STATUS[1] && isVerified) {
      throw new Error("This REGA verification is already approved");
    }

    let user;
    const userDetails = await client.get(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${regaVerification.userId}`,
    );

    if (!userDetails) {
      user = await User.findById(regaVerification.userId);

      if (!user) {
        throw new Error("User record not found");
      }
    } else {
      user = JSON.parse(userDetails);
    }

    // Build update data dynamically
    const updateData = {};
    // updateData.status = isVerified;

    updateData.status = isVerified
      ? VERIFICATION_STATUS[1]
      : VERIFICATION_STATUS[3];
    updateData.verifiedAt = isVerified ? new Date() : null;
    updateData.rejectionReason = isVerified
      ? null
      : rejectionReason?.trim() || null;
    updateData.filesNeedToBeUpdated = filesNeedToBeUpdated || [];
    // Update only required fields
    await RegaVerification.updateOne({ _id: regaId }, { $set: updateData });

    try {
      let subject = "REGA Verification";
      let text = "Your REGA verification is updated by admin.";
      if (isVerified) {
        subject = "REGA Verification Approved";
        text = "Your REGA verification has been Approved by admin";
      } else {
        subject = "REGA Verification Rejected";
        text =
          rejectionReason?.trim()?.length > 0
            ? `Your REGA verification has been rejected by admin. Reason: ${rejectionReason.trim()}`
            : "Your REGA verification has been Rejected by admin.";
      }
      await Promise.all([
        sendEmail({
          to: user.email,
          subject: subject,
          text: text,
        }).catch((err) => {
          console.log("Error sending email to user while verifying REGA", err);
        }),
        sendNotificationToUser(user._id, "Verification", text, subject).catch(
          (err) => {
            console.log(
              "Error sending email to user while verifying REGA",
              err,
            );
          },
        ),
      ]);
    } catch (err) {
      console.log("Error sending email:", err);
    }

    return {
      success: true,
      message: "REGA verification updated successfully",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to update REGA verification");
  }
};

// -------------------------------------------------------
// GET ALL ASSETS (Admin Asset Management)
// -------------------------------------------------------
const getAdminAssets = async (req) => {
  try {
    const { search, category, status, page = 1, limit = 10 } = req.query;
    const filter = {};

    if (status && status !== "All" && status !== "All Status") {
      filter.status = status === "Live" ? ASSET_VERIFICATION_STATUS[2] : status;
    }

    if (category && category !== "All" && category !== "All Categories") {
      const AssetCategory = require("../models/Category");
      const cat = await AssetCategory.findOne({
        name: new RegExp(`^${category}$`, "i"),
      });
      if (cat) filter.assetCategory = cat._id;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(
        search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );
      const matchingOwnerIds = await User.find({
        role: ROLES.OWNER,
        $or: [
          { firstName: searchRegex },
          { lastName: searchRegex },
          { companyName: searchRegex },
          { email: searchRegex },
        ],
      })
        .select("_id")
        .lean();
      const ownerIds = matchingOwnerIds.map((o) => o._id);
      filter.$or = [
        { "basicInfo.assetName": searchRegex },
        { createdBy: { $in: ownerIds } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit) || 10;

    const [assets, total] = await Promise.all([
      Asset.find(filter)
        .populate("assetCategory", "name")
        .populate(
          "createdBy",
          "firstName lastName companyName email walletAddress",
        )
        .populate("basicInfo.completeAddress.country", "name")
        .populate("basicInfo.completeAddress.state", "name")
        .populate("basicInfo.completeAddress.city", "name")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),

      Asset.countDocuments(filter),
    ]);

    const assetIds = assets.map((a) => a._id);
    const [investorCounts, investmentRows] = await Promise.all([
      assetIds.length
        ? Investment.aggregate([
            {
              $match: {
                assetId: { $in: assetIds },
              },
            },
            { $group: { _id: "$assetId", count: { $addToSet: "$userId" } } },
            { $project: { _id: 1, investorCount: { $size: "$count" } } },
          ])
        : Promise.resolve([]),
      assetIds.length
        ? Investment.find({ assetId: { $in: assetIds } })
            .populate(
              "userId",
              "firstName lastName companyName email walletAddress",
            )
            .lean()
        : Promise.resolve([]),
    ]);
    const investorCountMap = Object.fromEntries(
      investorCounts.map((i) => [i._id.toString(), i.investorCount]),
    );

    const investorsByAssetId = {};
    for (const inv of investmentRows) {
      const aid = inv.assetId ? String(inv.assetId) : "";
      const u = inv.userId;
      if (!aid || !u || !u._id) continue;
      const uid = String(u._id);
      if (!investorsByAssetId[aid]) investorsByAssetId[aid] = new Map();
      const byUser = investorsByAssetId[aid];
      if (byUser.has(uid)) continue;
      const name =
        u.companyName ||
        [u.firstName, u.lastName].filter(Boolean).join(" ") ||
        u.email ||
        "-";
      byUser.set(uid, {
        userId: u._id,
        name,
        email: u.email ?? null,
      });
    }
    const investorsListByAssetId = Object.fromEntries(
      Object.entries(investorsByAssetId).map(([k, m]) => [k, [...m.values()]]),
    );

    // const data = assets.map((a) => {
    //   const country = a.basicInfo?.completeAddress?.country;
    //   const city = a.basicInfo?.completeAddress?.city;
    //   const location = [city?.name, country?.name].filter(Boolean).join(", ") || "-";
    //   const owner = a.createdBy;
    //   const ownerName = owner
    //     ? owner.companyName || [owner.firstName, owner.lastName].filter(Boolean).join(" ") || owner.email
    //     : "-";
    //   const spvDocument = a.spvDetails?.spvDocuments?.find(doc => doc.type === "spvDocument");
    //   const titleDeed = a.documentation?.titleDeed;
    //   const legalDocuments = a.documentation?.legalDocuments;

    //   const files = [
    //     ...(spvDocument || []).map(doc => ({
    //       type: "spvDocument",
    //       ...doc
    //     })),

    //     ...(titleDeed ? [{
    //       type: "titleDeed",
    //       ...titleDeed
    //     }] : []),

    //     ...(legalDocuments || []).map(doc => ({
    //       type: "legalDocument",
    //       ...doc
    //     }))
    //   ];

    //   return {
    //     _id: a._id,
    //     assetName: a.basicInfo?.assetName,
    //     location,
    //     owner: owner ? { _id: owner._id, name: ownerName, email: owner.email } : null,
    //     category: a.assetCategory?.name || "-",
    //     value: a.financialDetails?.totalAssetValue,
    //     investorCount: investorCountMap[a._id.toString()] || 0,
    //     status: a.status,
    //     submitted: a.createdAt,
    //     documents: files,
    //   };
    // });
    const data = await Promise.all(
      assets.map(async (a) => {
        const country = a.basicInfo?.completeAddress?.country;
        const city = a.basicInfo?.completeAddress?.city;
        const location =
          [city?.name, country?.name].filter(Boolean).join(", ") || "-";

        const owner = a.createdBy;
        const ownerName = owner
          ? owner.companyName ||
            [owner.firstName, owner.lastName].filter(Boolean).join(" ") ||
            owner.email
          : "-";
        const ownerWalletAddress = owner?.walletAddress;

        const spvDocument = a.spvDetails?.spvDocuments[0];

        const titleDeed = a.documentation?.titleDeed;
        const legalDocuments = a.documentation?.legalDocuments;

        // 🔥 Build files safely
        const files = [];

        // SPV Document
        if (spvDocument?.fileUrl) {
          const signed = await getSignObjectS3(spvDocument.fileUrl);
          if (signed?.signedUrl) {
            files.push({
              type: "spvDocument",
              ...spvDocument,
              fileUrl: signed.signedUrl,
            });
          }
        }

        // Title Deed
        if (titleDeed?.fileUrl) {
          const signed = await getSignObjectS3(titleDeed.fileUrl);
          if (signed?.signedUrl) {
            files.push({
              type: "titleDeed",
              ...titleDeed,
              fileUrl: signed.signedUrl,
            });
          }
        }

        // Legal Documents
        if (Array.isArray(legalDocuments) && legalDocuments.length) {
          const signedLegalDocs = await Promise.all(
            legalDocuments.map(async (doc) => {
              if (!doc?.fileUrl) return null;

              const signed = await getSignObjectS3(doc.fileUrl);
              if (!signed?.signedUrl) return null;

              return {
                type: "legalDocument",
                ...doc,
                fileUrl: signed.signedUrl,
              };
            }),
          );

          files.push(...signedLegalDocs.filter(Boolean));
        }

        return {
          _id: a._id,
          assetName: a.basicInfo?.assetName,
          location,
          owner: owner
            ? {
                _id: owner._id,
                name: ownerName,
                email: owner.email,
                walletAddress: ownerWalletAddress?.trim() || null,
              }
            : null,
          category: a.assetCategory?.name || "-",
          value: a.financialDetails?.totalAssetValue,
          investorCount: investorCountMap[a._id.toString()] || 0,
          investors: investorsListByAssetId[a._id.toString()] || [],
          status: a.status,
          submitted: a.createdAt,
          documents: files,
        };
      }),
    );
    return {
      pagination: {
        page: parseInt(page) || 1,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      data,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

// -------------------------------------------------------
// GET  ASSET DETAIL (Admin Asset Management)
// -------------------------------------------------------
const getAdminAssetDetail = async (req) => {
  try {
    const { assetId } = req.params;

    const asset = await Asset.findById(assetId)
      .populate("createdBy", "firstName lastName companyName email")
      .populate("assetCategory", "name")
      .lean();
    if (!asset) {
      throw new Error("Asset not found");
    }
    // MAIN IMAGE
    if (asset?.assetImages?.mainImage?.fileUrl) {
      const signed = await getSignObjectS3(asset.assetImages.mainImage.fileUrl);

      asset.assetImages.mainImage.signedUrl =
        signed?.signedUrl || signed?.url || signed;
    }

    let regaVerificationStatus = null;
    let regaVerificationId = null;
    if (asset?.assetCategory?.name === ASSET_CATEGORIES.REAL_ESTATE) {
      const regaVerification = await RegaVerification.findOne(
        { assetId: assetId },
        { _id: 1, status: 1 },
      ).lean();
      regaVerificationStatus = regaVerification?.status;
      regaVerificationId = regaVerification?._id.toString();
    }

    const valuationReportVerificationStatus =
      asset?.financialDetails?.isValuationReportVerified;
    const valuationReportVerificationId = asset?._id.toString();

    // GALLERY IMAGES
    if (asset?.assetImages?.galleryImages?.length) {
      asset.assetImages.galleryImages = await Promise.all(
        asset.assetImages.galleryImages.map(async (img) => {
          const signed = await getSignObjectS3(img.fileUrl);

          return {
            ...img,
            signedUrl: signed?.signedUrl || signed?.url || signed,
          };
        }),
      );
    }

    let files = [
      ...(asset?.spvDetails?.spvDocuments || []).map((doc) => ({
        type: "spvDocument",
        ...doc,
      })),

      ...(asset?.documentation?.titleDeed
        ? [
            {
              type: "titleDeed",
              ...asset.documentation.titleDeed,
            },
          ]
        : []),

      // asset?.financialDetails?.valuationReport && {
      //   type: "valuationReport",
      //   ...asset.financialDetails.valuationReport
      // },

      // asset?.documentation?.regaCertificate && {
      //   type: "regaCertificate",
      //   ...asset.documentation.regaCertificate
      // },

      ...(asset?.documentation?.legalDocuments || []).map((doc) => ({
        type: "legalDocument",
        ...doc,
      })),
    ].filter(Boolean);

    // ✅ Call S3 signer for each file
    files = await Promise.all(
      files.map(async (file) => {
        if (!file.fileUrl) return file;

        const signed = await getSignObjectS3(file.fileUrl);

        return {
          ...file,
          signedUrl: signed?.signedUrl || signed?.url || signed, // depends on your function response
          key: signed?.key || file.fileUrl,
        };
      }),
    );

    const country = asset.basicInfo?.completeAddress?.country;
    const city = asset.basicInfo?.completeAddress?.city;
    const location =
      [city?.name, country?.name].filter(Boolean).join(", ") || "-";

    const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
    const tokenPrice = asset.tokenEconomics?.tokenPriceUSD ?? 0;
    const minimumInvestment = asset.financialDetails?.minimumInvestment ?? 0;

    const oidAsset = new mongoose.Types.ObjectId(assetId);
    const [invStats] = await Investment.aggregate([
      { $match: { assetId: oidAsset } },
      {
        $group: {
          _id: null,
          tokensSold: { $sum: "$tokensPurchased" },
          investorIds: { $addToSet: "$userId" },
        },
      },
      {
        $project: {
          _id: 0,
          tokensSold: 1,
          investorCount: { $size: "$investorIds" },
        },
      },
    ]);

    let tokensSold = invStats?.tokensSold ?? 0;
    if (totalSupply > 0 && tokensSold > totalSupply) {
      tokensSold = totalSupply;
    }
    const tokensAvailable = Math.max(0, totalSupply - tokensSold);
    const fundingProgressPercent =
      totalSupply > 0 ? Math.round((tokensSold / totalSupply) * 1000) / 10 : 0;
    const tokensSoldRounded = Math.round(tokensSold * 10000) / 10000;
    const totalRaised = Math.round(tokensSoldRounded * tokenPrice * 100) / 100;

    const fundingProgress = {
      investorCount: invStats?.investorCount ?? 0,
      totalSupply,
      tokensSold: tokensSoldRounded,
      tokensAvailable: Math.round(tokensAvailable * 10000) / 10000,
      fundingProgressPercent,
      tokenPrice,
      minimumInvestment,
      totalRaised,
    };

    return {
      ...asset,
      files,
      fundingProgress,
      location,
      regaVerificationId,
      regaVerificationStatus,
      valuationReportVerificationStatus,
      valuationReportVerificationId,
    };
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

// -------------------------------------------------------
// APPROVE ASSET
// -------------------------------------------------------
const approveAsset = async (req) => {
  try {
    const adminEmail = req.user.email;

    const { assetId } = req.body;
    if (!assetId) throw new Error("Asset ID is required");

    const asset = await Asset.findById(assetId)
      .populate("assetCategory", "name")
      .populate("createdBy", "email");
    if (!asset) throw new Error("Asset not found");
    if (asset.status === ASSET_VERIFICATION_STATUS[1]) {
      throw new Error("Asset is already approved");
    }
    if (asset.status === ASSET_VERIFICATION_STATUS[2]) {
      throw new Error("Asset is already Active");
    }
    if (asset.status === ASSET_VERIFICATION_STATUS[4]) {
      throw new Error("Asset is already Funded");
    }
    if (asset.assetCategory.name === ASSET_CATEGORIES.REAL_ESTATE) {
      const regaVerification = await RegaVerification.findOne(
        { assetId: assetId },
        { status: 1, verifiedAt: 1, rejectionReason: 1 },
      ).lean();
      if (regaVerification.status !== VERIFICATION_STATUS[1]) {
        throw new Error("REGA verification is not approved");
      }
    }
    if (
      asset.financialDetails.isValuationReportVerified !==
      VERIFICATION_STATUS[1]
    ) {
      throw new Error("Valuation report is not approved");
    }

    if (asset.status === ASSET_VERIFICATION_STATUS[1]) {
      throw new Error("Asset is already approved");
    }

    asset.status = ASSET_VERIFICATION_STATUS[1];
    asset.rejectionReason = null;
    await asset.save();

    // Deploy on-chain token if real blockchain API is enabled
    if (process.env.BLOCKCHAIN_USE_REAL_API === "true") {
      try {
        await Asset.findByIdAndUpdate(assetId, {
          "deployment.deploymentStatus": "pending",
        });

        const result = await blockchainService.deployAssetToken(asset);

        await Asset.findByIdAndUpdate(assetId, {
          "deployment.smartContract": result.tokenAddress,
          "deployment.complianceAddress": result.complianceAddress,
          "deployment.deployTxHash": result.registerTxHash,
          "deployment.deploymentStatus": "deployed",
          "deployment.deploymentError": null,
          "deployment.mintingStatus": "not_minted",
        });
      } catch (deployErr) {
        console.error("On-chain deployment failed:", deployErr.message);
        await Asset.findByIdAndUpdate(assetId, {
          status: ASSET_VERIFICATION_STATUS[0],
          "deployment.deploymentStatus": "failed",
          "deployment.deploymentError": deployErr.message,
        });
        throw new Error(`Blockchain deployment failed: ${deployErr.message}`);
        // Asset is still approved in DB; on-chain deployment can be retried
      }
    }
    await portfolioService.ensureTreasuryInitialized(assetId);
    await Promise.all([
      sendEmail({
        to: asset.createdBy.email,
        subject: "Asset Approved",
        text: `Your asset ${asset.basicInfo?.assetName} has been approved by admin.`,
      }).catch((err) => {
        console.log("Error sending email to owner while approving asset", err);
      }),
      sendEmail({
        to: adminEmail,
        subject: "Asset Approved",
        text: `Asset ${asset.basicInfo?.assetName} has been approved.`,
      }).catch((err) => {
        console.log("Error sending email to admin while approving asset", err);
      }),
      sendNotificationToUser(
        asset.createdBy._id,
        "Property",
        `Your asset ${asset.basicInfo?.assetName} has been approved by admin`,
        "Asset Approved",
      ).catch((err) => {
        console.log("Error sending email to owner while approving asset", err);
      }),
    ]);

    return {
      message: "The asset has been successfully verified and approved.",
    };
  } catch (err) {
    throw new Error(err.message || "Failed to verify and approve the asset");
  }
};

// -------------------------------------------------------
// REJECT ASSET
// -------------------------------------------------------
const rejectAsset = async (req) => {
  try {
    const { assetId } = req.body;
    const { rejectionReason, filesNeedToBeUpdated } = req.body || {};

    if (!assetId) throw new Error("Asset ID is required");

    const asset = await Asset.findById(assetId).populate("createdBy", "email");
    if (!asset) throw new Error("Asset not found");

    if (asset.status === ASSET_VERIFICATION_STATUS[3]) {
      throw new Error("Asset is already rejected");
    }
    if (asset.status === ASSET_VERIFICATION_STATUS[1]) {
      throw new Error("Asset is already approved");
    }
    if (asset.status === ASSET_VERIFICATION_STATUS[2]) {
      throw new Error("Asset is already Active");
    }
    if (asset.status === ASSET_VERIFICATION_STATUS[4]) {
      throw new Error("Asset is already Funded");
    }

    asset.status = ASSET_VERIFICATION_STATUS[3];
    asset.rejectionReason = rejectionReason?.trim() || null;
    asset.filesNeedToBeUpdated = filesNeedToBeUpdated || [];
    await asset.save();

    await Promise.all([
      sendEmail({
        to: asset.createdBy.email,
        subject: "Asset Rejected",
        text: `Your asset ${asset.basicInfo?.assetName} has been rejected by admin. Reason: ${rejectionReason?.trim() || null}`,
      }).catch((err) => {
        console.log("Error sending email to owner while rejecting asset", err);
      }),
      sendNotificationToUser(
        asset.createdBy._id,
        "Property",
        `Your asset ${asset.basicInfo?.assetName} has been rejected by admin. Reason: ${rejectionReason?.trim() || null}`,
        "Asset Rejected",
      ).catch((err) => {
        console.log("Error sending email to owner while rejecting asset", err);
      }),
    ]);

    return { message: "Asset rejected successfully" };
  } catch (err) {
    throw new Error(err.message || "Failed to reject asset");
  }
};

// -------------------------------------------------------
// ADMIN HOME DASHBOARD (KPIs, activity, pending KYC & assets)
// -------------------------------------------------------
const getAdminDashboard = async (req) => {
  if (req.user.role !== ROLES.ADMIN) {
    throw new Error(MESSAGES.FORBIDDEN);
  }

  // const limitActivity = Math.min(parseInt(req.query.activityLimit, 10) || 10, 50);
  const limitKyc = Math.min(parseInt(req.query.kycLimit, 5) || 5, 50);
  const limitAssets = Math.min(parseInt(req.query.assetsLimit, 5) || 5, 50);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
    999,
  );

  const kycPendingFilter = {
    role: { $ne: ROLES.ADMIN },
    kycStatus: { $in: [KYC.PENDING, KYC.UNDER_REVIEW] },
  };

  const pendingAssetStatusFilter = {
    status: { $in: [ASSET_VERIFICATION_STATUS[0]] },
  };

  const [
    totalUsers,
    // userCountThisMonth,
    activeAssetsCount,
    totalAssetsCount,
    // assetCountThisMonth,
    volumeAllAgg,
    // volumeThisMonthAgg,
    platform,
    kycPendingCount,
    pendingAssetsCount,
    // activityTotalCount,
    // recentLogs,
    kycPendingUsers,
    pendingAssetsRaw,
  ] = await Promise.all([
    User.countDocuments({ role: { $ne: ROLES.ADMIN } }),
    // User.countDocuments({
    //   createdAt: { $gte: startOfMonth, $lte: endOfMonth },
    //   role: { $ne: ROLES.ADMIN },
    // }),
    Asset.countDocuments({ status: ASSET_VERIFICATION_STATUS[2] }),
    Asset.countDocuments({}),
    // Asset.countDocuments({ createdAt: { $gte: startOfMonth, $lte: endOfMonth } }),
    Investment.aggregate([
      { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    ]),
    // Investment.aggregate([
    //   { $match: { createdAt: { $gte: startOfMonth, $lte: endOfMonth } } },
    //   { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    // ]),
    Platform.findOne().lean(),
    User.countDocuments(kycPendingFilter),
    Asset.countDocuments(pendingAssetStatusFilter),
    // ActivityLog.countDocuments({}),
    // ActivityLog.find({})
    //   .sort({ createdAt: -1 })
    //   .limit(limitActivity)
    //   .populate("userId", "firstName lastName companyName email")
    //   .lean(),
    User.find(kycPendingFilter)
      .select(
        "firstName lastName companyName email kycStatus createdAt updatedAt",
      )
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(limitKyc)
      .lean(),
    Asset.find(pendingAssetStatusFilter)
      .populate("createdBy", "firstName lastName companyName email")
      .sort({ createdAt: -1 })
      .limit(limitAssets)
      .lean(),
  ]);

  // const platformFee = (platform?.platformFee ?? 2.5) / 100;
  // const revThis = (volumeThisMonthAgg[0]?.total ?? 0) * platformFee;
  // const revenueLifetimeSar = (volumeAllAgg[0]?.total ?? 0) * platformFee;

  const volAll = volumeAllAgg[0]?.total ?? 0;
  // const volThis = volumeThisMonthAgg[0]?.total ?? 0;

  const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

  const summary = {
    totalUsers: {
      value: totalUsers,
      // changePercentMonth: dashboardPctOfTotal(userCountThisMonth, totalUsers),
    },
    activeAssets: {
      value: activeAssetsCount,
      // changePercentMonth: dashboardPctOfTotal(assetCountThisMonth, totalAssetsCount),
    },
    platformVolumeSar: {
      value: round2(volAll),
      // changePercentMonth: dashboardPctOfTotal(volThis, volAll),
    },

    totalAssets: {
      value: totalAssetsCount,
    },
    // revenueMtdSar: {
    //   value: round2(revThis),
    //   changePercentMonth: dashboardPctOfTotal(revThis, revenueLifetimeSar),
    // },
  };

  // const recentActivityItems = recentLogs.map((log) => ({
  //   _id: log._id,
  //   userName: dashboardUserDisplayName(log.userId),
  //   userId: log.userId?._id || log.userId || null,
  //   action: log.action,
  //   description: log.description || null,
  //   avatarUrl: null,
  //   createdAt: log.createdAt,
  //   relativeTime: formatRelativeTime(log.createdAt),
  // }));

  const pendingKycVerifications = kycPendingUsers.map((u) => ({
    _id: u._id,
    name: dashboardUserDisplayName(u),
    email: u.email,
    kycStatus: u.kycStatus,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    relativeTime: formatRelativeTime(u.updatedAt || u.createdAt),
  }));

  const pendingAssetApprovals = pendingAssetsRaw.map((a) => {
    const owner = a.createdBy;
    const docs = pickSingularAssetDocsForDashboard(a);
    return {
      _id: a._id,
      assetName: a.basicInfo?.assetName || "-",
      submittedBy: dashboardUserDisplayName(owner),
      ownerEmail: owner?.email || null,
      valueSar: round2(a.financialDetails?.totalAssetValue),
      status: a.status,
      createdAt: a.createdAt,
      relativeTime: formatRelativeTime(a.createdAt),
      ...docs,
    };
  });

  return {
    summary,
    // totalCount = all matching rows in DB; items = latest page only (see query limits)

    // recentActivity: {
    //   totalCount: activityTotalCount,
    //   items: recentActivityItems,
    // },
    pendingReviews: {
      // pendingCount = full pending queue; items = top N for dashboard preview
      kycVerifications: {
        pendingCount: kycPendingCount,
        items: pendingKycVerifications,
      },
      assetApprovals: {
        pendingCount: pendingAssetsCount,
        items: pendingAssetApprovals,
      },
    },
  };
};

// -------------------------------------------------------
// PLATFORM ANALYTICS
// -------------------------------------------------------
const getPlatformAnalytics = async () => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
  );
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfLastMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    0,
    23,
    59,
    59,
  );

  const [
    userCountThisMonth,
    userCountLastMonth,
    assetCountThisMonth,
    assetCountLastMonth,
    txThisMonth,
    txLastMonth,
    revenueThisMonth,
    revenueLastMonth,
    platform,
  ] = await Promise.all([
    User.countDocuments({
      createdAt: { $gte: startOfMonth, $lte: endOfMonth },
      role: { $ne: ROLES.ADMIN },
    }),
    User.countDocuments({
      createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
      role: { $ne: ROLES.ADMIN },
    }),
    Asset.countDocuments({
      createdAt: { $gte: startOfMonth, $lte: endOfMonth },
    }),
    Asset.countDocuments({
      createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
    }),
    Investment.countDocuments({
      createdAt: { $gte: startOfMonth, $lte: endOfMonth },
    }),
    Investment.countDocuments({
      createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
    }),
    Investment.aggregate([
      { $match: { createdAt: { $gte: startOfMonth, $lte: endOfMonth } } },
      { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    ]),
    Investment.aggregate([
      {
        $match: { createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth } },
      },
      { $group: { _id: null, total: { $sum: "$amountPaid" } } },
    ]),
    Platform.findOne().lean(),
  ]);

  const platformFee = (platform?.platformFee ?? 2.5) / 100;
  const revThis = (revenueThisMonth[0]?.total ?? 0) * platformFee;
  const revLast = (revenueLastMonth[0]?.total ?? 0) * platformFee;

  const pctChange = (curr, prev) =>
    prev > 0
      ? Math.round(((curr - prev) / prev) * 1000) / 10
      : curr > 0
        ? 100
        : 0;

  const kpiSummary = [
    {
      label: "User Growth",
      value: `+${pctChange(userCountThisMonth, userCountLastMonth)}%`,
      sublabel: "Month over month",
    },
    {
      label: "Asset Listings",
      value: `+${pctChange(assetCountThisMonth, assetCountLastMonth)}%`,
      sublabel: "New listings growth",
    },
    {
      label: "Transaction Volume",
      value: `+${pctChange(txThisMonth, txLastMonth)}%`,
      sublabel: "Compared to last month",
    },
    {
      label: "Revenue Growth",
      value: `+${pctChange(revThis, revLast)}%`,
      sublabel: "Platform fees collected",
    },
  ];

  const days = 7;
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const dayPromises = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const dEnd = new Date(d);
    dEnd.setHours(23, 59, 59, 999);

    dayPromises.push(
      Promise.all([
        ActivityLog.distinct("userId", {
          action: "Login",
          level: LOGS_LEVEL.INFO,
          createdAt: { $gte: d, $lte: dEnd },
        }).then((ids) => ids.filter(Boolean).length),
        User.countDocuments({
          createdAt: { $gte: d, $lte: dEnd },
          role: { $ne: ROLES.ADMIN },
        }),
      ]).then(([activeUsers, newUsers]) => ({
        date: d.toISOString().split("T")[0],
        label: `${monthNames[d.getMonth()]} ${d.getDate()}`,
        activeUsers: activeUsers || 0,
        newUsers: newUsers || 0,
      })),
    );
  }
  const userEngagement = await Promise.all(dayPromises);

  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    totalUsers,
    verifiedKyc,
    activeUsersLast30,
    totalAssets,
    approvedAssets,
    rejectedAssets,
    totalTx,
    completedTx,
  ] = await Promise.all([
    User.countDocuments({ role: { $ne: ROLES.ADMIN } }),
    User.countDocuments({
      role: { $ne: ROLES.ADMIN },
      kycStatus: KYC.VERIFIED,
    }),
    ActivityLog.distinct("userId", {
      action: "Login",
      level: LOGS_LEVEL.INFO,
      createdAt: { $gte: thirtyDaysAgo },
    }).then((ids) => ids.filter(Boolean).length),
    Asset.countDocuments({}),
    Asset.countDocuments({ status: ASSET_VERIFICATION_STATUS[2] }),
    Asset.countDocuments({ status: ASSET_VERIFICATION_STATUS[3] }),
    Transaction.countDocuments({}),
    Transaction.countDocuments({ status: "CONFIRMED" }),
  ]);

  const reviewedAssets = approvedAssets + rejectedAssets;
  const userEngagementPct =
    totalUsers > 0 ? Math.round((activeUsersLast30 / totalUsers) * 100) : 0;
  const assetApprovalPct =
    reviewedAssets > 0
      ? Math.round((approvedAssets / reviewedAssets) * 100)
      : 0;
  const kycCompletionPct =
    totalUsers > 0 ? Math.round((verifiedKyc / totalUsers) * 100) : 0;
  const txSuccessPct =
    totalTx > 0 ? Math.round((completedTx / totalTx) * 100) : 0;

  const platformHealth = [
    {
      label: "User Engagement",
      value: userEngagementPct,
      sublabel: "Active users",
    },
    {
      label: "Asset Approval Rate",
      value: assetApprovalPct,
      sublabel: "Approved vs reviewed",
    },
    {
      label: "KYC Completion",
      value: kycCompletionPct,
      sublabel: "Verified users",
    },
    {
      label: "Transaction Success",
      value: txSuccessPct,
      sublabel: "Completed transactions",
    },
  ];

  return {
    kpiSummary,
    userEngagement,
    platformHealth,
  };
};

const verifyRejectPropertyValuationReportService = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update Property Valuation Report");
    }

    const {
      assetId,
      isValuationReportVerified,
      rejectionReason,
      filesNeedToBeUpdated,
    } = req.body;
    if (!assetId) throw new Error("Asset ID is required");

    const asset = await Asset.findById(assetId).populate("createdBy", "email");
    if (!asset) throw new Error("Asset not found");
    // const user = asset.createdBy.email;
    const userId = asset?.createdBy?._id?.toString();

    let user;
    const userDetails = await client.get(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${userId}`,
    );

    if (!userDetails) {
      user = await User.findById(userId);

      if (!user) {
        throw new Error("User record not found");
      }
    } else {
      user = JSON.parse(userDetails);
    }

    await Asset.updateOne(
      { _id: assetId },
      {
        $set: {
          "financialDetails.isValuationReportVerified":
            isValuationReportVerified,
          "financialDetails.valuationReportVerifiedAt":
            isValuationReportVerified === VERIFICATION_STATUS[1]
              ? new Date()
              : null,
          "financialDetails.rejectionReason": rejectionReason?.trim() || null,
          "financialDetails.valuationFilesNeedToBeUpdated":
            filesNeedToBeUpdated || [],
        },
      },
    );

    try {
      let subject = "Property Valuation Report Verification";
      let text =
        "Your Property Valuation Report verification is updated by admin.";
      if (isValuationReportVerified === VERIFICATION_STATUS[1]) {
        subject = "Property Valuation Report Verification Approved";
        text =
          "Your Property Valuation Report verification has been Approved by admin.";
      } else {
        subject = "Property Valuation Report Verification Rejected";
        text =
          rejectionReason?.trim()?.length > 0
            ? `Your Property Valuation Report verification has been rejected by admin. Reason: ${rejectionReason.trim()}`
            : "Your Property Valuation Report verification has been Rejected by admin.";
      }
      await Promise.all([
        sendEmail({
          to: user.email,
          subject: subject,
          text: text,
        }).catch((err) => {
          console.log(
            "Error sending email to user while verifying Property Valuation Report",
            err,
          );
        }),
        sendNotificationToUser(user._id, "Verification", text, subject).catch(
          (err) => {
            console.log(
              "Error sending email to user while verifying Property Valuation Report",
              err,
            );
          },
        ),
      ]);
    } catch (err) {
      console.log("Error sending email:", err);
    }

    return {
      success: true,
      message: "Property Valuation Report verification updated successfully",
    };
  } catch (err) {
    throw new Error(
      err.message || "Failed to update Property Valuation Report verification",
    );
  }
};

const verifyUserKyc = async (req) => {
  try {
    if (req.user.role !== ROLES.ADMIN) {
      throw new Error("Only admin can update KYC verification");
    }

    const { userId, kycStatus } = req.body;
    if (!userId) throw new Error("User ID is required");

    const user = await User.findById(userId);
    if (!user) throw new Error("User record not found");

    const kycVerifiedAt = kycStatus === KYC.VERIFIED ? new Date() : null;

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: { kycStatus, kycVerifiedAt } },
      { new: true },
    );

    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${updated._id}`,
      JSON.stringify(updated),
    );

    await Promise.all([
      sendEmail({
        to: user.email,
        subject: "KYC Verified",
        text: `Your KYC status has been verified by admin.`,
      }).catch((err) => {
        console.log("Error sending email to user while verifying KYC", err);
      }),
      sendNotificationToUser(
        user._id,
        "Verification",
        "Your KYC status has been verified by admin.",
        "KYC Verified",
      ).catch((err) => {
        console.log("Error sending email to user while verifying KYC", err);
      }),
    ]);

    return {
      success: true,
      message: "KYC status updated successfully",
      data: {
        userId: updated._id,
        kycStatus: updated.kycStatus,
        kycVerifiedAt: updated.kycVerifiedAt,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to update KYC verification");
  }
};

module.exports = {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  platformSettingsUpdate,
  investors,
  getAdminInvestorById,
  getAdminOwnerById,
  owners,
  getUsersForVerification,
  getRegaAssetsForVerfication,
  // RegaAssetVerification,
  getVaraDocumentsForVerification,
  VaraDocumentVerification,
  userVerification,
  verifyUserKyc,
  updateUserStatus,
  nafathUserVerification,
  verifyRejectRegaAssetService,
  getAdminAssets,
  approveAsset,
  rejectAsset,
  getAdminDashboard,
  getPlatformAnalytics,
  verifyRejectPropertyValuationReportService,
  getAdminAssetDetail,
  getVerificationDetail,
};
