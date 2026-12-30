const stakingService = require("../../services/stakingService");
const StakingPool = require("../../models/StakingPool");
const StakingPosition = require("../../models/StakingPosition");
const Asset = require("../../models/Asset");
const Portfolio = require("../../models/Portfolio");
const User = require("../../models/User");
const Transaction = require("../../models/Transaction");
const portfolioService = require("../../services/portfolioService");

jest.mock("../../models/StakingPool");
jest.mock("../../models/StakingPosition");
jest.mock("../../models/Asset");
jest.mock("../../models/Portfolio");
jest.mock("../../models/User");
jest.mock("../../models/Transaction");
jest.mock("../../services/portfolioService");

describe("stakingService", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe("createStakingPool", () => {
        it("should successfully create a staking pool", async () => {
            const ownerId = "owner123";
            const poolData = {
                assetId: "asset123",
                poolName: "Test Pool",
                annualYield: 15,
                lockPeriod: 90,
                minStake: 5000,
                benefits: ["Priority"],
            };

            Asset.findById.mockResolvedValue({
                _id: "asset123",
                createdBy: "owner123",
            });

            StakingPool.create.mockResolvedValue({
                _id: "pool123",
                ...poolData,
                status: "pending",
            });

            const result = await stakingService.createStakingPool(ownerId, poolData);

            expect(Asset.findById).toHaveBeenCalledWith("asset123");
            expect(StakingPool.create).toHaveBeenCalledWith(expect.objectContaining({
                assetId: "asset123",
                ownerId: "owner123",
                poolName: "Test Pool",
                status: "pending",
            }));
            expect(result.status).toBe("pending");
        });

        it("should throw error if user does not own the asset", async () => {
            const ownerId = "owner123";
            const poolData = {
                assetId: "asset123",
                poolName: "Test Pool",
                annualYield: 15,
                lockPeriod: 90,
                minStake: 5000,
            };

            Asset.findById.mockResolvedValue({
                _id: "asset123",
                createdBy: "anotherOwner",
            });

            await expect(stakingService.createStakingPool(ownerId, poolData))
                .rejects.toThrow("You do not own this asset");
        });
    });

    describe("approveStakingPool", () => {
        it("should approve the staking pool", async () => {
            const poolId = "pool123";
            StakingPool.findByIdAndUpdate.mockResolvedValue({
                _id: poolId,
                status: "approved",
            });

            const result = await stakingService.approveStakingPool(poolId);

            expect(StakingPool.findByIdAndUpdate).toHaveBeenCalledWith(
                poolId,
                { status: "approved", rejectionReason: null },
                { new: true }
            );
            expect(result.status).toBe("approved");
        });
    });

    describe("rejectStakingPool", () => {
        it("should reject the staking pool with a reason", async () => {
            const poolId = "pool123";
            const reason = "Yield is too high";
            StakingPool.findByIdAndUpdate.mockResolvedValue({
                _id: poolId,
                status: "rejected",
                rejectionReason: reason,
            });

            const result = await stakingService.rejectStakingPool(poolId, reason);

            expect(StakingPool.findByIdAndUpdate).toHaveBeenCalledWith(
                poolId,
                { status: "rejected", rejectionReason: reason },
                { new: true }
            );
            expect(result.status).toBe("rejected");
        });
    });

    describe("stakeInPool", () => {
        it("should allow investor to stake in an approved pool", async () => {
            const investorId = "user123";
            const poolId = "pool123";
            const amountInSAR = 10000;

            StakingPool.findById.mockResolvedValue({
                _id: poolId,
                assetId: "asset123",
                status: "approved",
                minStake: 5000,
                totalStaked: 50000,
                participantsCount: 2,
                save: jest.fn(),
            });

            Portfolio.findOne.mockResolvedValue({
                userId: investorId,
                assetId: "asset123",
                tokenAmount: 20000,
            });

            Asset.findById.mockResolvedValue({
                _id: "asset123",
                tokenEconomics: { tokenPriceUSD: 2 },
            });

            portfolioService.getFreeBalance.mockResolvedValue(15000);
            portfolioService.reserveTokens.mockResolvedValue(true);
            StakingPosition.distinct.mockResolvedValue([investorId, "otherUser"]);

            StakingPosition.create.mockResolvedValue({
                _id: "pos123",
                userId: investorId,
                poolId,
                stakedAmount: 5000,
                amountPaid: amountInSAR,
            });

            const result = await stakingService.stakeInPool(investorId, poolId, amountInSAR);

            expect(portfolioService.reserveTokens).toHaveBeenCalledWith(investorId, "asset123", 5000);
            expect(StakingPosition.create).toHaveBeenCalled();
            expect(result.amountPaid).toBe(amountInSAR);
        });

        it("should reject if investment is below minStake", async () => {
            StakingPool.findById.mockResolvedValue({
                status: "approved",
                minStake: 5000,
            });

            await expect(stakingService.stakeInPool("userId", "poolId", 4000))
                .rejects.toThrow("Minimum stake amount is SAR 5000");
        });
    });

    describe("processDueStakings", () => {
        it("should process matured stakings and distribute rewards", async () => {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);

            const mockPosition = {
                _id: "pos123",
                userId: "user123",
                poolId: "pool123",
                assetId: "asset123",
                stakedAmount: 5000,
                amountPaid: 10000,
                status: "active",
                endDate: new Date(),
                save: jest.fn(),
            };

            StakingPosition.find.mockResolvedValue([mockPosition]);
            StakingPool.findById.mockResolvedValue({
                _id: "pool123",
                annualYield: 10,
                lockPeriod: 365,
                ownerId: "owner123",
            });

            portfolioService.releaseReservedTokens.mockResolvedValue(true);
            User.findByIdAndUpdate.mockResolvedValue({});
            Transaction.create.mockResolvedValue({});

            const result = await stakingService.processDueStakings();

            expect(portfolioService.releaseReservedTokens).toHaveBeenCalledWith("user123", "asset123", 5000);
            // yield: 10000 * (10 / 100) * (365 / 365) = 1000
            expect(mockPosition.rewardAmount).toBe(1000);
            expect(mockPosition.status).toBe("completed");
            expect(User.findByIdAndUpdate).toHaveBeenCalledWith("user123", {
                $inc: { walletBalance: 1000 },
            });
            expect(Transaction.create).toHaveBeenCalledWith(expect.objectContaining({
                type: "DIVIDEND_PAYOUT",
                totalAmount: 1000,
            }));
            expect(result.processed).toBe(1);
        });
    });

    describe("getOwnerStakingPools", () => {
        it("should return owner's staking pools with category mapped", async () => {
            const ownerId = "owner123";
            const mockPools = [
                {
                    _id: "pool1",
                    ownerId,
                    assetId: {
                        basicInfo: { assetName: "Test Asset" },
                        assetCategory: { name: "Real Estate" }
                    }
                }
            ];

            StakingPool.find.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    lean: jest.fn().mockResolvedValue(mockPools),
                }),
            });

            const result = await stakingService.getOwnerStakingPools(ownerId);
            expect(result[0].category).toBe("Real Estate");
            expect(result[0].assetId.category).toBe("Real Estate");
        });
    });

    describe("getAllStakingPools", () => {
        it("should return all pools matching status filter with category mapped", async () => {
            const mockPools = [
                {
                    _id: "pool1",
                    status: "pending",
                    assetId: {
                        basicInfo: { assetName: "Test Asset 2" },
                        assetCategory: { name: "Commodity" }
                    }
                }
            ];

            StakingPool.find.mockReturnValue({
                populate: jest.fn().mockReturnValue({
                    lean: jest.fn().mockResolvedValue(mockPools),
                }),
            });

            const result = await stakingService.getAllStakingPools({ status: "pending" });
            expect(result[0].category).toBe("Commodity");
            expect(result[0].assetId.category).toBe("Commodity");
            expect(StakingPool.find).toHaveBeenCalledWith({ status: "pending" });
        });
    });
});

