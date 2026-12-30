jest.mock("../../blockchain/tokenService", () => ({
  getTokenInfo: jest.fn(),
  getWalletBalance: jest.fn(),
  getPropertyMetadata: jest.fn(),
  mintTokens: jest.fn(),
  burnTokens: jest.fn(),
  transferTokens: jest.fn(),
  freezeWallet: jest.fn(),
  freezePartialTokens: jest.fn(),
  unfreezePartialTokens: jest.fn(),
  pauseToken: jest.fn(),
  unpauseToken: jest.fn(),
  updateValuation: jest.fn(),
  recoverWallet: jest.fn(),
}));

jest.mock("../../blockchain/contractService", () => ({
  parseContractError: jest.fn((err) => err.message || "Unknown error"),
}));

const tokenService = require("../../blockchain/tokenService");
const controller = require("../blockchainController");

// ── Helpers ─────────────────────────────────────────────────────────────

const mockRes = () => {
  const res = {};
  res.json = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
});

// ── Read Controllers ────────────────────────────────────────────────────

describe("getTokenInfoController", () => {
  it("should return token info on success", async () => {
    const data = { name: "Token", symbol: "TK", totalSupply: 10000 };
    tokenService.getTokenInfo.mockResolvedValue(data);
    const req = { params: { assetId: "abc123" } };
    const res = mockRes();

    await controller.getTokenInfoController(req, res);

    expect(tokenService.getTokenInfo).toHaveBeenCalledWith("abc123");
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Token info retrieved",
      data,
    });
  });

  it("should return error on failure", async () => {
    tokenService.getTokenInfo.mockRejectedValue(new Error("Asset not found"));
    const req = { params: { assetId: "bad" } };
    const res = mockRes();

    await controller.getTokenInfoController(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Asset not found",
    });
  });
});

describe("getWalletBalanceController", () => {
  it("should return balance on success", async () => {
    const data = { balance: 500, frozenTokens: 0 };
    tokenService.getWalletBalance.mockResolvedValue(data);
    const req = { params: { assetId: "abc", walletAddress: "0xWallet" } };
    const res = mockRes();

    await controller.getWalletBalanceController(req, res);

    expect(tokenService.getWalletBalance).toHaveBeenCalledWith("abc", "0xWallet");
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Balance retrieved",
      data,
    });
  });
});

describe("getPropertyMetadataController", () => {
  it("should return metadata on success", async () => {
    const data = { propertyAddress: "123 St", valuation: 1000000 };
    tokenService.getPropertyMetadata.mockResolvedValue(data);
    const req = { params: { assetId: "abc" } };
    const res = mockRes();

    await controller.getPropertyMetadataController(req, res);

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Property metadata retrieved",
      data,
    });
  });
});

// ── Write Controllers ───────────────────────────────────────────────────

describe("mintTokensController", () => {
  it("should mint tokens and return tx data", async () => {
    const data = { txHash: "0xTx", amount: 500 };
    tokenService.mintTokens.mockResolvedValue(data);
    const req = { params: { assetId: "abc" }, body: { toWallet: "0xTo", amount: 500 } };
    const res = mockRes();

    await controller.mintTokensController(req, res);

    expect(tokenService.mintTokens).toHaveBeenCalledWith("abc", "0xTo", 500);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Tokens minted successfully",
      data,
    });
  });

  it("should return error on mint failure", async () => {
    tokenService.mintTokens.mockRejectedValue(new Error("Insufficient balance"));
    const req = { params: { assetId: "abc" }, body: { toWallet: "0xTo", amount: 999 } };
    const res = mockRes();

    await controller.mintTokensController(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("burnTokensController", () => {
  it("should burn tokens and return tx data", async () => {
    const data = { txHash: "0xTx", amount: 50 };
    tokenService.burnTokens.mockResolvedValue(data);
    const req = { params: { assetId: "abc" }, body: { fromWallet: "0xFrom", amount: 50 } };
    const res = mockRes();

    await controller.burnTokensController(req, res);

    expect(tokenService.burnTokens).toHaveBeenCalledWith("abc", "0xFrom", 50);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Tokens burned successfully",
      data,
    });
  });
});

describe("transferTokensController", () => {
  it("should transfer tokens from treasury (no fromWallet)", async () => {
    const data = { txHash: "0xTx", fromWallet: "0xPlatform", toWallet: "0xTo" };
    tokenService.transferTokens.mockResolvedValue(data);
    const req = { params: { assetId: "abc" }, body: { toWallet: "0xTo", amount: 100 } };
    const res = mockRes();

    await controller.transferTokensController(req, res);

    expect(tokenService.transferTokens).toHaveBeenCalledWith("abc", undefined, "0xTo", 100);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Tokens transferred successfully",
      data,
    });
  });

  it("should transfer tokens between wallets", async () => {
    const data = { txHash: "0xTx" };
    tokenService.transferTokens.mockResolvedValue(data);
    const req = {
      params: { assetId: "abc" },
      body: { fromWallet: "0xSeller", toWallet: "0xBuyer", amount: 25 },
    };
    const res = mockRes();

    await controller.transferTokensController(req, res);

    expect(tokenService.transferTokens).toHaveBeenCalledWith("abc", "0xSeller", "0xBuyer", 25);
  });
});

describe("freezeWalletController", () => {
  it("should return 'Wallet frozen' when freeze=true", async () => {
    tokenService.freezeWallet.mockResolvedValue({ frozen: true });
    const req = { params: { assetId: "abc" }, body: { walletAddress: "0xW", freeze: true } };
    const res = mockRes();

    await controller.freezeWalletController(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Wallet frozen" })
    );
  });

  it("should return 'Wallet unfrozen' when freeze=false", async () => {
    tokenService.freezeWallet.mockResolvedValue({ frozen: false });
    const req = { params: { assetId: "abc" }, body: { walletAddress: "0xW", freeze: false } };
    const res = mockRes();

    await controller.freezeWalletController(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Wallet unfrozen" })
    );
  });
});

describe("freezePartialTokensController", () => {
  it("should freeze partial tokens", async () => {
    tokenService.freezePartialTokens.mockResolvedValue({ frozenAmount: 200 });
    const req = { params: { assetId: "abc" }, body: { walletAddress: "0xW", amount: 200 } };
    const res = mockRes();

    await controller.freezePartialTokensController(req, res);

    expect(tokenService.freezePartialTokens).toHaveBeenCalledWith("abc", "0xW", 200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Tokens frozen successfully" })
    );
  });
});

describe("unfreezePartialTokensController", () => {
  it("should unfreeze partial tokens", async () => {
    tokenService.unfreezePartialTokens.mockResolvedValue({ unfrozenAmount: 100 });
    const req = { params: { assetId: "abc" }, body: { walletAddress: "0xW", amount: 100 } };
    const res = mockRes();

    await controller.unfreezePartialTokensController(req, res);

    expect(tokenService.unfreezePartialTokens).toHaveBeenCalledWith("abc", "0xW", 100);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Tokens unfrozen successfully" })
    );
  });
});

describe("pauseTokenController", () => {
  it("should pause the token", async () => {
    tokenService.pauseToken.mockResolvedValue({ paused: true });
    const req = { params: { assetId: "abc" } };
    const res = mockRes();

    await controller.pauseTokenController(req, res);

    expect(tokenService.pauseToken).toHaveBeenCalledWith("abc");
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Token paused" })
    );
  });
});

describe("unpauseTokenController", () => {
  it("should unpause the token", async () => {
    tokenService.unpauseToken.mockResolvedValue({ paused: false });
    const req = { params: { assetId: "abc" } };
    const res = mockRes();

    await controller.unpauseTokenController(req, res);

    expect(tokenService.unpauseToken).toHaveBeenCalledWith("abc");
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Token unpaused" })
    );
  });
});

describe("updateValuationController", () => {
  it("should update valuation on-chain", async () => {
    tokenService.updateValuation.mockResolvedValue({ newValuation: 2000000 });
    const req = { params: { assetId: "abc" }, body: { newValuation: 2000000 } };
    const res = mockRes();

    await controller.updateValuationController(req, res);

    expect(tokenService.updateValuation).toHaveBeenCalledWith("abc", 2000000);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Valuation updated on-chain" })
    );
  });
});

describe("recoverWalletController", () => {
  it("should recover wallet and return tx data", async () => {
    const data = { lostWallet: "0xLost", newWallet: "0xNew", txHash: "0xTx" };
    tokenService.recoverWallet.mockResolvedValue(data);
    const req = {
      params: { assetId: "abc" },
      body: { lostWallet: "0xLost", newWallet: "0xNew", investorOnchainID: "0xID" },
    };
    const res = mockRes();

    await controller.recoverWalletController(req, res);

    expect(tokenService.recoverWallet).toHaveBeenCalledWith("abc", "0xLost", "0xNew", "0xID");
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Wallet recovery successful",
      data,
    });
  });

  it("should return error on recovery failure", async () => {
    tokenService.recoverWallet.mockRejectedValue(new Error("Not authorized"));
    const req = {
      params: { assetId: "abc" },
      body: { lostWallet: "0xL", newWallet: "0xN", investorOnchainID: "0xI" },
    };
    const res = mockRes();

    await controller.recoverWalletController(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});
