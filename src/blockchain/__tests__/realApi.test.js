jest.mock("../../models/Asset", () => ({
  findById: jest.fn(),
}));

jest.mock("../contractService", () => ({
  getProvider: jest.fn(),
  getTokenContract: jest.fn(),
  getPlatformWalletAddress: jest.fn(),
  parseContractError: jest.fn((err) => err.message || "Unknown error"),
}));

jest.mock("../identityService", () => ({
  ensureIdentityRegistered: jest.fn().mockResolvedValue({ registered: true, txHash: null }),
}));

jest.mock("../dummyApi", () => ({
  transferPayout: jest.fn().mockResolvedValue({
    success: true,
    txHash: "0xpayout_dummy",
    blockNumber: 999,
    status: "CONFIRMED",
  }),
}));

const Asset = require("../../models/Asset");
const {
  getProvider,
  getTokenContract,
  getPlatformWalletAddress,
  parseContractError,
} = require("../contractService");
const { ensureIdentityRegistered } = require("../identityService");
const dummyApi = require("../dummyApi");
const realApi = require("../realApi");

describe("realApi", () => {
  let mockToken;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});

    mockToken = {
      transfer: jest.fn(),
      forcedTransfer: jest.fn(),
      balanceOf: jest.fn(),
    };
    getTokenContract.mockReturnValue(mockToken);
    getPlatformWalletAddress.mockReturnValue("0xPlatformWallet");
  });

  afterEach(() => {
    console.warn.mockRestore();
    console.error.mockRestore();
  });

  describe("transferTokens", () => {
    const mockReceipt = { hash: "0xTxHash123", blockNumber: 42n };

    it("should return NO_CONTRACT if asset has no smart contract", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({ deployment: {} }),
      });

      const result = await realApi.transferTokens("assetId", null, "0xTo", 100);

      expect(result).toEqual({
        success: false,
        txHash: null,
        blockNumber: null,
        status: "NO_CONTRACT",
      });
    });

    it("should return NO_CONTRACT if asset not found", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(null),
      });

      const result = await realApi.transferTokens("assetId", null, "0xTo", 100);

      expect(result).toEqual({
        success: false,
        txHash: null,
        blockNumber: null,
        status: "NO_CONTRACT",
      });
    });

    it("should use token.transfer() for primary purchase (fromWallet = null)", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.transfer.mockResolvedValue({
        wait: jest.fn().mockResolvedValue(mockReceipt),
      });

      const result = await realApi.transferTokens("assetId", null, "0xBuyer", 50);

      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xBuyer", 0);
      expect(mockToken.transfer).toHaveBeenCalledWith("0xBuyer", 50);
      expect(mockToken.forcedTransfer).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: true,
        txHash: "0xTxHash123",
        blockNumber: 42,
        status: "CONFIRMED",
      });
    });

    it("should use token.transfer() when fromWallet is platform wallet", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.transfer.mockResolvedValue({
        wait: jest.fn().mockResolvedValue(mockReceipt),
      });

      const result = await realApi.transferTokens(
        "assetId",
        "0xplatformwallet", // lowercase to test case-insensitive comparison
        "0xBuyer",
        50
      );

      expect(mockToken.transfer).toHaveBeenCalledWith("0xBuyer", 50);
      expect(mockToken.forcedTransfer).not.toHaveBeenCalled();
    });

    it("should use token.forcedTransfer() for secondary trades", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.forcedTransfer.mockResolvedValue({
        wait: jest.fn().mockResolvedValue(mockReceipt),
      });

      const result = await realApi.transferTokens(
        "assetId",
        "0xSeller",
        "0xBuyer",
        25
      );

      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xBuyer", 0);
      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xSeller", 0);
      expect(mockToken.forcedTransfer).toHaveBeenCalledWith("0xSeller", "0xBuyer", 25);
      expect(result.success).toBe(true);
    });

    it("should return FAILED status on contract error", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.transfer.mockRejectedValue(new Error("Insufficient tokens"));
      parseContractError.mockReturnValue("Insufficient tokens");

      const result = await realApi.transferTokens("assetId", null, "0xBuyer", 9999);

      expect(result).toEqual({
        success: false,
        txHash: null,
        blockNumber: null,
        status: "FAILED",
        error: "Insufficient tokens",
      });
    });
  });

  describe("getBalance", () => {
    it("should return on-chain balance for a deployed asset", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.balanceOf.mockResolvedValue(500n);

      const result = await realApi.getBalance("0xWallet", "assetId");

      expect(result).toEqual({
        walletAddress: "0xWallet",
        assetId: "assetId",
        balance: 500,
      });
    });

    it("should return 0 balance if asset has no contract", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({ deployment: {} }),
      });

      const result = await realApi.getBalance("0xWallet", "assetId");
      expect(result.balance).toBe(0);
    });

    it("should return 0 balance on error", async () => {
      Asset.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({
          deployment: { smartContract: "0xTokenAddr" },
        }),
      });
      mockToken.balanceOf.mockRejectedValue(new Error("network error"));
      parseContractError.mockReturnValue("network error");

      const result = await realApi.getBalance("0xWallet", "assetId");
      expect(result.balance).toBe(0);
    });
  });

  describe("getTransactionStatus", () => {
    let mockProvider;

    beforeEach(() => {
      mockProvider = {
        getTransactionReceipt: jest.fn(),
        getBlock: jest.fn(),
      };
      getProvider.mockReturnValue(mockProvider);
    });

    it("should return PENDING if no receipt found", async () => {
      mockProvider.getTransactionReceipt.mockResolvedValue(null);

      const result = await realApi.getTransactionStatus("0xTxHash");

      expect(result).toEqual({
        txHash: "0xTxHash",
        status: "PENDING",
        blockNumber: null,
        confirmedAt: null,
      });
    });

    it("should return CONFIRMED for successful transaction", async () => {
      mockProvider.getTransactionReceipt.mockResolvedValue({
        status: 1,
        blockNumber: 100n,
      });
      mockProvider.getBlock.mockResolvedValue({
        timestamp: 1700000000,
      });

      const result = await realApi.getTransactionStatus("0xTxHash");

      expect(result.txHash).toBe("0xTxHash");
      expect(result.status).toBe("CONFIRMED");
      expect(result.blockNumber).toBe(100);
      expect(result.confirmedAt).toBeDefined();
    });

    it("should return FAILED for reverted transaction", async () => {
      mockProvider.getTransactionReceipt.mockResolvedValue({
        status: 0,
        blockNumber: 101n,
      });
      mockProvider.getBlock.mockResolvedValue({
        timestamp: 1700000000,
      });

      const result = await realApi.getTransactionStatus("0xTxHash");
      expect(result.status).toBe("FAILED");
    });

    it("should handle missing block gracefully", async () => {
      mockProvider.getTransactionReceipt.mockResolvedValue({
        status: 1,
        blockNumber: 100n,
      });
      mockProvider.getBlock.mockResolvedValue(null);

      const result = await realApi.getTransactionStatus("0xTxHash");
      expect(result.status).toBe("CONFIRMED");
      expect(result.confirmedAt).toBeDefined(); // falls back to new Date()
    });

    it("should return UNKNOWN on error", async () => {
      mockProvider.getTransactionReceipt.mockRejectedValue(new Error("RPC down"));
      parseContractError.mockReturnValue("RPC down");

      const result = await realApi.getTransactionStatus("0xTxHash");

      expect(result).toEqual({
        txHash: "0xTxHash",
        status: "UNKNOWN",
        blockNumber: null,
        confirmedAt: null,
      });
    });
  });

  describe("transferPayout", () => {
    it("should delegate to dummyApi (placeholder)", async () => {
      const result = await realApi.transferPayout("0xWallet", 1000, "SAR", "payout");

      expect(result).toEqual({
        success: true,
        txHash: "0xpayout_dummy",
        blockNumber: 999,
        status: "CONFIRMED",
      });
    });
  });
});
