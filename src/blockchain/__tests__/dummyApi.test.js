const dummyApi = require("../dummyApi");

describe("dummyApi", () => {
  describe("transferTokens", () => {
    it("should return a successful response with a dummy tx hash", async () => {
      const result = await dummyApi.transferTokens(
        "asset123",
        "0xFromWallet",
        "0xToWallet",
        100
      );

      expect(result).toMatchObject({
        success: true,
        status: "CONFIRMED",
      });
      expect(result.txHash).toMatch(/^0xdummy_/);
      expect(typeof result.blockNumber).toBe("number");
      expect(result.blockNumber).toBeGreaterThan(0);
    });

    it("should return unique tx hashes on each call", async () => {
      const result1 = await dummyApi.transferTokens("a", null, "0x1", 10);
      const result2 = await dummyApi.transferTokens("a", null, "0x1", 10);
      expect(result1.txHash).not.toBe(result2.txHash);
    });
  });

  describe("getTransactionStatus", () => {
    it("should return CONFIRMED status for any tx hash", async () => {
      const txHash = "0xabc123";
      const result = await dummyApi.getTransactionStatus(txHash);

      expect(result).toMatchObject({
        txHash: "0xabc123",
        status: "CONFIRMED",
        blockNumber: 12345678,
      });
      expect(result.confirmedAt).toBeDefined();
    });

    it("should echo back the provided tx hash", async () => {
      const result = await dummyApi.getTransactionStatus("0xMyHash");
      expect(result.txHash).toBe("0xMyHash");
    });
  });

  describe("getBalance", () => {
    it("should return zero balance for any wallet/asset", async () => {
      const result = await dummyApi.getBalance("0xWallet", "asset456");

      expect(result).toEqual({
        walletAddress: "0xWallet",
        assetId: "asset456",
        balance: 0,
      });
    });
  });

  describe("transferPayout", () => {
    it("should return a successful payout response", async () => {
      const result = await dummyApi.transferPayout("0xWallet", 500, "SAR");

      expect(result).toMatchObject({
        success: true,
        status: "CONFIRMED",
      });
      expect(result.txHash).toMatch(/^0xpayout_/);
      expect(typeof result.blockNumber).toBe("number");
    });

    it("should work with default currency and memo", async () => {
      const result = await dummyApi.transferPayout("0xWallet", 100);

      expect(result.success).toBe(true);
      expect(result.txHash).toMatch(/^0xpayout_/);
    });
  });
});
