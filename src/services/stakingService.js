const mongoose = require("mongoose");
const StakingPool = require("../models/StakingPool");
const StakingPosition = require("../models/StakingPosition");
const Asset = require("../models/Asset");
const Portfolio = require("../models/Portfolio");
const User = require("../models/User");
const Transaction = require("../models/Transaction");
const portfolioService = require("./portfolioService");
const paymentService = require("./paymentService");
const loanService = require('./loanService');

const createStakingPool = async (ownerId, poolData) => {
    const { assetId, poolName, annualYield, lockPeriod, minStake, targetStakeAmount, benefits } = poolData;

    if (!assetId || !poolName || annualYield === undefined || !lockPeriod || minStake === undefined || targetStakeAmount === undefined) {
        throw new Error("Missing required staking pool fields");
    }

    const asset = await Asset.findById(assetId);
    if (!asset) {
        throw new Error("Asset not found");
    }

    if (asset.createdBy.toString() !== ownerId.toString()) {
        throw new Error("You do not own this asset");
    }

    if (annualYield < 0 || lockPeriod < 1 || minStake < 0) {
        throw new Error("Invalid staking pool parameters");
    }

    const pool = await StakingPool.create({
        assetId,
        assetCategory: asset.assetCategory, // Duplicate category for direct query filtering
        ownerId,
        poolName,
        annualYield,
        lockPeriod,
        minStake,
        targetStakeAmount,
        benefits: benefits || [],
        status: "pending",
    });

    return pool;
};

const approveStakingPool = async (poolId) => {
    const pool = await StakingPool.findByIdAndUpdate(
        poolId,
        { status: "approved", rejectionReason: null },
        { new: true }
    );
    if (!pool) {
        throw new Error("Staking pool not found");
    }
    return pool;
};

const rejectStakingPool = async (poolId, rejectionReason) => {
    if (!rejectionReason) {
        throw new Error("Rejection reason is required");
    }
    const pool = await StakingPool.findByIdAndUpdate(
        poolId,
        { status: "rejected", rejectionReason },
        { new: true }
    );
    if (!pool) {
        throw new Error("Staking pool not found");
    }
    return pool;
};

const stakeInPool = async (investorId, poolId, amountInSAR) => {
    const pool = await StakingPool.findById(poolId);
    if (!pool) {
        throw new Error("Staking pool not found");
    }

    if (pool.status !== "approved") {
        throw new Error("Staking pool is not approved for staking");
    }

    if (pool.targetStakeAmount <= pool.totalStaked) {
        throw new Error("Staking pool is full");
    }

    if (amountInSAR < pool.minStake) {
        throw new Error(`Minimum stake amount is SAR ${pool.minStake}`);
    }

    if (pool.targetStakeAmount && (pool.totalStaked + amountInSAR) > pool.targetStakeAmount) {
        throw new Error(`Staking would exceed target stake amount of SAR ${pool.targetStakeAmount}`);
    }

    // Check if investor has invested in the corresponding asset (holds portfolio tokens)
    const portfolio = await Portfolio.findOne({
        userId: investorId,
        assetId: pool.assetId,
    });

    if (!portfolio || portfolio.tokenAmount <= 0) {
        throw new Error("You must have invested in this asset to stake in this pool");
    }

    // Get asset price to convert SAR to tokens
    const asset = await Asset.findById(pool.assetId);
    if (!asset) {
        throw new Error("Asset not found");
    }

    const pricePerToken = asset.tokenEconomics?.tokenPriceUSD || 1;
    const stakedTokens = amountInSAR / pricePerToken;

    const baseFreeBalance = await portfolioService.getFreeBalance(investorId, pool.assetId);

    // Check for active loan collaterals
    const loanReserved = await loanService.getActiveLoanCollateral(investorId, pool.assetId);
    const freeBalance = baseFreeBalance - loanReserved;

    if (freeBalance < stakedTokens) {
        throw new Error(`Insufficient free tokens. You have ${freeBalance} available (deducting active loans & staking) but need ${stakedTokens} tokens.`);
    }

    // Atomically lock portfolio tokens
    await portfolioService.reserveTokens(investorId, pool.assetId, stakedTokens);

    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + pool.lockPeriod);

    const position = await StakingPosition.create({
        userId: investorId,
        poolId,
        assetId: pool.assetId,
        stakedAmount: stakedTokens,
        amountPaid: amountInSAR,
        startDate,
        endDate,
        status: "active",
    });

    // Calculate unique participants count
    const participants = await StakingPosition.distinct("userId", { poolId });

    pool.totalStaked += amountInSAR;
    pool.participantsCount = participants.length;
    await pool.save();

    return position;
};

const mapPoolCategory = (pool) => {
    if (!pool) return pool;
    const p = pool.toObject ? pool.toObject() : pool;
    if (p.assetId) {
        const catName = p.assetId.assetCategory?.name ||
            (p.assetId.assetCategory && typeof p.assetId.assetCategory === "object" ? p.assetId.assetCategory.name : null) ||
            "-";
        p.category = catName;
        p.assetId.category = catName;
    }

    // Add pool utilization
    if (p.targetStakeAmount) {
        const utilization = (p.totalStaked / p.targetStakeAmount) * 100;
        p.poolUtilization = Math.min(100, Math.round(utilization * 100) / 100);
    } else {
        p.poolUtilization = 0;
    }

    return p;
};

// Helper to fetch participants' firstName and lastName for a pool
const getPoolParticipants = async (poolId) => {
    const positions = await StakingPosition.find({ poolId })
        .populate({ path: 'userId', select: 'firstName lastName' })
        .lean();
    // Map to simple objects, filter out missing user info
    return positions
        .filter(p => p.userId)
        .map(p => ({ firstName: p.userId.firstName, lastName: p.userId.lastName }));
};

const getActiveStakingPools = async (filters = {}, investorId = null) => {
    let poolQuery = { status: "approved" };

    if (filters.category) {
        poolQuery.assetCategory = filters.category;
    }

    if (investorId) {
        const portfolios = await Portfolio.find({ userId: investorId, tokenAmount: { $gt: 0 } }).select('assetId');
        const investedAssetIds = portfolios.map(p => p.assetId);
        poolQuery.assetId = { $in: investedAssetIds };
    }

    const pools = await StakingPool.find(poolQuery)
        .sort({ createdAt: -1 })
        .populate({
            path: "assetId",
            select: "basicInfo tokenEconomics assetCategory",
            populate: { path: "assetCategory", select: "name" },
        })
        .lean();
    // Enrich each pool with participants
    const enriched = await Promise.all(
        pools.map(async (pool) => {
            const participants = await getPoolParticipants(pool._id);
            return { ...pool, participants };
        })
    );
    return enriched.map(mapPoolCategory);
};

const getOwnerStakingPools = async (ownerId) => {
    const pools = await StakingPool.find({ ownerId })
        .sort({ createdAt: -1 })
        .populate({
            path: "assetId",
            select: "basicInfo tokenEconomics assetCategory",
            populate: { path: "assetCategory", select: "name" },
        })
        .lean();
    const enriched = await Promise.all(
        pools.map(async (pool) => {
            const participants = await getPoolParticipants(pool._id);
            return { ...pool, participants };
        })
    );
    return enriched.map(mapPoolCategory);
};

const getAllStakingPools = async (filters = {}) => {
    let poolQuery = {};
    if (filters.status) {
        poolQuery.status = filters.status;
    }

    if (filters.category) {
        poolQuery.assetCategory = filters.category;
    }

    const pools = await StakingPool.find(poolQuery)
        .sort({ createdAt: -1 })
        .populate({
            path: "assetId",
            select: "basicInfo tokenEconomics assetCategory",
            populate: { path: "assetCategory", select: "name" },
        })
        .lean();
    const enriched = await Promise.all(
        pools.map(async (pool) => {
            const participants = await getPoolParticipants(pool._id);
            return { ...pool, participants };
        })
    );
    return enriched.map(mapPoolCategory);
};


const getMyStakings = async (investorId) => {
    const stakings = await StakingPosition.find({ userId: investorId })
        .populate({
            path: "poolId",
            populate: {
                path: "assetId",
                select: "basicInfo tokenEconomics assetCategory",
                populate: { path: "assetCategory", select: "name" },
            },
        })
        .lean();
    return stakings.map(s => {
        if (s.poolId) {
            s.poolId = mapPoolCategory(s.poolId);
        }

        // Add lock period progress
        if (s.startDate && s.endDate) {
            const now = new Date();
            const start = new Date(s.startDate);
            const end = new Date(s.endDate);
            const total = end.getTime() - start.getTime();

            if (total <= 0) {
                s.lockPeriodProgress = 100;
                s.unlockIn = 0;
            } else if (now >= end) {
                s.lockPeriodProgress = 100;
                s.unlockIn = 0;
            } else if (now <= start) {
                s.lockPeriodProgress = 0;
                const diffTime = end.getTime() - now.getTime();
                s.unlockIn = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            } else {
                const passed = now.getTime() - start.getTime();
                s.lockPeriodProgress = Math.round((passed / total) * 100);

                const remaining = end.getTime() - now.getTime();
                s.unlockIn = Math.ceil(remaining / (1000 * 60 * 60 * 24));
            }
        }

        return s;
    });
};

const processDueStakings = async () => {
    const today = new Date();

    // Find active or failed mature stakings
    const activeStakings = await StakingPosition.find({
        status: { $in: ["active", "failed"] },
        endDate: { $lte: today },
    });

    let processedCount = 0;

    for (const pos of activeStakings) {
        try {
            const pool = await StakingPool.findById(pos.poolId);
            if (!pool) continue;

            // 2. Calculate annual yield reward
            // formula: amountPaid * (annualYield / 100) * (lockPeriod / 365)
            const reward = pos.amountPaid * (pool.annualYield / 100) * (pool.lockPeriod / 365.0);

            // 3. Set reward amount
            pos.rewardAmount = Math.round(reward * 100) / 100;

            // 4. Transfer reward via Crypto Payment using paymentService
            const owner = await User.findById(pool.ownerId);
            const investor = await User.findById(pos.userId);

            if (owner && owner.walletAddress && investor && investor.walletAddress) {
                const investmentMock = {
                    assetId: pos.assetId,
                    fromWallet: owner.walletAddress,
                    toWallet: investor.walletAddress,
                    amount: pos.rewardAmount,
                    userId: pos.userId,
                    stakingPoolId: pool._id,
                };

                const cryptoResult = await paymentService.processCryptoPayment(investmentMock, pos.rewardAmount);
                if (!cryptoResult.success) {
                    console.error(`Crypto payment failed for staking pos ${pos._id}: ${cryptoResult.message}`);
                    pos.status = "failed";
                } else {
                    pos.status = "completed";
                    if (cryptoResult.data && cryptoResult.data.paymentId) {
                        pos.paymentId = cryptoResult.data.paymentId;
                    }

                    // 1. Release reserved tokens ONLY on successful payment
                    await portfolioService.releaseReservedTokens(pos.userId, pos.assetId, pos.stakedAmount);
                }
            } else {
                console.error(`Missing wallet for owner or investor in staking pos ${pos._id}`);
                pos.status = "failed";
            }

            await pos.save();



            processedCount++;
        } catch (err) {
            console.error(`Error processing staking position ${pos._id}:`, err.message);
        }
    }

    return { processed: processedCount };
};

module.exports = {
    createStakingPool,
    approveStakingPool,
    rejectStakingPool,
    stakeInPool,
    getActiveStakingPools,
    getOwnerStakingPools,
    getAllStakingPools,
    getMyStakings,
    processDueStakings,
};
