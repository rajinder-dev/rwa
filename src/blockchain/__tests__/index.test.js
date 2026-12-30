describe("blockchain service index", () => {
  beforeEach(() => {
    jest.resetModules();
  });

  it("should export all expected functions", () => {
    process.env.BLOCKCHAIN_USE_REAL_API = "false";
    const blockchainService = require("../index");

    expect(typeof blockchainService.transferTokens).toBe("function");
    expect(typeof blockchainService.transferPayout).toBe("function");
    expect(typeof blockchainService.getTransactionStatus).toBe("function");
    expect(typeof blockchainService.getBalance).toBe("function");
    expect(typeof blockchainService.deploySharedInfrastructure).toBe("function");
    expect(typeof blockchainService.deployAssetToken).toBe("function");
    expect(typeof blockchainService.ensureIdentityRegistered).toBe("function");
    expect(typeof blockchainService.isIdentityRegistered).toBe("function");
  });

  it("should use dummyApi when BLOCKCHAIN_USE_REAL_API is not 'true'", async () => {
    process.env.BLOCKCHAIN_USE_REAL_API = "false";
    const blockchainService = require("../index");

    // dummyApi.getBalance always returns balance: 0
    const result = await blockchainService.getBalance("0xWallet", "assetId");
    expect(result).toEqual({
      walletAddress: "0xWallet",
      assetId: "assetId",
      balance: 0,
    });
  });

  it("should use dummyApi when BLOCKCHAIN_USE_REAL_API is undefined", async () => {
    delete process.env.BLOCKCHAIN_USE_REAL_API;
    const blockchainService = require("../index");

    const result = await blockchainService.getBalance("0xWallet", "assetId");
    expect(result.balance).toBe(0);
  });

  it("should use dummyApi transferTokens which returns dummy hashes", async () => {
    process.env.BLOCKCHAIN_USE_REAL_API = "false";
    const blockchainService = require("../index");

    const result = await blockchainService.transferTokens(
      "asset1",
      null,
      "0xTo",
      100
    );
    expect(result.success).toBe(true);
    expect(result.txHash).toMatch(/^0xdummy_/);
    expect(result.status).toBe("CONFIRMED");
  });

  it("should use dummyApi getTransactionStatus", async () => {
    process.env.BLOCKCHAIN_USE_REAL_API = "false";
    const blockchainService = require("../index");

    const result = await blockchainService.getTransactionStatus("0xSomeTx");
    expect(result.txHash).toBe("0xSomeTx");
    expect(result.status).toBe("CONFIRMED");
  });

  it("should use dummyApi transferPayout", async () => {
    process.env.BLOCKCHAIN_USE_REAL_API = "false";
    const blockchainService = require("../index");

    const result = await blockchainService.transferPayout("0xWallet", 500, "SAR");
    expect(result.success).toBe(true);
    expect(result.txHash).toMatch(/^0xpayout_/);
  });
});
