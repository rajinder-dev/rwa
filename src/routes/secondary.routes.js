const router = require("express").Router();
const {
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
} = require("../controllers/secondaryController");
const auth = require("../middlewares/authMiddleware");
const role = require("../middlewares/roleMiddleware");
const { ROLES } = require("../applicationConstants");
const validate = require("../validations/secondaryValidator");

const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const validateParams = (schema) => async (req, res, next) => {
  try {
    await schema.validateAsync(req.params);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// All secondary market routes require auth and INVESTOR role
router.use(auth);
router.use(role([ROLES.INVESTOR]));

// -----------------------------------------------------------------------------
// Market Data (read-only)
// -----------------------------------------------------------------------------

// GET /market-overview - 24h volume, active traders, settlement time, trading fee %
router.get("/market-overview", getMarketOverviewController);

// GET /assets - List tradable assets with current price, 24h change, and owned tokens
router.get("/assets", getTradableAssetsController);

// GET /orderbook/:assetId - Order book (bids/asks), best bid/ask, spread for an asset
router.get("/orderbook/:assetId", validateParams(validate.validateAssetId), getOrderbookController);

// GET /trades/:assetId - Recent completed trades for an asset (price, amount, time)
router.get("/trades/:assetId", validateParams(validate.validateAssetId), getRecentTradesController);

// GET /statistics/:assetId - Market cap, 24h high/low, trader count, liquidity for an asset
router.get("/statistics/:assetId", validateParams(validate.validateAssetId), getAssetStatisticsController);

// GET /asset/:assetId - Consolidated asset detail (price, value, marketCap, owned, recentTrades, orderbook)
router.get("/asset/:assetId", validateParams(validate.validateAssetId), getAssetDetailController);

// -----------------------------------------------------------------------------
// User Position & Orders
// -----------------------------------------------------------------------------

// GET /position/:assetId - Current holdings and value for the logged-in user in an asset
router.get("/position/:assetId", validateParams(validate.validateAssetId), getUserPositionController);

// GET /orders - User's orders (optional ?status=OPEN to filter by status)
router.get("/orders", getMyOrdersController);

// -----------------------------------------------------------------------------
// Order Placement & Cancellation
// -----------------------------------------------------------------------------

// POST /sell - Place a sell order (body: assetId, tokenAmount, pricePerToken, orderType)
router.post("/sell", validator(validate.placeOrder), placeSellOrderController);

// POST /buy - Place a buy order (body: assetId, tokenAmount, pricePerToken, orderType)
router.post("/buy", validator(validate.placeOrder), placeBuyOrderController);

// DELETE /orders/:orderId - Cancel an open order
router.delete("/orders/:orderId", validateParams(validate.validateOrderId), cancelOrderController);

module.exports = router;
