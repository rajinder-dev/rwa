jest.mock("../../models/PlatformConfig", () => ({
  findOne: jest.fn(),
  create: jest.fn(),
}));

jest.mock("../../models/User", () => ({
  findById: jest.fn(),
}));

jest.mock("../contractService", () => {
  const mockDeployedContract = (address) => ({
    waitForDeployment: jest.fn().mockResolvedValue(undefined),
    getAddress: jest.fn().mockResolvedValue(address),
    init: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({}) }),
    initialize: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({}) }),
    addAgent: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({}) }),
    bindIdentityRegistry: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({}) }),
    bindToken: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({}) }),
    registerProperty: jest.fn().mockResolvedValue({
      wait: jest.fn().mockResolvedValue({ hash: "0xRegisterTxHash" }),
    }),
    mint: jest.fn().mockResolvedValue({
      wait: jest.fn().mockResolvedValue({ hash: "0xMintTxHash" }),
    }),
  });

  const mockFactory = (address) => ({
    deploy: jest.fn().mockResolvedValue(mockDeployedContract(address)),
  });

  return {
    getTokenContract: jest.fn().mockReturnValue({
      mint: jest.fn().mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ hash: "0xMintTxHash" }),
      }),
    }),
    getPlatformWalletAddress: jest.fn().mockReturnValue("0xPlatformWallet"),
    clearPlatformConfigCache: jest.fn(),
    getPlatformConfig: jest.fn().mockResolvedValue({
      identityRegistryAddress: "0xIR",
      mockIdentityAddress: "0xMockId",
    }),
    getRoleManagerFactory: jest.fn().mockReturnValue(mockFactory("0xRoleManager")),
    getClaimTopicsRegistryFactory: jest.fn().mockReturnValue(mockFactory("0xCTR")),
    getTrustedIssuersRegistryFactory: jest.fn().mockReturnValue(mockFactory("0xTIR")),
    getIdentityRegistryStorageFactory: jest.fn().mockReturnValue(mockFactory("0xIRS")),
    getIdentityRegistryFactory: jest.fn().mockReturnValue(mockFactory("0xIR")),
    getMockIdentityFactory: jest.fn().mockReturnValue(mockFactory("0xMockIdentity")),
    getModularComplianceFactory: jest.fn().mockReturnValue(mockFactory("0xCompliance")),
    getRealEstateTokenFactory: jest.fn().mockReturnValue({
      deploy: jest.fn().mockResolvedValue({
        waitForDeployment: jest.fn().mockResolvedValue(undefined),
        getAddress: jest.fn().mockResolvedValue("0xToken"),
        registerProperty: jest.fn().mockResolvedValue({
          wait: jest.fn().mockResolvedValue({ hash: "0xRegisterTxHash" }),
        }),
        mint: jest.fn().mockResolvedValue({
          wait: jest.fn().mockResolvedValue({ hash: "0xMintTxHash" }),
        }),
      }),
    }),
  };
});

jest.mock("../identityService", () => ({
  ensureIdentityRegistered: jest.fn().mockResolvedValue({ registered: true, txHash: null }),
}));

const PlatformConfig = require("../../models/PlatformConfig");
const User = require("../../models/User");
const contractService = require("../contractService");
const { deploySharedInfrastructure, deployAssetToken, mintAssetTokenForOwner } = require("../deployService");

describe("deployService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
    process.env.BLOCKCHAIN_CHAIN_ID = "31337";
  });

  afterEach(() => {
    console.log.mockRestore();
    console.error.mockRestore();
  });

  describe("deploySharedInfrastructure", () => {
    it("should return existing config if already deployed", async () => {
      const existingConfig = {
        key: "blockchain_infra",
        identityRegistryAddress: "0xExistingIR",
      };
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(existingConfig),
      });

      const result = await deploySharedInfrastructure();

      expect(result).toEqual(existingConfig);
      expect(contractService.getRoleManagerFactory).not.toHaveBeenCalled();
    });

    it("should deploy all 6 contracts when not already deployed", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });
      const mockConfigDoc = {
        toObject: jest.fn().mockReturnValue({
          key: "blockchain_infra",
          identityRegistryAddress: "0xIR",
          identityRegistryStorageAddress: "0xIRS",
          claimTopicsRegistryAddress: "0xCTR",
          trustedIssuersRegistryAddress: "0xTIR",
          mockIdentityAddress: "0xMockIdentity",
          roleManagerAddress: "0xRoleManager",
          platformWalletAddress: "0xPlatformWallet",
          chainId: 31337,
        }),
      };
      PlatformConfig.create.mockResolvedValue(mockConfigDoc);

      const result = await deploySharedInfrastructure();

      // Verify all factories were called
      expect(contractService.getRoleManagerFactory).toHaveBeenCalled();
      expect(contractService.getClaimTopicsRegistryFactory).toHaveBeenCalled();
      expect(contractService.getTrustedIssuersRegistryFactory).toHaveBeenCalled();
      expect(contractService.getIdentityRegistryStorageFactory).toHaveBeenCalled();
      expect(contractService.getIdentityRegistryFactory).toHaveBeenCalled();
      expect(contractService.getMockIdentityFactory).toHaveBeenCalled();

      // Verify config was saved to DB
      expect(PlatformConfig.create).toHaveBeenCalledWith(
        expect.objectContaining({
          key: "blockchain_infra",
          platformWalletAddress: "0xPlatformWallet",
          chainId: 31337,
        })
      );

      // Verify cache was cleared
      expect(contractService.clearPlatformConfigCache).toHaveBeenCalled();

      expect(result).toBeDefined();
      expect(result.key).toBe("blockchain_infra");
    });

    it("should use default chainId 31337 if env var not set", async () => {
      delete process.env.BLOCKCHAIN_CHAIN_ID;
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });
      PlatformConfig.create.mockResolvedValue({
        toObject: jest.fn().mockReturnValue({ chainId: 31337 }),
      });

      await deploySharedInfrastructure();

      expect(PlatformConfig.create).toHaveBeenCalledWith(
        expect.objectContaining({ chainId: 31337 })
      );
    });
  });

  describe("deployAssetToken", () => {
    const mockAsset = {
      basicInfo: {
        assetName: "Dubai Tower Unit 5",
        completeAddress: { streetAddress: "123 Palm Jumeirah" },
      },
      tokenEconomics: {
        ticker: "DTU5",
        totalSupply: 10000,
      },
      financialDetails: {
        totalAssetValue: 5000000,
      },
      documentation: {
        regaCertificate: { fileUrl: "ipfs://QmHash123" },
      },
      createdBy: "user123",
    };

    beforeEach(() => {
      User.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({ walletAddress: "0xOwnerWallet" }),
      });
    });

    it("should throw if totalSupply is 0 or missing", async () => {
      const badAsset = {
        basicInfo: { assetName: "Test" },
        tokenEconomics: { totalSupply: 0 },
      };

      await expect(deployAssetToken(badAsset)).rejects.toThrow(
        "Asset totalSupply must be greater than 0"
      );
    });

    it("should deploy compliance and token contracts without minting", async () => {
      const result = await deployAssetToken(mockAsset);

      expect(contractService.getModularComplianceFactory).toHaveBeenCalled();
      expect(contractService.getRealEstateTokenFactory).toHaveBeenCalled();

      expect(result).toEqual({
        tokenAddress: "0xToken",
        complianceAddress: "0xCompliance",
        registerTxHash: "0xRegisterTxHash",
      });
      // Should NOT have mintTxHash — minting is done separately by owner
      expect(result.mintTxHash).toBeUndefined();
    });

    it("should use default values for missing asset fields", async () => {
      const minimalAsset = {
        tokenEconomics: { totalSupply: 100 },
        createdBy: "user123",
      };

      User.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(null),
      });

      const result = await deployAssetToken(minimalAsset);

      expect(result.tokenAddress).toBe("0xToken");
    });

    it("should register owner identity if different from platform", async () => {
      const { ensureIdentityRegistered } = require("../identityService");

      await deployAssetToken(mockAsset);

      // Should register owner wallet identity
      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xOwnerWallet", 0);
      // Should register platform wallet identity
      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xPlatformWallet", 0);
    });

    it("should skip owner identity registration if owner is platform wallet", async () => {
      User.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({ walletAddress: "0xPlatformWallet" }),
      });
      const { ensureIdentityRegistered } = require("../identityService");
      ensureIdentityRegistered.mockClear();

      await deployAssetToken(mockAsset);

      // Should only register platform wallet (step 4), not duplicate for owner
      const calls = ensureIdentityRegistered.mock.calls;
      const ownerCalls = calls.filter(
        (c) => c[0] === "0xPlatformWallet"
      );
      // Platform wallet is registered in step 4; owner == platform so step skipped
      expect(ownerCalls.length).toBe(1);
    });
  });

  describe("mintAssetTokenForOwner", () => {
    const mockAssetWithContract = {
      deployment: { smartContract: "0xToken" },
      tokenEconomics: { totalSupply: 10000 },
    };

    it("should throw if asset has no deployed contract", async () => {
      const assetNoContract = { deployment: {}, tokenEconomics: { totalSupply: 100 } };

      await expect(mintAssetTokenForOwner(assetNoContract, "0xOwner")).rejects.toThrow(
        "Asset does not have a deployed token contract"
      );
    });

    it("should throw if totalSupply is 0", async () => {
      const assetZeroSupply = {
        deployment: { smartContract: "0xToken" },
        tokenEconomics: { totalSupply: 0 },
      };

      await expect(mintAssetTokenForOwner(assetZeroSupply, "0xOwner")).rejects.toThrow(
        "Asset totalSupply must be greater than 0"
      );
    });

    it("should register owner identity and mint tokens to owner wallet", async () => {
      const { ensureIdentityRegistered } = require("../identityService");
      ensureIdentityRegistered.mockClear();

      const result = await mintAssetTokenForOwner(mockAssetWithContract, "0xOwnerWallet");

      expect(ensureIdentityRegistered).toHaveBeenCalledWith("0xOwnerWallet", 0);
      expect(contractService.getTokenContract).toHaveBeenCalledWith("0xToken");
      expect(result).toEqual({ mintTxHash: "0xMintTxHash" });
    });

    it("should mint the full totalSupply to the owner wallet", async () => {
      await mintAssetTokenForOwner(mockAssetWithContract, "0xOwnerWallet");

      const tokenContract = contractService.getTokenContract("0xToken");
      expect(tokenContract.mint).toHaveBeenCalledWith("0xOwnerWallet", 10000);
    });
  });
});
