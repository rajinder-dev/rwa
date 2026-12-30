const { success, error } = require("../utils/response");
const {
  getOrderbook,
  getRecentTrades,
  getMarketOverview,
  getTradableAssets,
  getAssetStatistics,
  getAssetDetail,
  getUserPosition,
  getMyOrders,
  cancelOrder,
  placeSellOrder,
  placeBuyOrder,
} = require("../services/secondaryMarketService");
const { client } = require("../config/redis");

const getOrderbookController = async (req, res, next) => {
  try {
    const { assetId } = req.params;
    const data = await getOrderbook(assetId);
    success(res, data, "Order book fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getRecentTradesController = async (req, res, next) => {
  try {
    const { assetId } = req.params;
    const limit = parseInt(req.query.limit) || 50;
    const data = await getRecentTrades(assetId, limit);
    success(res, data, "Recent trades fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getMarketOverviewController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const cached = req.query.cached || false;
    // const secondaryMarketCacheKey = `secondary_market_overview:${userId}`;
    // const cachedData = await client.get(secondaryMarketCacheKey);
    // if(!cachedData && cached) {
    //   return res.status(304).setHeader("Cache-Control", "no-cache").end();
    // }
    // Disable browser caching completely
    res.setHeader("Cache-Control", "no-store");
    const secondaryMarketCacheKey = `secondary_market_overview:${userId}`;
    const cachedData = await client.get(secondaryMarketCacheKey);
    if(cachedData && cached) {
      return res.status(304).end();
    }
    const data = await getMarketOverview();
    // if(cachedData) await client.del(secondaryMarketCacheKey);
    await client.set(secondaryMarketCacheKey, "true");
    return res.status(200).json({ success: true, message: "Market overview fetched successfully", data });
    // return res.json({ success: true, "Market overview fetched successfully", data });
    //success(res, data, "Market overview fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getTradableAssetsController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const data = await getTradableAssets(userId);
    success(res, data, "Tradable assets fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getAssetStatisticsController = async (req, res, next) => {
  try {
    const { assetId } = req.params;
    const data = await getAssetStatistics(assetId);
    success(res, data, "Asset statistics fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getAssetDetailController = async (req, res, next) => {
  try {
    const userId = req.user.id;  
    const { assetId } = req.params;
    const cached = req.query.cached || false;
    // const secondaryMarketCacheKey = `secondary_market_asset:${userId}:${assetId}`;
    // const cachedData = await client.get(secondaryMarketCacheKey);
    // if(!cachedData && cached) {
    //   return res.status(304).setHeader("Cache-Control", "no-cache").end();
    // }
    //Disable browser caching completely
    res.setHeader("Cache-Control", "no-store");
    const secondaryMarketCacheKey = `secondary_market_asset:${userId}:${assetId}`;
    const cachedData = await client.get(secondaryMarketCacheKey);
    if(cachedData && cached) {
      return res.status(304).end();
    }
    const data = await getAssetDetail(userId, assetId);
    // if(cachedData) await client.del(secondaryMarketCacheKey);
    await client.set(secondaryMarketCacheKey, "true");
    return res.status(200).json({ success: true, message: "Asset detail fetched successfully", data });
    // return res.json({ success: true, "Asset detail fetched successfully", data });
    // success(res, data, "Asset detail fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getUserPositionController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { assetId } = req.params;
    const data = await getUserPosition(userId, assetId);
    success(res, data, "Position fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const getMyOrdersController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const status = req.query.status || null;
    const data = await getMyOrders(userId, status);
    success(res, data, "Orders fetched successfully");
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const cancelOrderController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { orderId } = req.params;
    const { message } = await cancelOrder(orderId, userId);
    success(res, null, message);
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const placeSellOrderController = async (req, res, next) => {
  try {
    const { message, data } = await placeSellOrder(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

const placeBuyOrderController = async (req, res, next) => {
  try {
    const { message, data } = await placeBuyOrder(req);
    success(res, data, message);
  } catch (err) {
    error(res, err.message, 400);
    // next(err);
  }
};

module.exports = {
  getOrderbookController,
  getRecentTradesController,
  getMarketOverviewController,
  getTradableAssetsController,
  getAssetStatisticsController,
  getAssetDetailController,
  getUserPositionController,
  getMyOrdersController,
  cancelOrderController,
  placeSellOrderController,
  placeBuyOrderController,
};
