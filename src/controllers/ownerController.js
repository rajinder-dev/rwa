const { success, error } = require("../utils/response");
const { MESSAGES } = require("../applicationConstants");
const { createAssetSchema } = require("../validations/assetValidations");

const {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  varaVerificationDetails,
  updateVaraVerificationDocument,
  create_Asset,
  get_Assets,
  get_MyAssets,
  get_AssetCounts,
  get_AssetById,
  get_AssetsByCategoryName,
  update_Asset,
  delete_Asset,
  getAssetCategoryData,
  getMyAssetByIdService,
  getAssetInvestorsService,
  mintAssetTokensService,
  connectStripeAccountService,
  getStripeStatusService,
} = require("../services/ownerService");
// const { createAsset } = require("./assetController");
const { client } = require("../config/redis");

const getNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const cached = req.query.cached === "true" || false;
    // Cache key with pagination
    const cacheKey = `notifications:${userId}`;

    // Disable browser cache
    res.setHeader("Cache-Control", "no-store");

    // Check Redis cache
    const cachedData = await client.get(cacheKey);
    if (cachedData && cached) {
      return res.status(304).end();
    }
    const { message, data } = await getMyNotifications(req, res);
    await client.set(cacheKey, "true");
    return res.status(200).json({ success: true, message: message, data });
    // success(res, data, message);
  } catch (err) {
    console.error(err.message);
    error(res, err.message);
    //next(err);
  }
};

const markNotificationAsRead = async (req, res, next) => {
  try {
    const { message } = await markNotificationRead(req);
    success(res, null, message);
  } catch (err) {
    console.error(err.message);
    error(res, err.message);
    // next(err);
  }
};

const markAllNotificationsAsRead = async (req, res, next) => {
  try {
    const { message } = await markAllNotificationsRead(req);
    success(res, null, message);
  } catch (err) {
    console.error(err.message);
    error(res, err.message);
    //  next(err);
  }
};

const varaVerification = async (req, res, next) => {
  try {
    await varaVerificationDetails(req, res);
    success(res, null, "Vara verification submitted successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const updateVaraDocument = async (req, res, next) => {
  try {
    await updateVaraVerificationDocument(req, res);
    success(res, null, "Vara verification document updated successfully");
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

// CREATE ASSET
// -------------------------------------------------------
// const createAsset = async (req, res) => {
//   try {
//     const asset = await create_Asset(req);
//     success(res, asset, "Asset created successfully");
//   } catch (err) {
//     error(res, err.message);
//   }
// };

const createAsset = async (req, res) => {
  try {
    if (!req.body.data) {
      return res.status(400).json({
        success: false,
        message: "Missing 'data' field in form-data",
      });
    }

    // Parse JSON string
    let data = JSON.parse(req.body.data);

    // Joi validation
    // const { error } = createAssetSchema.validate(data);
    // if (error) {
    //   return res.status(400).json({
    //     success: false,
    //     message: error.message,
    //   });
    // }

    data.createdBy = req.user.id;

    const asset = await create_Asset(data, req.files, req.user.id, req);

    return res.status(201).json({
      success: true,
      message: "Asset created successfully",
      data: asset,
    });
  } catch (err) {
    console.error("Create Asset Error:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Server error",
    });
  }
};

// -------------------------------------------------------
// GET ALL ASSETS (owner's assets when authenticated)
// Supports filter: all | active | pending | funded
// Returns counts for each status
// -------------------------------------------------------
const getAllAssets = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const skip = parseInt(req.query.skip) || 0;
    const filter = req.query.filter || "all";
    const userId = req.user?.id;

    const baseFilter = userId ? { createdBy: userId } : {};

    const [{ assets, total, summary }, counts] = await Promise.all([
      get_MyAssets(userId, { limit, skip }, filter),
      get_AssetCounts(baseFilter),
    ]);

    res.json({
      success: true,
      data: assets,
      summary,
      filterCounts: {
        all: counts.all,
        active: counts.active,
        pending: counts.pending,
        funded: counts.funded,
      },
      pagination: {
        total,
        limit,
        skip,
        page: Math.floor(skip / limit) + 1,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message || "Server error",
    });
  }
};

// -------------------------------------------------------
// GET MY ASSETS (owner's assets only - requires auth)
// Supports filter: all | active | pending | funded
// Returns counts for each status
// -------------------------------------------------------
const getMyAssets = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const skip = parseInt(req.query.skip) || 0;
    const filter = req.query.filter || "all";

    const baseFilter = { createdBy: req.user.id };

    const [{ assets, total, summary }, counts] = await Promise.all([
      get_MyAssets(req.user.id, { limit, skip }, filter),
      get_AssetCounts(baseFilter),
    ]);

    res.json({
      success: true,
      data: assets,
      summary,
      filterCounts: {
        all: counts.all,
        active: counts.active,
        pending: counts.pending,
        funded: counts.funded,
      },
      pagination: {
        total,
        limit,
        skip,
        page: Math.floor(skip / limit) + 1,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message || "Server error",
    });
  }
};

// -------------------------------------------------------
// GET ASSET BY ID
// -------------------------------------------------------
const getAssetById = async (req, res) => {
  try {
    const asset = await get_AssetById(req.params.id, req.user?.id);

    if (!asset)
      return res.status(404).json({
        success: false,
        message: "Asset not found",
      });

    res.json({ success: true, data: asset });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || "Invalid asset ID",
    });
  }
};

// -------------------------------------------------------
// GET ASSETS BY CATEGORY NAME
// -------------------------------------------------------
const getAssetsByCategoryName = async (req, res) => {
  try {
    const categoryName = req.params.name;
    const userId = req.user?.id;

    const assets = await get_AssetsByCategoryName(categoryName, userId);

    res.json({
      success: true,
      category: categoryName,
      data: assets,
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message,
    });
  }
};

// -------------------------------------------------------
// UPDATE ASSET
// -------------------------------------------------------
const updateAsset = async (req, res) => {
  try {
    if (!req.body.data) {
      return res.status(400).json({
        success: false,
        message: "Missing 'data' field in form-data",
      });
    }
    // Parse JSON string
    let data = JSON.parse(req.body.data);
    data.createdBy = req.user.id;
    const updated = await update_Asset(req.params.id, data, req.user?.id, req);

    if (!updated)
      return res.status(404).json({
        success: false,
        message: "Asset not found",
      });

    res.json({
      success: true,
      message: "Asset updated successfully",
      data: updated,
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || "Invalid update request",
    });
  }
};

// -------------------------------------------------------
// DELETE ASSET
// -------------------------------------------------------
const deleteAsset = async (req, res) => {
  try {
    const deleted = await delete_Asset(req.params.id, req.user?.id);

    if (!deleted)
      return res.status(404).json({
        success: false,
        message: "Asset not found",
      });

    res.json({
      success: true,
      message: "Asset deleted successfully",
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || "Invalid ID",
    });
  }
};

// GET ASSET CATEGORY
const getAssetCategory = async (req, res) => {
  try {
    const data = await getAssetCategoryData();
    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const getMyAssetById = async (req, res, next) => {
  try {
    const { message, data } = await getMyAssetByIdService(req);
    success(res, data, message);
  } catch (err) {
    next(err);
  }
};

const getAssetInvestors = async (req, res, next) => {
  try {
    const { message, data } = await getAssetInvestorsService(req);
    success(res, data, message);
  } catch (err) {
    next(err);
  }
};

// -------------------------------------------------------
// MINT ASSET TOKENS (Owner only)
// -------------------------------------------------------
const mintAssetTokens = async (req, res) => {
  try {
    const { message, data } = await mintAssetTokensService(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
  }
};

const connectStripeAccount = async (req, res, next) => {
  try {
    const { message, data } = await connectStripeAccountService(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const getStripeStatus = async (req, res, next) => {
  try {
    const { message, data } = await getStripeStatusService(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message);
    // next(err);
  }
};

const stakingService = require("../services/stakingService");

const createStakingPoolController = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const pool = await stakingService.createStakingPool(ownerId, req.body);
    success(res, pool, "Staking pool created successfully and is pending admin review");
  } catch (err) {
    error(res, err.message);
  }
};

const getOwnerStakingPoolsController = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const pools = await stakingService.getOwnerStakingPools(ownerId);
    success(res, pools, "Owner staking pools retrieved successfully");
  } catch (err) {
    error(res, err.message);
  }
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  varaVerification,
  updateVaraDocument,
  createAsset,
  getAllAssets,
  getMyAssets,
  getAssetById,
  getAssetsByCategoryName,
  updateAsset,
  deleteAsset,
  getAssetCategory,
  getMyAssetById,
  getAssetInvestors,
  mintAssetTokens,
  connectStripeAccount,
  getStripeStatus,
  createStakingPoolController,
  getOwnerStakingPoolsController,
};

