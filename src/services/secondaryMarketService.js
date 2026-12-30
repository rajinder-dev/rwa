const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Transaction = require("../models/Transaction");
const Asset = require("../models/Asset");
const Investment = require("../models/Investment");
const Portfolio = require("../models/Portfolio");
const User = require("../models/User");
const portfolioService = require("./portfolioService");
const blockchainService = require("../blockchain");
const paymentService = require("./paymentService");
const loanService = require('./loanService');
const {
  ASSET_VERIFICATION_STATUS,
  ORDER_SIDE,
  ORDER_TYPE,
  ORDER_STATUS,
  SECONDARY_TRADING_FEE_PERCENT,
  LIQUIDITY_THRESHOLD_HIGH,
  LIQUIDITY_THRESHOLD_MEDIUM,
  PAYMENT_METHOD,
} = require("../applicationConstants");

const { client } = require("../config/redis");

const FEE_PERCENT = SECONDARY_TRADING_FEE_PERCENT / 100;

// Redis lock: only one buy/sell match sequence runs per asset at a time (reduces book races).
const SECONDARY_LOCK_KEY_PREFIX = "secondary:match:";
const SECONDARY_LOCK_TTL_SEC = Math.min(
  Math.max(parseInt(process.env.SECONDARY_MATCH_LOCK_TTL_SEC, 10) || 15, 5),
  60,
);

async function acquireOrderBookLock(assetId) {
  // Step 1 — Build a unique token so only this request can release the lock later.
  const lockToken = crypto.randomBytes(16).toString("hex");
  const key = `${SECONDARY_LOCK_KEY_PREFIX}${assetId}`;
  // Step 2 — SET only if missing (NX) with expiry (EX); another holder means the asset is busy.
  const acquired = await client.set(key, lockToken, {
    NX: true,
    EX: SECONDARY_LOCK_TTL_SEC,
  });
  if (!acquired) {
    throw new Error(
      "This asset is busy with another trade. Please try again in a moment.",
    );
  }
  return lockToken;
}

async function releaseOrderBookLock(assetId, lockToken) {
  // Step 1 — Read current lock value.
  const key = `${SECONDARY_LOCK_KEY_PREFIX}${assetId}`;
  try {
    const current = await client.get(key);
    // Step 2 — Delete only if we still own the lock (avoids deleting someone else’s lock after TTL edge cases).
    if (current === lockToken) await client.del(key);
  } catch (_) {
    /* ignore Redis errors on release */
  }
}

/** Loads wallet addresses for the given user ids in a single query. */
async function fetchWalletsForUserIds(userIds) {
  // Step 1 — Deduplicate string ids.
  const uniqueIds = [...new Set(userIds.map(String).filter(Boolean))];
  if (!uniqueIds.length) return {};
  // Step 2 — Convert to ObjectIds for the query.
  const objectIds = uniqueIds.map((id) => new mongoose.Types.ObjectId(id));
  // Step 3 — Fetch all users in one round-trip.
  const users = await User.find({ _id: { $in: objectIds } })
    .select("walletAddress")
    .lean();
  // Step 4 — Map userId string → wallet address (or null) for fast lookup during matching.
  return Object.fromEntries(
    users.map((u) => [u._id.toString(), u.walletAddress || null]),
  );
}

// MongoDB transactions require replica set. Set MONGODB_TRANSACTIONS_ENABLED=true when using replica set.
const USE_MONGODB_TRANSACTIONS =
  process.env.MONGODB_TRANSACTIONS_ENABLED === "true";

const getOrderbook = async (assetId) => {
  const openStatuses = [ORDER_STATUS[0], ORDER_STATUS[1]]; // OPEN, PARTIALLY_FILLED
  const matchBids = {
    assetId: new mongoose.Types.ObjectId(assetId),
    side: ORDER_SIDE.BUY,
    status: { $in: openStatuses },
  };
  const matchAsks = {
    assetId: new mongoose.Types.ObjectId(assetId),
    side: ORDER_SIDE.SELL,
    status: { $in: openStatuses },
  };

  const [bids, asks, depthAgg] = await Promise.all([
    Order.aggregate([
      { $match: matchBids },
      {
        $group: {
          _id: "$pricePerToken",
          amount: { $sum: { $subtract: ["$tokenAmount", "$filledAmount"] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 20 },
      { $project: { price: "$_id", amount: 1, _id: 0 } },
    ]),
    Order.aggregate([
      { $match: matchAsks },
      {
        $group: {
          _id: "$pricePerToken",
          amount: { $sum: { $subtract: ["$tokenAmount", "$filledAmount"] } },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 20 },
      { $project: { price: "$_id", amount: 1, _id: 0 } },
    ]),
    Order.aggregate([
      {
        $match: {
          assetId: new mongoose.Types.ObjectId(assetId),
          status: { $in: openStatuses },
        },
      },
      {
        $group: {
          _id: "$side",
          total: { $sum: { $subtract: ["$tokenAmount", "$filledAmount"] } },
        },
      },
    ]),
  ]);

  const buyDepth = depthAgg.find((d) => d._id === ORDER_SIDE.BUY)?.total ?? 0;
  const sellDepth = depthAgg.find((d) => d._id === ORDER_SIDE.SELL)?.total ?? 0;
  const totalDepth = buyDepth + sellDepth;
  const buyPercent =
    totalDepth > 0 ? Math.round((buyDepth / totalDepth) * 100) : 0;
  const sellPercent =
    totalDepth > 0 ? Math.round((sellDepth / totalDepth) * 100) : 0;
  const ratioStr = totalDepth > 0 ? `${buyPercent}%/${sellPercent}%` : "N/A";

  const bestBid = bids[0]?.price ?? null;
  const bestAsk = asks[0]?.price ?? null;
  let spread = null;
  if (bestBid != null && bestAsk != null && bestBid > 0) {
    spread = Math.round(((bestAsk - bestBid) / bestBid) * 10000) / 100;
  }

  return {
    assetId,
    bestBid,
    bestAsk,
    spread,
    bids,
    asks,
    marketDepth: {
      buy: buyDepth,
      sell: sellDepth,
      buyPercent,
      sellPercent,
      ratio: ratioStr,
    },
  };
};

const getRecentTrades = async (assetId, limit = 50) => {
  const trades = await Transaction.find({
    assetId: new mongoose.Types.ObjectId(assetId),
    type: "SECONDARY_TRADE",
    status: "CONFIRMED",
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return trades.map((t) => ({
    price: t.tokenPrice,
    tokens: t.tokens,
    amount: t.tokens,
    totalAmount: t.totalAmount,
    type: t.aggressorSide === "SELL" ? "Sell" : "Buy",
    fromUserId: t.fromUserId,
    toUserId: t.toUserId,
    createdAt: t.createdAt,
  }));
};

const getMarketOverview = async () => {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const volumeAgg = await Transaction.aggregate([
    {
      $match: {
        type: "SECONDARY_TRADE",
        status: "CONFIRMED",
        createdAt: { $gte: oneDayAgo },
      },
    },
    { $group: { _id: null, total: { $sum: "$totalAmount" } } },
  ]);

  const volume24h = volumeAgg[0]?.total ?? 0;
  const fromWallets = await Transaction.distinct("fromUserId", {
    type: "SECONDARY_TRADE",
    status: "CONFIRMED",
    createdAt: { $gte: oneDayAgo },
  });
  const toWallets = await Transaction.distinct("toUserId", {
    type: "SECONDARY_TRADE",
    status: "CONFIRMED",
    createdAt: { $gte: oneDayAgo },
  });
  const uniqueTraders = new Set([
    ...fromWallets.map((w) => String(w || "")),
    ...toWallets.map((w) => String(w || "")),
  ]);
  uniqueTraders.delete("");
  uniqueTraders.delete("null");
  uniqueTraders.delete("undefined");

  return {
    volume24h,
    volume24hChange: 0,
    activeTraders24h: uniqueTraders.size,
    activeTradersChange: 0,
    settlementTime: "2.3s",
    tradingFeePercent: SECONDARY_TRADING_FEE_PERCENT,
  };
};

const getTradableAssets = async (userId) => {
  const userOid = new mongoose.Types.ObjectId(userId);

  const [investmentAssetIds, portfolioRows] = await Promise.all([
    Investment.distinct("assetId", { userId: userOid }),
    Portfolio.find({ userId: userOid, tokenAmount: { $gt: 0 } })
      .select("assetId")
      .lean(),
  ]);

  const investedIdSet = new Set([
    ...investmentAssetIds.map((id) => String(id)),
    ...portfolioRows.map((p) => String(p.assetId)),
  ]);

  if (investedIdSet.size === 0) {
    return [];
  }

  const investedObjectIds = [...investedIdSet].map(
    (id) => new mongoose.Types.ObjectId(id),
  );

  const assets = await Asset.find({
    _id: { $in: investedObjectIds },
    status: {
      $in: [ASSET_VERIFICATION_STATUS[2], ASSET_VERIFICATION_STATUS[4]],
    },
  })
    .populate("assetCategory", "name")
    .select("basicInfo tokenEconomics assetImages")
    .lean();

  const assetIds = assets.map((a) => a._id);
  const portfolios = await Portfolio.find({
    userId: new mongoose.Types.ObjectId(userId),
    assetId: { $in: assetIds },
  }).lean();
  const balanceMap = Object.fromEntries(
    portfolios.map((p) => [p.assetId.toString(), p.tokenAmount]),
  );

  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const priceChanges = await Transaction.aggregate([
    {
      $match: {
        assetId: { $in: assetIds },
        type: "SECONDARY_TRADE",
        status: "CONFIRMED",
        createdAt: { $gte: oneDayAgo },
      },
    },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: "$assetId",
        firstPrice: { $first: "$tokenPrice" },
        lastPrice: { $last: "$tokenPrice" },
      },
    },
  ]);
  const priceChangeMap = Object.fromEntries(
    priceChanges.map((p) => {
      const change =
        p.firstPrice > 0
          ? Math.round(((p.lastPrice - p.firstPrice) / p.firstPrice) * 10000) /
          100
          : 0;
      return [p._id.toString(), { price: p.lastPrice, change }];
    }),
  );

  return assets.map((a) => {
    const assetId = a._id.toString();
    const tokenEconomics = a.tokenEconomics || {};
    const lastPrice =
      priceChangeMap[assetId]?.price ?? tokenEconomics.tokenPriceUSD ?? 0;
    const priceChange24h = priceChangeMap[assetId]?.change ?? 0;
    const ownedTokens = balanceMap[assetId] ?? 0;

    return {
      assetId,
      name: a.basicInfo?.assetName ?? "-",
      ticker: tokenEconomics.ticker ?? assetId.slice(-4).toUpperCase(),
      imageUrl: a.assetImages?.mainImage?.fileUrl ?? null,
      price: lastPrice,
      priceChange24h,
      ownedTokens,
    };
  });
};

const getAssetStatistics = async (assetId) => {
  const asset = await Asset.findById(assetId)
    .select("tokenEconomics financialDetails")
    .lean();
  if (!asset) throw new Error("Asset not found");

  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const priceStats = await Transaction.aggregate([
    {
      $match: {
        assetId: new mongoose.Types.ObjectId(assetId),
        type: "SECONDARY_TRADE",
        status: "CONFIRMED",
        createdAt: { $gte: oneDayAgo },
      },
    },
    {
      $group: {
        _id: null,
        high: { $max: "$tokenPrice" },
        low: { $min: "$tokenPrice" },
        volume: { $sum: "$totalAmount" },
        count: { $sum: 1 },
      },
    },
  ]);

  const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
  const currentPrice = asset.tokenEconomics?.tokenPriceUSD ?? 0;
  const marketCap = totalSupply * currentPrice;
  const stats = priceStats[0] || {};
  let traderCount = 0;
  if (stats.count > 0) {
    const fromSet = new Set();
    const toSet = new Set();
    const txs = await Transaction.find({
      assetId: new mongoose.Types.ObjectId(assetId),
      type: "SECONDARY_TRADE",
      status: "CONFIRMED",
      createdAt: { $gte: oneDayAgo },
    })
      .select("fromUserId toUserId")
      .lean();
    txs.forEach((t) => {
      if (t.fromUserId) fromSet.add(t.fromUserId);
      if (t.toUserId) toSet.add(t.toUserId);
    });
    traderCount = new Set([...fromSet, ...toSet]).size;
  }

  const volume = stats.volume ?? 0;
  const liquidity =
    volume >= LIQUIDITY_THRESHOLD_HIGH
      ? "High"
      : volume >= LIQUIDITY_THRESHOLD_MEDIUM
        ? "Medium"
        : "Low";

  return {
    price: currentPrice,
    marketCap,
    high24h: stats.high ?? currentPrice,
    low24h: stats.low ?? currentPrice,
    volume24h: stats.volume ?? 0,
    traders24h: traderCount,
    liquidity,
  };
};

const getUserPosition = async (userId, assetId) => {
  const [balance, baseFreeBalance, asset, loanReserved] = await Promise.all([
    portfolioService.getBalance(userId, assetId),
    portfolioService.getFreeBalance(userId, assetId),
    Asset.findById(assetId).select("tokenEconomics").lean(),
    loanService.getActiveLoanCollateral(userId, assetId),
  ]);
  const freeBalance = baseFreeBalance - (loanReserved || 0);

  if (!asset) throw new Error("Asset not found");

  const price = asset.tokenEconomics?.tokenPriceUSD ?? 0;
  const value = balance * price;
  const reserved = Math.max(0, balance - freeBalance);

  return {
    holdings: balance,
    owned: balance,
    available: freeBalance,
    reserved,
    value,
    assetId,
  };
};

const getAssetDetail = async (userId, assetId) => {
  const [asset, stats, position, trades, orderbook] = await Promise.all([
    Asset.findById(assetId)
      .select("basicInfo tokenEconomics assetImages")
      .lean(),
    getAssetStatistics(assetId),
    getUserPosition(userId, assetId),
    getRecentTrades(assetId, 20),
    getOrderbook(assetId),
  ]);

  if (!asset) throw new Error("Asset not found");

  return {
    asset: {
      assetId: asset._id.toString(),
      name: asset.basicInfo?.assetName ?? "-",
      ticker:
        asset.tokenEconomics?.ticker ??
        asset._id.toString().slice(-4).toUpperCase(),
      imageUrl: asset.assetImages?.mainImage?.fileUrl ?? null,
    },
    price: stats.price,
    marketCap: stats.marketCap,
    volume24h: stats.volume24h,
    high24h: stats.high24h,
    low24h: stats.low24h,
    traders24h: stats.traders24h,
    liquidity: stats.liquidity,
    owned: position.owned,
    holdings: position.holdings,
    value: position.value,
    recentTrades: trades,
    orderbook,
  };
};

const getMyOrders = async (userId, status = null) => {
  const filter = { userId: new mongoose.Types.ObjectId(userId) };
  if (status) filter.status = status;

  const orders = await Order.find(filter)
    .populate("assetId", "basicInfo.assetName tokenEconomics")
    .sort({ createdAt: -1 })
    .lean();

  return orders.map((o) => ({
    _id: o._id,
    assetId: o.assetId?._id,
    assetName: o.assetId?.basicInfo?.assetName,
    side: o.side,
    orderType: o.orderType,
    tokenAmount: o.tokenAmount,
    filledAmount: o.filledAmount,
    remainingAmount: o.tokenAmount - o.filledAmount,
    pricePerToken: o.pricePerToken,
    status: o.status,
    createdAt: o.createdAt,
  }));
};

const cancelOrderFn = async (orderId, userId) => {
  const order = await Order.findOne({
    _id: orderId,
    userId: new mongoose.Types.ObjectId(userId),
  });
  if (!order) throw new Error("Order not found");
  if (order.status === ORDER_STATUS[2] || order.status === ORDER_STATUS[3]) {
    throw new Error("Order cannot be cancelled");
  }

  // Atomically flip status from open/partial → cancelled and zero out the order's hold counter.
  // Capturing the previous reservedTokens value lets us release exactly the residual amount,
  // so a fill landing concurrently never causes us to release more than was held.
  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: { $in: [ORDER_STATUS[0], ORDER_STATUS[1]] },
    },
    [
      {
        $set: {
          status: ORDER_STATUS[3],
          _residualReserved: { $ifNull: ["$reservedTokens", 0] },
          reservedTokens: 0,
        },
      },
    ],
    { new: true },
  );
  if (!updated) throw new Error("Order cannot be cancelled");

  if (
    updated.side === ORDER_SIDE.SELL &&
    Number(updated._residualReserved || 0) > 0
  ) {
    await portfolioService
      .releaseReservedTokens(
        updated.userId,
        updated.assetId,
        Number(updated._residualReserved),
      )
      .catch((err) => {
        console.warn("Cancel order: release reservation failed", err.message);
      });
  }

  // _residualReserved is a transient field used only during the atomic flip; clear it so it never
  // persists in the document on subsequent reads.
  await Order.updateOne(
    { _id: updated._id },
    { $unset: { _residualReserved: "" } },
  );

  return { message: "Order cancelled successfully" };
};

/**
 * Settles one fill between a sell and a buy: portfolio move, chain (if configured),
 * payment, trade record, and order fill updates.
 * Optional `context` avoids extra reads when price and wallets were loaded earlier.
 */
const executeMatch = async (
  sellOrder,
  buyOrder,
  amount,
  session,
  aggressorSide,
  context = {},
) => {
  const { spotPricePerToken = null, walletsByUserId = null } = context;

  // Step 1 — Normalize party ids and asset for downstream calls.
  const sellerId = sellOrder.userId.toString();
  const buyerId = buyOrder.userId.toString();
  const assetId = sellOrder.assetId;

  // Step 2 — Resolve execution price (market vs limit rules; optional preloaded spot for dual-market).
  let executionPricePerToken;
  const sellIsMarket = sellOrder.orderType === ORDER_TYPE.MARKET;
  const buyIsMarket = buyOrder.orderType === ORDER_TYPE.MARKET;

  if (sellIsMarket && buyIsMarket) {
    if (spotPricePerToken != null && Number.isFinite(spotPricePerToken)) {
      executionPricePerToken = spotPricePerToken;
    } else {
      const asset = await Asset.findById(assetId)
        .select("tokenEconomics")
        .lean();
      executionPricePerToken = asset?.tokenEconomics?.tokenPriceUSD ?? 0;
    }
  } else if (sellIsMarket) {
    executionPricePerToken = buyOrder.pricePerToken;
  } else if (buyIsMarket) {
    executionPricePerToken = sellOrder.pricePerToken;
  } else {
    executionPricePerToken = sellOrder.pricePerToken;
  }

  // Step 3 — Notional trade value and platform fee on this fill.
  const totalAmount = amount * executionPricePerToken;
  const feeAmount = totalAmount * FEE_PERCENT;

  // Step 4 — Move tokens seller → buyer AND reduce the seller's reservation atomically.
  await portfolioService.transferFromReserved(
    sellOrder.userId,
    buyOrder.userId,
    assetId,
    amount,
    session,
  );

  let txHash = null;
  let blockNumber = null;

  // Step 5 — Resolve wallet addresses (prefer preloaded map; otherwise load both users).
  let sellerWallet;
  let buyerWallet;
  if (walletsByUserId && typeof walletsByUserId === "object") {
    sellerWallet = walletsByUserId[sellerId] ?? null;
    buyerWallet = walletsByUserId[buyerId] ?? null;
  } else {
    const [seller, buyer] = await Promise.all([
      User.findById(sellOrder.userId).select("walletAddress").lean(),
      User.findById(buyOrder.userId).select("walletAddress").lean(),
    ]);
    sellerWallet = seller?.walletAddress;
    buyerWallet = buyer?.walletAddress;
  }

  // Step 6 — Optional on-chain token transfer (logged only on failure; DB already moved).
  if (sellerWallet && buyerWallet) {
    try {
      const apiResult = await blockchainService.transferTokens(
        assetId.toString(),
        sellerWallet,
        buyerWallet,
        amount,
      );
      if (apiResult?.success && apiResult?.txHash) {
        txHash = apiResult.txHash;
        blockNumber = apiResult.blockNumber ?? null;
      }
    } catch (err) {
      // Log but don't fail - DB transfer already committed
      console.warn(
        "Blockchain transfer failed (DB transfer succeeded):",
        err.message,
      );
    }
  }

  const opts = session ? { session } : {};
  // Step 7 — Persist the secondary trade row (audit + UI history).
  const transaction = await Transaction.create(
    [
      {
        assetId,
        fromUserId: sellerId,
        toUserId: buyerId,
        tokens: amount,
        tokenPrice: executionPricePerToken,
        totalAmount,
        feeAmount,
        type: "SECONDARY_TRADE",
        status: "CONFIRMED",
        aggressorSide: aggressorSide,
        txHash: txHash || undefined,
        blockNumber: blockNumber ?? undefined,
        sellOrderId: sellOrder._id,
        buyOrderId: buyOrder._id,
      },
    ],
    opts,
  );
  // Step 8 — Settle cash/crypto leg between wallets (business rules live in paymentService).
  await paymentService.processPayment(
    {
      userId: buyerId,
      assetId,
      ownerId: sellerId,
      tokenAmount: amount,
      pricePerToken: executionPricePerToken,
      amount: totalAmount,
      fromWallet: buyerWallet,
      toWallet: sellerWallet,
      hash: txHash,
    },
    totalAmount,
    PAYMENT_METHOD.CRYPTO_WALLET,
  );

  // Step 9 — Compute new filled amounts and terminal status for each leg.
  const newFilledSell = sellOrder.filledAmount + amount;
  const newFilledBuy = buyOrder.filledAmount + amount;

  // Step 10 — Update both orders in the book (filled qty + OPEN vs PARTIALLY_FILLED vs FILLED).
  //           For the sell order, also decrement reservedTokens by the matched amount so the order
  //           doc's residual hold matches Portfolio.reservedAmount.
  await Order.findByIdAndUpdate(
    sellOrder._id,
    {
      $set: {
        filledAmount: newFilledSell,
        status:
          newFilledSell >= sellOrder.tokenAmount
            ? ORDER_STATUS[2]
            : ORDER_STATUS[1],
      },
      $inc: { reservedTokens: -amount },
    },
    opts,
  );
  await Order.findByIdAndUpdate(
    buyOrder._id,
    {
      filledAmount: newFilledBuy,
      status:
        newFilledBuy >= buyOrder.tokenAmount
          ? ORDER_STATUS[2]
          : ORDER_STATUS[1],
    },
    opts,
  );

  // Step 11 — Return the created trade document to the caller (if needed upstream).
  return transaction[0];
};

/** Places a sell and matches against open buys; fills are applied in memory then written per fill. */
const runPlaceSellOrder = async (
  userId,
  assetId,
  tokenAmount,
  effectivePrice,
  orderType,
  session,
  spotPricePerToken = null,
) => {
  const opts = session ? { session } : {};
  // Step 1 — Insert the new sell order as OPEN with zero filled quantity and full token reservation.
  const order = await Order.create(
    [
      {
        userId,
        assetId,
        side: ORDER_SIDE.SELL,
        orderType,
        tokenAmount,
        filledAmount: 0,
        pricePerToken: effectivePrice,
        status: ORDER_STATUS[0],
        reservedTokens: tokenAmount,
      },
    ],
    opts,
  );

  const sellOrder = order[0];
  // Step 2 — Plain object snapshot of the sell (used when building each match without re-reading DB).
  const sellSnapshotBase =
    typeof sellOrder.toObject === "function"
      ? sellOrder.toObject()
      : { ...sellOrder };

  // Step 3 — Load all opposite-side (buy) orders that cross this sell, best bid first.
  const openStatuses = [ORDER_STATUS[0], ORDER_STATUS[1]];
  let buyOrdersQuery = Order.find({
    assetId: new mongoose.Types.ObjectId(assetId),
    side: ORDER_SIDE.BUY,
    status: { $in: openStatuses },
    pricePerToken: { $eq: effectivePrice },
    userId: { $ne: new mongoose.Types.ObjectId(userId) },
  }).sort({ pricePerToken: -1, createdAt: 1 });
  if (session) buyOrdersQuery = buyOrdersQuery.session(session);
  const buyOrders = await buyOrdersQuery.lean();

  // Step 4 — Load every wallet involved in possible fills (aggressor + each resting buyer) once.
  const userIdsNeedingWallets = new Set([String(userId)]);
  buyOrders.forEach((b) => userIdsNeedingWallets.add(String(b.userId)));
  const walletsByUserId = await fetchWalletsForUserIds([
    ...userIdsNeedingWallets,
  ]);

  // Step 5 — Bundle data passed into each executeMatch (spot + wallets) to skip redundant reads.
  const fillContext = {
    spotPricePerToken,
    walletsByUserId,
  };

  // Step 6 — Track cumulative filled amount per order id in memory (avoids findById inside the loop).
  const sellOrderIdStr = String(sellOrder._id);
  const filledByOrderId = new Map();
  filledByOrderId.set(sellOrderIdStr, sellOrder.filledAmount || 0);
  buyOrders.forEach((bo) => {
    filledByOrderId.set(String(bo._id), bo.filledAmount || 0);
  });

  // Step 7 — Walk resting buys until the new sell is fully filled or liquidity runs out.
  let remainingToFill = tokenAmount;
  for (const bo of buyOrders) {
    if (remainingToFill <= 0) break;

    const buyOrderIdStr = String(bo._id);
    const buyFilledSoFar = filledByOrderId.get(buyOrderIdStr) ?? 0;
    const buyRemaining = bo.tokenAmount - buyFilledSoFar;
    if (buyRemaining <= 0) continue;

    const sellFilledSoFar = filledByOrderId.get(sellOrderIdStr) ?? 0;
    const sellRemaining = sellOrder.tokenAmount - sellFilledSoFar;
    if (sellRemaining <= 0) break;

    const fillAmount = Math.min(remainingToFill, buyRemaining, sellRemaining);
    if (fillAmount <= 0) continue;

    // Step 7a — Build order views at current fill state for this match only.
    const buySnapshot = { ...bo, filledAmount: buyFilledSoFar };
    const sellSnapshot = {
      ...sellSnapshotBase,
      _id: sellOrder._id,
      filledAmount: sellFilledSoFar,
      userId: sellOrder.userId,
      assetId: sellOrder.assetId,
      tokenAmount: sellOrder.tokenAmount,
      pricePerToken: sellOrder.pricePerToken,
      orderType: sellOrder.orderType,
    };

    // Step 7b — Settle this slice (DB + side effects inside executeMatch).
    await executeMatch(
      sellSnapshot,
      buySnapshot,
      fillAmount,
      session,
      "SELL",
      fillContext,
    );

    // Step 7c — Advance in-memory fill counters for the next iteration.
    filledByOrderId.set(sellOrderIdStr, sellFilledSoFar + fillAmount);
    filledByOrderId.set(buyOrderIdStr, buyFilledSoFar + fillAmount);
    remainingToFill -= fillAmount;
  }

  return sellOrder._id;
};

// const updateSecondaryMarketCache = async (assetId) => {
//   const portfolio = await Portfolio.find({ assetId: assetId, tokenAmount: { $gt: 0 } }).lean();
//   const userIds = portfolio.map((p) => p.userId);
//   for (const userId of userIds) {
//   const updateCache = async (userId) => {
//     await client.set(`secondary_market:${userId}:${assetId}`, "true");
//   };
//   }
// };
// const updateSecondaryMarketCache = async (assetId) => {
//   const userIds = await Portfolio.distinct("userId", {
//     assetId,
//     tokenAmount: { $gt: 0 },
//   });

//   if (!userIds.length) return;

//   const pipeline = client.pipeline();

//   userIds.forEach((userId) => {
//     pipeline.set(
//       `secondary_market_asset:${userId}:${assetId}`,
//       "true",
//       "EX",
//       3600
//     );
//     pipeline.set(
//       `secondary_market_overview:${userId}`,
//       "true",
//       "EX",
//       3600
//     );
//   });

//   await pipeline.exec();
// };

const updateSecondaryMarketCache = async (assetId) => {
  // Step 1 — Find everyone still holding this asset (for cache invalidation flags).
  const userIds = await Portfolio.distinct("userId", {
    assetId,
    tokenAmount: { $gt: 0 },
  });

  if (!userIds.length) return;

  // Step 2 — Stamp Redis keys so dashboards can refresh (batched pipeline).
  const multi = client.multi();

  userIds.forEach((userId) => {
    multi.del(`secondary_market_asset:${userId}:${assetId}`);
    multi.del(`secondary_market_overview:${userId}`);
    // multi.setEx(
    //   `secondary_market_asset:${userId}:${assetId}`,
    //   3600,
    //   "true"
    // );
    // multi.setEx(
    //   `secondary_market_overview:${userId}`,
    //   3600,
    //   "true"
    // );
  });

  // Step 3 — Execute all cache key writes.
  await multi.exec();
};

const placeSellOrder = async (req) => {
  // Step 1 — Identify investor and ensure a payout/on-chain wallet exists.
  const userId = req.user.id;
  const walletAddress = await User.findById(userId)
    .select("walletAddress")
    .lean();
  if (!walletAddress?.walletAddress)
    throw new Error("Your wallet address is not configured");
  const { assetId, tokenAmount, pricePerToken, orderType } = req.body;

  // Step 2 — Limit orders require an explicit positive price.
  if (orderType === ORDER_TYPE.LIMIT) {
    if (pricePerToken <= 0) {
      throw new Error("Price per token must be greater than zero");
    }
  }

  // Step 3 — Load asset and enforce tradable status for secondary.
  const asset = await Asset.findById(assetId).lean();
  if (!asset) throw new Error("Asset not found");
  if (asset.status !== ASSET_VERIFICATION_STATUS[2]) {
    throw new Error("Asset is not available for trading");
  }

  // Step 4 — Friendly pre-check on free (non-reserved) balance; authoritative gate is reserveTokens below.
  const baseFreeBalance = await portfolioService.getFreeBalance(userId, assetId);
  const loanReserved = await loanService.getActiveLoanCollateral(userId, assetId);
  const actualFreeBalance = baseFreeBalance - loanReserved;

  if (actualFreeBalance < tokenAmount) {
    throw new Error("Insufficient free token balance (deducting active loan collaterals & staking)");
  }

  // Step 5 — Derive working price (market uses listing reference; limit uses user price).
  const effectivePrice =
    orderType === ORDER_TYPE.MARKET
      ? (asset?.tokenEconomics?.tokenPriceUSD ?? 0)
      : pricePerToken;

  // Step 6 — Pass listing price into matcher for dual-market fills without re-querying Asset each time.
  const spotPricePerToken = asset?.tokenEconomics?.tokenPriceUSD ?? null;

  // Step 7 — Atomically reserve seller's tokens BEFORE acquiring the order-book lock so concurrent
  //          placements race only on the Portfolio document (single-doc atomic update, race-safe).
  await portfolioService.reserveTokens(userId, assetId, tokenAmount);
  let reservationConsumed = false;

  // Step 8 — Take per-asset Redis lock, then run matching (see runPlaceSellOrder).
  const lockToken = await acquireOrderBookLock(assetId);
  try {
    if (USE_MONGODB_TRANSACTIONS) {
      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        const sellOrderId = await runPlaceSellOrder(
          userId,
          assetId,
          tokenAmount,
          effectivePrice,
          orderType,
          session,
          spotPricePerToken,
        );
        await session.commitTransaction();
        reservationConsumed = true;
        const updatedOrder = await Order.findById(sellOrderId)
          .populate("assetId", "basicInfo.assetName tokenEconomics")
          .lean();
        await updateSecondaryMarketCache(assetId);
        return {
          message: "Sell order placed successfully",
          data: updatedOrder,
        };
      } catch (err) {
        await session.abortTransaction();
        throw err;
      } finally {
        session.endSession();
      }
    } else {
      const sellOrderId = await runPlaceSellOrder(
        userId,
        assetId,
        tokenAmount,
        effectivePrice,
        orderType,
        null,
        spotPricePerToken,
      );
      reservationConsumed = true;
      const updatedOrder = await Order.findById(sellOrderId)
        .populate("assetId", "basicInfo.assetName tokenEconomics")
        .lean();
      await updateSecondaryMarketCache(assetId);
      return { message: "Sell order placed successfully", data: updatedOrder };
    }
  } catch (err) {
    if (!reservationConsumed) {
      await portfolioService
        .releaseReservedTokens(userId, assetId, tokenAmount)
        .catch(() => { });
    }
    throw err;
  } finally {
    await releaseOrderBookLock(assetId, lockToken);
  }
};

/** Places a buy and matches against open sells; seller token caps come from one portfolio read, then decay in memory. */
const runPlaceBuyOrder = async (
  userId,
  assetId,
  tokenAmount,
  effectivePrice,
  orderType,
  session,
  spotPricePerToken = null,
) => {
  const opts = session ? { session } : {};
  // Step 1 — Insert the new buy order as OPEN with zero filled quantity.
  const order = await Order.create(
    [
      {
        userId,
        assetId,
        side: ORDER_SIDE.BUY,
        orderType,
        tokenAmount,
        filledAmount: 0,
        pricePerToken: effectivePrice,
        status: ORDER_STATUS[0],
      },
    ],
    opts,
  );

  const buyOrder = order[0];
  // Step 2 — Plain snapshot of the aggressor buy for building each match without re-querying it.
  const buySnapshotBase =
    typeof buyOrder.toObject === "function"
      ? buyOrder.toObject()
      : { ...buyOrder };

  // Step 3 — Load resting sells that cross this buy, cheapest ask first.
  const openStatuses = [ORDER_STATUS[0], ORDER_STATUS[1]];
  let sellOrdersQuery = Order.find({
    assetId: new mongoose.Types.ObjectId(assetId),
    side: ORDER_SIDE.SELL,
    status: { $in: openStatuses },
    pricePerToken: { $eq: effectivePrice },
    userId: { $ne: new mongoose.Types.ObjectId(userId) },
  }).sort({ pricePerToken: 1, createdAt: 1 });
  if (session) sellOrdersQuery = sellOrdersQuery.session(session);
  const sellOrders = await sellOrdersQuery.lean();

  // Step 4 — Collect unique seller user ids from those resting sell orders.
  const sellerObjectIds = [
    ...new Set(sellOrders.map((so) => so.userId).map((id) => String(id))),
  ].map((id) => new mongoose.Types.ObjectId(id));

  // Step 5 — One portfolio query: current on-hand tokens per seller for this asset (caps each fill).
  let portfolioHoldings = [];
  if (sellerObjectIds.length) {
    let portfolioQuery = Portfolio.find({
      assetId: new mongoose.Types.ObjectId(assetId),
      userId: { $in: sellerObjectIds },
    })
      .select("userId tokenAmount")
      .lean();
    if (session) portfolioQuery = portfolioQuery.session(session);
    portfolioHoldings = await portfolioQuery;
  }
  // Step 6 — Mutable copy of seller balances (decremented in the loop as fills execute).
  const sellerTokensRemaining = new Map(
    portfolioHoldings.map((row) => [String(row.userId), row.tokenAmount ?? 0]),
  );

  // Step 7 — Load wallets for aggressor buyer + every resting seller once.
  const userIdsNeedingWallets = new Set([String(userId)]);
  sellOrders.forEach((s) => userIdsNeedingWallets.add(String(s.userId)));
  const walletsByUserId = await fetchWalletsForUserIds([
    ...userIdsNeedingWallets,
  ]);

  // Step 7a — Bundle listing price + wallets for each executeMatch (same shape as sell path).
  const fillContext = {
    spotPricePerToken,
    walletsByUserId,
  };

  // Step 8 — In-memory filled amounts per order id (buy + each sell row).
  const buyOrderIdStr = String(buyOrder._id);
  const filledByOrderId = new Map();
  filledByOrderId.set(buyOrderIdStr, buyOrder.filledAmount || 0);
  sellOrders.forEach((so) => {
    filledByOrderId.set(String(so._id), so.filledAmount || 0);
  });

  // Step 9 — Walk asks until the buy is filled or no more size at acceptable prices / seller inventory.
  let remainingToFill = tokenAmount;
  for (const so of sellOrders) {
    if (remainingToFill <= 0) break;

    const sellOrderIdStr = String(so._id);
    const sellFilledSoFar = filledByOrderId.get(sellOrderIdStr) ?? 0;
    const sellRemaining = so.tokenAmount - sellFilledSoFar;
    if (sellRemaining <= 0) continue;

    const sellerUserIdStr = String(so.userId);
    const tokensSellerCanStillMove =
      sellerTokensRemaining.get(sellerUserIdStr) ?? 0;

    const buyFilledSoFar = filledByOrderId.get(buyOrderIdStr) ?? 0;
    const buyRemaining = buyOrder.tokenAmount - buyFilledSoFar;
    if (buyRemaining <= 0) break;

    const fillAmount = Math.min(
      remainingToFill,
      sellRemaining,
      tokensSellerCanStillMove,
      buyRemaining,
    );
    if (fillAmount <= 0) continue;

    // Step 9a — Build order views at current fill state for this slice.
    const sellSnapshot = { ...so, filledAmount: sellFilledSoFar };
    const buySnapshot = {
      ...buySnapshotBase,
      _id: buyOrder._id,
      filledAmount: buyFilledSoFar,
      userId: buyOrder.userId,
      assetId: buyOrder.assetId,
      tokenAmount: buyOrder.tokenAmount,
      pricePerToken: buyOrder.pricePerToken,
      orderType: buyOrder.orderType,
    };

    // Step 9b — Settle this slice (same pipeline as sell aggressor, aggressorSide BUY).
    await executeMatch(
      sellSnapshot,
      buySnapshot,
      fillAmount,
      session,
      "BUY",
      fillContext,
    );

    // Step 9c — Advance fill counters and reduce remaining seller tokens in memory.
    filledByOrderId.set(sellOrderIdStr, sellFilledSoFar + fillAmount);
    filledByOrderId.set(buyOrderIdStr, buyFilledSoFar + fillAmount);
    sellerTokensRemaining.set(
      sellerUserIdStr,
      tokensSellerCanStillMove - fillAmount,
    );
    remainingToFill -= fillAmount;
  }

  return buyOrder._id;
};

const placeBuyOrder = async (req) => {
  // Step 1 — Identify investor and require wallet for settlement rails.
  const userId = req.user.id;
  const walletAddress = await User.findById(userId)
    .select("walletAddress")
    .lean();
  if (!walletAddress?.walletAddress)
    throw new Error("Your wallet address is not configured");

  const { assetId, tokenAmount, pricePerToken, orderType } = req.body;

  // Step 2 — Load asset and enforce tradable status.
  const asset = await Asset.findById(assetId).lean();
  if (!asset) throw new Error("Asset not found");
  if (asset.status !== ASSET_VERIFICATION_STATUS[2]) {
    throw new Error("Asset is not available for trading");
  }
  // Step 3 — Limit buys must include a positive limit price.
  if (orderType === ORDER_TYPE.LIMIT) {
    if (pricePerToken <= 0) {
      throw new Error("Price per token must be greater than zero");
    }
  }

  // Step 4 — Resolve effective price (market uses listing; limit uses user cap).
  const effectivePrice =
    orderType === ORDER_TYPE.MARKET
      ? (asset?.tokenEconomics?.tokenPriceUSD ?? 0)
      : pricePerToken;

  // Step 5 — Reject unusable prices before touching the book.
  if (effectivePrice <= 0) {
    throw new Error(
      orderType === ORDER_TYPE.MARKET
        ? "Market price not available for this asset"
        : "Price must be greater than zero",
    );
  }

  // Step 6 — Sanity-check notional size (guards NaN / zero qty).
  const totalValue = tokenAmount * effectivePrice;
  if (!Number.isFinite(totalValue) || totalValue <= 0) {
    throw new Error("Invalid order amount");
  }

  // Step 7 — Preload listing price for dual-market executeMatch fast path.
  const spotPricePerToken = asset?.tokenEconomics?.tokenPriceUSD ?? null;

  // Step 8 — Serialize matching on this asset via Redis lock.
  const lockToken = await acquireOrderBookLock(assetId);
  try {
    if (USE_MONGODB_TRANSACTIONS) {
      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        // Step 9 — Run buy placement + match inside Mongo transaction when enabled.
        const buyOrderId = await runPlaceBuyOrder(
          userId,
          assetId,
          tokenAmount,
          effectivePrice,
          orderType,
          session,
          spotPricePerToken,
        );
        await session.commitTransaction();
        // Step 10 — Reload order with asset for API payload.
        const updatedOrder = await Order.findById(buyOrderId)
          .populate("assetId", "basicInfo.assetName tokenEconomics")
          .lean();
        // Step 11 — Invalidate cached market views for holders of this asset.
        await updateSecondaryMarketCache(assetId);
        return { message: "Buy order placed successfully", data: updatedOrder };
      } catch (err) {
        await session.abortTransaction();
        throw err;
      } finally {
        session.endSession();
      }
    } else {
      // Step 9 (no txn) — Place buy and match without Mongo multi-document transaction.
      const buyOrderId = await runPlaceBuyOrder(
        userId,
        assetId,
        tokenAmount,
        effectivePrice,
        orderType,
        null,
        spotPricePerToken,
      );
      // Step 10 (no txn) — Reload order with asset for API payload.
      const updatedOrder = await Order.findById(buyOrderId)
        .populate("assetId", "basicInfo.assetName tokenEconomics")
        .lean();
      // Step 11 (no txn) — Invalidate cached market views for holders of this asset.
      await updateSecondaryMarketCache(assetId);
      return { message: "Buy order placed successfully", data: updatedOrder };
    }
  } finally {
    // Step 12 — Always release Redis lock after success or failure.
    await releaseOrderBookLock(assetId, lockToken);
  }
};

module.exports = {
  getOrderbook,
  getRecentTrades,
  getMarketOverview,
  getTradableAssets,
  getAssetStatistics,
  getAssetDetail,
  getUserPosition,
  getMyOrders,
  cancelOrder: cancelOrderFn,
  placeSellOrder,
  placeBuyOrder,
};
