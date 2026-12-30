jest.mock("../../models/Asset", () => ({
  findById: jest.fn(),
}));

jest.mock("../contractService", () => ({
  getTokenContract: jest.fn(),
  getPlatformWalletAddress: jest.fn().mockReturnValue("0xPlatformWallet"),
  parseContractError: jest.fn((err) => err.message || "Unknown error"),
}));

jest.mock("../identityService", () => ({
  ensureIdentityRegistered: jest.fn().mockResolvedValue({ registered: true, txHash: null }),
}));

const Asset = require("../../models/Asset");
const { getTokenContract, getPlatformWalletAddress } = require("../contractService");
const { ensureIdentityRegistered } = require("../identityService");
const tokenService = require("../tokenService");

// ── Helpers ─────────────────────────────────────────────────────────────

const mockReceipt = { hash: "0xTxHash", blockNumber: 99n };
const mockTx = { wait: jest.fn().mockResolvedValue(mockReceipt) };

const setupAsset = (hasContract = true) => {
  const asset = {
    deployment: hasContract ? { smartContract: "0xTokenAddr" } : {},
    tokenEconomics: { totalSupply: 10000, ticker: "RWA" },
    basicInfo: { assetName: "Test Asset" },
  };
  Asset.findById.mockReturnValue({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(hasContract ? asset : null),
  });
  return asset;
};

const setupAssetNoContract = () => {
  Asset.findById.mockReturnValue({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue({
      deployment: {},
      tokenEconomics: {},
      basicInfo: {},
    }),
  });
};

let mockToken;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});

  mockToken = {
    name: jest.fn().mockResolvedValue("Test Token"),
    symbol: jest.fn().mockResolvedValue("TT"),
    totalSupply: jest.fn().mockResolvedValue(10000n),
    paused: jest.fn().mockResolvedValue(false),
    decimals: jest.fn().mockResolvedValue(0n),
    balanceOf: jest.fn().mockResolvedValue(8000n),
    getFrozenTokens: jest.fn().mockResolvedValue(0n),
    isFrozen: jest.fn().mockResolvedValue(false),
    mint: jest.fn().mockResolvedValue(mockTx),
    burn: jest.fn().mockResolvedValue(mockTx),
    transfer: jest.fn().mockResolvedValue(mockTx),
    forcedTransfer: jest.fn().mockResolvedValue(mockTx),
    setAddressFrozen: jest.fn().mockResolvedValue(mockTx),
    freezePartialTokens: jest.fn().mockResolvedValue(mockTx),
    unfreezePartialTokens: jest.fn().mockResolvedValue(mockTx),
    pause: jest.fn().mockResolvedValue(mockTx),
    unpause: jest.fn().mockResolvedValue(mockTx),
    updatePropertyValuation: jest.fn().mockResolvedValue(mockTx),
    recoveryAddress: jest.fn().mockResolvedValue(mockTx),
    propertyMetadata: jest.fn().mockResolvedValue([
      "123 Main St", 1000000n, 10000n, "ipfs://QmHash", "0xOwner", 1700000000n, true,
    ]),
  };
  getTokenContract.mockReturnValue(mockToken);
});

afterEach(() => {
  console.log.mockRestore();
  console.error.mockRestore();
});

// ── getTokenForAsset (tested indirectly) ────────────────────────────────

describe("tokenService - asset lookup", () => {
  it("should throw if asset not found", async () => {
    Asset.findById.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null),
    });

    await expect(tokenService.getTokenInfo("badId")).rejects.toThrow("Asset not found");
  });

  it("should throw if asset has no deployed contract", async () => {
    setupAssetNoContract();

    await expect(tokenService.getTokenInfo("assetId")).rejects.toThrow(
      "Asset does not have a deployed token contract"
    );
  });
});

// ── getTokenInfo ────────────────────────────────────────────────────────

describe("tokenService.getTokenInfo", () => {
  it("should return full token info from on-chain data", async () => {
    setupAsset();

    const result = await tokenService.getTokenInfo("assetId");

    expect(result).toEqual({
      assetId: "assetId",
      tokenAddress: "0xTokenAddr",
      name: "Test Token",
      symbol: "TT",
      decimals: 0,
      totalSupply: 10000,
      treasuryBalance: 8000,
      circulatingSupply: 2000,
      paused: false,
    });
    expect(mockToken.name).toHaveBeenCalled();
    expect(mockToken.symbol).toHaveBeenCalled();
    expect(mockToken.totalSupply).toHaveBeenCalled();
    expect(mockToken.paused).toHaveBeenCalled();
    expect(mockToken.decimals).toHaveBeenCalled();
    expect(mockToken.balanceOf).toHaveBeenCalledWith("0xPlatformWallet");
  });
});

// ── getWalletBalance ────────────────────────────────────────────────────

describe("tokenService.getWalletBalance", () => {
  it("should return balance details for a wallet", async () => {
    setupAsset();
    mockToken.balanceOf.mockResolvedValue(500n);
    mockToken.getFrozenTokens.mockResolvedValue(100n);
    mockToken.isFrozen.mockResolvedValue(false);

    const result = await tokenService.getWalletBalance("assetId", "0xInvestor");

    expect(result).toEqual({
      walletAddress: "0xInvestor",
      assetId: "assetId",
      balance: 500,
      frozenTokens: 100,
      availableBalance: 400,
      isFrozen: false,
    });
  });

  it("should reflect frozen wallet status", async () => {
    setupAsset();
    mockToken.balanceOf.mockResolvedValue(500n);
    mockToken.getFrozenTokens.mockResolvedValue(500n);
    mockToken.isFrozen.mockResolvedValue(true);

    const result = await tokenService.getWalletBalance("assetId", "0xFrozen");

    expect(result.isFrozen).toBe(true);
    expect(result.availableBalance).toBe(0);
  });
});

// ── mintTokens ──────────────────────────────────────────────────────────

describe("tokenService.mintTokens", () => {
  it("should register identity and mint tokens", async () => {
    setupAsset();

    const result = await tokenService.mintTokens("assetId", "0xInvestor", 500);

    expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xInvestor", 0);
    expect(mockToken.mint).toHaveBeenCalledWith("0xInvestor", 500);
    expect(result).toEqual({
      txHash: "0xTxHash",
      blockNumber: 99,
      toWallet: "0xInvestor",
      amount: 500,
    });
  });
});

// ── burnTokens ──────────────────────────────────────────────────────────

describe("tokenService.burnTokens", () => {
  it("should burn tokens from a wallet", async () => {
    setupAsset();

    const result = await tokenService.burnTokens("assetId", "0xInvestor", 50);

    expect(mockToken.burn).toHaveBeenCalledWith("0xInvestor", 50);
    expect(result).toEqual({
      txHash: "0xTxHash",
      blockNumber: 99,
      fromWallet: "0xInvestor",
      amount: 50,
    });
  });
});

// ── transferTokens ──────────────────────────────────────────────────────

describe("tokenService.transferTokens", () => {
  it("should use token.transfer() for primary purchase (no fromWallet)", async () => {
    setupAsset();

    const result = await tokenService.transferTokens("assetId", null, "0xBuyer", 100);

    expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xBuyer", 0);
    expect(mockToken.transfer).toHaveBeenCalledWith("0xBuyer", 100);
    expect(mockToken.forcedTransfer).not.toHaveBeenCalled();
    expect(result.fromWallet).toBe("0xPlatformWallet");
  });

  it("should use token.transfer() when fromWallet is platform wallet", async () => {
    setupAsset();

    await tokenService.transferTokens("assetId", "0xplatformwallet", "0xBuyer", 100);

    expect(mockToken.transfer).toHaveBeenCalledWith("0xBuyer", 100);
    expect(mockToken.forcedTransfer).not.toHaveBeenCalled();
  });

  it("should use forcedTransfer() for secondary trade", async () => {
    setupAsset();

    const result = await tokenService.transferTokens("assetId", "0xSeller", "0xBuyer", 25);

    expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xBuyer", 0);
    expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xSeller", 0);
    expect(mockToken.forcedTransfer).toHaveBeenCalledWith("0xSeller", "0xBuyer", 25);
    expect(result.fromWallet).toBe("0xSeller");
  });
});

// ── freezeWallet ────────────────────────────────────────────────────────

describe("tokenService.freezeWallet", () => {
  it("should freeze a wallet", async () => {
    setupAsset();

    const result = await tokenService.freezeWallet("assetId", "0xWallet", true);

    expect(mockToken.setAddressFrozen).toHaveBeenCalledWith("0xWallet", true);
    expect(result.frozen).toBe(true);
  });

  it("should unfreeze a wallet", async () => {
    setupAsset();

    const result = await tokenService.freezeWallet("assetId", "0xWallet", false);

    expect(mockToken.setAddressFrozen).toHaveBeenCalledWith("0xWallet", false);
    expect(result.frozen).toBe(false);
  });
});

// ── freezePartialTokens ────────────────────────────────────────────────

describe("tokenService.freezePartialTokens", () => {
  it("should freeze partial tokens for a wallet", async () => {
    setupAsset();

    const result = await tokenService.freezePartialTokens("assetId", "0xWallet", 200);

    expect(mockToken.freezePartialTokens).toHaveBeenCalledWith("0xWallet", 200);
    expect(result.frozenAmount).toBe(200);
  });
});

// ── unfreezePartialTokens ───────────────────────────────────────────────

describe("tokenService.unfreezePartialTokens", () => {
  it("should unfreeze partial tokens for a wallet", async () => {
    setupAsset();

    const result = await tokenService.unfreezePartialTokens("assetId", "0xWallet", 100);

    expect(mockToken.unfreezePartialTokens).toHaveBeenCalledWith("0xWallet", 100);
    expect(result.unfrozenAmount).toBe(100);
  });
});

// ── pauseToken / unpauseToken ───────────────────────────────────────────

describe("tokenService.pauseToken", () => {
  it("should pause the token", async () => {
    setupAsset();

    const result = await tokenService.pauseToken("assetId");

    expect(mockToken.pause).toHaveBeenCalled();
    expect(result.paused).toBe(true);
  });
});

describe("tokenService.unpauseToken", () => {
  it("should unpause the token", async () => {
    setupAsset();

    const result = await tokenService.unpauseToken("assetId");

    expect(mockToken.unpause).toHaveBeenCalled();
    expect(result.paused).toBe(false);
  });
});

// ── updateValuation ─────────────────────────────────────────────────────

describe("tokenService.updateValuation", () => {
  it("should update property valuation on-chain", async () => {
    setupAsset();

    const result = await tokenService.updateValuation("assetId", 2000000);

    expect(mockToken.updatePropertyValuation).toHaveBeenCalledWith(2000000);
    expect(result.newValuation).toBe(2000000);
  });
});

// ── recoverWallet ───────────────────────────────────────────────────────

describe("tokenService.recoverWallet", () => {
  it("should register new wallet identity and recover", async () => {
    setupAsset();

    const result = await tokenService.recoverWallet(
      "assetId", "0xLost", "0xNew", "0xOnchainID"
    );

    expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xNew", 0);
    expect(mockToken.recoveryAddress).toHaveBeenCalledWith("0xLost", "0xNew", "0xOnchainID");
    expect(result.lostWallet).toBe("0xLost");
    expect(result.newWallet).toBe("0xNew");
  });
});

// ── getPropertyMetadata ─────────────────────────────────────────────────

describe("tokenService.getPropertyMetadata", () => {
  it("should return parsed property metadata", async () => {
    setupAsset();

    const result = await tokenService.getPropertyMetadata("assetId");

    expect(mockToken.propertyMetadata).toHaveBeenCalled();
    expect(result).toEqual({
      assetId: "assetId",
      tokenAddress: "0xTokenAddr",
      propertyAddress: "123 Main St",
      valuation: 1000000,
      totalTokens: 10000,
      ipfsHash: "ipfs://QmHash",
      assetOwner: "0xOwner",
      registeredAt: 1700000000,
      isRegistered: true,
    });
  });
});
