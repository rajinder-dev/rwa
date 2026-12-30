const Joi = require("joi");

/**
 * Tests for blockchain route validation schemas.
 * These validate the Joi schemas used in blockchain.routes.js
 * without needing Express or middleware mocks.
 */

// ── Reproduce the schemas from blockchain.routes.js ─────────────────────

const ethAddress = Joi.string().pattern(/^0x[a-fA-F0-9]{40}$/).required();
const mongoId = Joi.string().length(24).hex().required();

const assetIdParams = Joi.object({ assetId: mongoId });

const balanceParams = Joi.object({
  assetId: mongoId,
  walletAddress: ethAddress,
});

const mintSchema = Joi.object({
  toWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const burnSchema = Joi.object({
  fromWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const transferSchema = Joi.object({
  fromWallet: ethAddress.allow(null, "").optional(),
  toWallet: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const freezeWalletSchema = Joi.object({
  walletAddress: ethAddress,
  freeze: Joi.boolean().required(),
});

const freezePartialSchema = Joi.object({
  walletAddress: ethAddress,
  amount: Joi.number().integer().positive().required(),
});

const valuationSchema = Joi.object({
  newValuation: Joi.number().integer().positive().required(),
});

const recoverSchema = Joi.object({
  lostWallet: ethAddress,
  newWallet: ethAddress,
  investorOnchainID: ethAddress,
});

// ── Validation Tests ────────────────────────────────────────────────────

describe("blockchain route validations", () => {
  // ── assetIdParams ───────────────────────────────────────────────────

  describe("assetIdParams", () => {
    it("should accept valid 24-char hex MongoDB ID", async () => {
      const result = await assetIdParams.validateAsync({ assetId: "507f1f77bcf86cd799439011" });
      expect(result.assetId).toBe("507f1f77bcf86cd799439011");
    });

    it("should reject short ID", async () => {
      await expect(assetIdParams.validateAsync({ assetId: "abc123" }))
        .rejects.toThrow();
    });

    it("should reject non-hex ID", async () => {
      await expect(assetIdParams.validateAsync({ assetId: "zzzzzzzzzzzzzzzzzzzzzzzz" }))
        .rejects.toThrow();
    });

    it("should reject missing assetId", async () => {
      await expect(assetIdParams.validateAsync({})).rejects.toThrow();
    });
  });

  // ── balanceParams ─────────────────────────────────────────────────

  describe("balanceParams", () => {
    it("should accept valid assetId and wallet address", async () => {
      const result = await balanceParams.validateAsync({
        assetId: "507f1f77bcf86cd799439011",
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      });
      expect(result.walletAddress).toBe("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");
    });

    it("should reject invalid wallet address", async () => {
      await expect(balanceParams.validateAsync({
        assetId: "507f1f77bcf86cd799439011",
        walletAddress: "not-an-address",
      })).rejects.toThrow();
    });

    it("should reject wallet address without 0x prefix", async () => {
      await expect(balanceParams.validateAsync({
        assetId: "507f1f77bcf86cd799439011",
        walletAddress: "3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      })).rejects.toThrow();
    });

    it("should reject wallet address with wrong length", async () => {
      await expect(balanceParams.validateAsync({
        assetId: "507f1f77bcf86cd799439011",
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA42",
      })).rejects.toThrow();
    });
  });

  // ── mintSchema ────────────────────────────────────────────────────

  describe("mintSchema", () => {
    it("should accept valid mint input", async () => {
      const result = await mintSchema.validateAsync({
        toWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 500,
      });
      expect(result.amount).toBe(500);
    });

    it("should reject zero amount", async () => {
      await expect(mintSchema.validateAsync({
        toWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 0,
      })).rejects.toThrow();
    });

    it("should reject negative amount", async () => {
      await expect(mintSchema.validateAsync({
        toWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: -10,
      })).rejects.toThrow();
    });

    it("should reject decimal amount", async () => {
      await expect(mintSchema.validateAsync({
        toWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 5.5,
      })).rejects.toThrow();
    });

    it("should reject missing toWallet", async () => {
      await expect(mintSchema.validateAsync({ amount: 100 })).rejects.toThrow();
    });

    it("should reject missing amount", async () => {
      await expect(mintSchema.validateAsync({
        toWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      })).rejects.toThrow();
    });
  });

  // ── burnSchema ────────────────────────────────────────────────────

  describe("burnSchema", () => {
    it("should accept valid burn input", async () => {
      const result = await burnSchema.validateAsync({
        fromWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 50,
      });
      expect(result.amount).toBe(50);
    });

    it("should reject zero amount", async () => {
      await expect(burnSchema.validateAsync({
        fromWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 0,
      })).rejects.toThrow();
    });
  });

  // ── transferSchema ────────────────────────────────────────────────

  describe("transferSchema", () => {
    it("should accept transfer with fromWallet (secondary)", async () => {
      const result = await transferSchema.validateAsync({
        fromWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        toWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        amount: 100,
      });
      expect(result.fromWallet).toBe("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");
    });

    it("should accept transfer without fromWallet (primary/treasury)", async () => {
      const result = await transferSchema.validateAsync({
        toWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        amount: 100,
      });
      expect(result.fromWallet).toBeUndefined();
    });

    it("should accept null fromWallet", async () => {
      const result = await transferSchema.validateAsync({
        fromWallet: null,
        toWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        amount: 100,
      });
      expect(result.fromWallet).toBeNull();
    });

    it("should accept empty string fromWallet", async () => {
      const result = await transferSchema.validateAsync({
        fromWallet: "",
        toWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        amount: 100,
      });
      expect(result.fromWallet).toBe("");
    });

    it("should reject missing toWallet", async () => {
      await expect(transferSchema.validateAsync({ amount: 100 })).rejects.toThrow();
    });
  });

  // ── freezeWalletSchema ────────────────────────────────────────────

  describe("freezeWalletSchema", () => {
    it("should accept freeze=true", async () => {
      const result = await freezeWalletSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        freeze: true,
      });
      expect(result.freeze).toBe(true);
    });

    it("should accept freeze=false", async () => {
      const result = await freezeWalletSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        freeze: false,
      });
      expect(result.freeze).toBe(false);
    });

    it("should reject non-boolean freeze", async () => {
      await expect(freezeWalletSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        freeze: "yes",
      })).rejects.toThrow();
    });

    it("should reject missing freeze field", async () => {
      await expect(freezeWalletSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
      })).rejects.toThrow();
    });
  });

  // ── freezePartialSchema ───────────────────────────────────────────

  describe("freezePartialSchema", () => {
    it("should accept valid input", async () => {
      const result = await freezePartialSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 200,
      });
      expect(result.amount).toBe(200);
    });

    it("should reject zero amount", async () => {
      await expect(freezePartialSchema.validateAsync({
        walletAddress: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        amount: 0,
      })).rejects.toThrow();
    });
  });

  // ── valuationSchema ───────────────────────────────────────────────

  describe("valuationSchema", () => {
    it("should accept valid valuation", async () => {
      const result = await valuationSchema.validateAsync({ newValuation: 1500000 });
      expect(result.newValuation).toBe(1500000);
    });

    it("should reject zero valuation", async () => {
      await expect(valuationSchema.validateAsync({ newValuation: 0 })).rejects.toThrow();
    });

    it("should reject negative valuation", async () => {
      await expect(valuationSchema.validateAsync({ newValuation: -100 })).rejects.toThrow();
    });

    it("should reject missing valuation", async () => {
      await expect(valuationSchema.validateAsync({})).rejects.toThrow();
    });
  });

  // ── recoverSchema ─────────────────────────────────────────────────

  describe("recoverSchema", () => {
    it("should accept valid recovery input", async () => {
      const result = await recoverSchema.validateAsync({
        lostWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        newWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        investorOnchainID: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
      });
      expect(result.lostWallet).toBeDefined();
      expect(result.newWallet).toBeDefined();
      expect(result.investorOnchainID).toBeDefined();
    });

    it("should reject missing lostWallet", async () => {
      await expect(recoverSchema.validateAsync({
        newWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        investorOnchainID: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
      })).rejects.toThrow();
    });

    it("should reject missing newWallet", async () => {
      await expect(recoverSchema.validateAsync({
        lostWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        investorOnchainID: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
      })).rejects.toThrow();
    });

    it("should reject missing investorOnchainID", async () => {
      await expect(recoverSchema.validateAsync({
        lostWallet: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        newWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
      })).rejects.toThrow();
    });

    it("should reject invalid address format", async () => {
      await expect(recoverSchema.validateAsync({
        lostWallet: "invalid",
        newWallet: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        investorOnchainID: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
      })).rejects.toThrow();
    });
  });
});
