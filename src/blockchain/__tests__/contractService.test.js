describe("contractService", () => {
  let contractService;
  let PlatformConfig;
  let mockEthers;

  const mockEthersFull = () => ({
    ethers: mockEthers,
    NonceManager: jest.fn().mockImplementation((wallet) => ({
      ...wallet,
    })),
  });

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();

    process.env.BLOCKCHAIN_RPC_URL = "http://localhost:8545";
    process.env.PLATFORM_PRIVATE_KEY =
      "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

    mockEthers = {
      JsonRpcProvider: jest.fn().mockImplementation(() => ({
        getNetwork: jest.fn().mockResolvedValue({ chainId: 31337n }),
      })),
      Wallet: jest.fn().mockImplementation(() => ({
        address: "0xPlatformWalletAddress",
      })),
      Contract: jest.fn().mockImplementation(() => ({ mock: true })),
      ContractFactory: jest.fn().mockImplementation(() => ({ deploy: jest.fn() })),
    };

    jest.doMock("ethers", mockEthersFull);
    jest.doMock("../../models/PlatformConfig", () => ({
      findOne: jest.fn(),
    }));

    contractService = require("../contractService");
    PlatformConfig = require("../../models/PlatformConfig");
  });

  describe("getProvider", () => {
    it("should create a JsonRpcProvider with the configured RPC URL", () => {
      contractService.getProvider();
      expect(mockEthers.JsonRpcProvider).toHaveBeenCalledWith("http://localhost:8545");
    });

    it("should return the same provider on subsequent calls (singleton)", () => {
      const p1 = contractService.getProvider();
      const p2 = contractService.getProvider();
      expect(p1).toBe(p2);
      expect(mockEthers.JsonRpcProvider).toHaveBeenCalledTimes(1);
    });

    it("should throw if BLOCKCHAIN_RPC_URL is not set", () => {
      delete process.env.BLOCKCHAIN_RPC_URL;
      jest.resetModules();
      jest.doMock("ethers", mockEthersFull);
      jest.doMock("../../models/PlatformConfig", () => ({ findOne: jest.fn() }));
      const cs = require("../contractService");
      expect(() => cs.getProvider()).toThrow("BLOCKCHAIN_RPC_URL is not configured");
    });
  });

  describe("getSigner", () => {
    it("should create a Wallet signer with the private key and provider", () => {
      contractService.getSigner();
      expect(mockEthers.Wallet).toHaveBeenCalled();
    });

    it("should return singleton signer", () => {
      const s1 = contractService.getSigner();
      const s2 = contractService.getSigner();
      expect(s1).toBe(s2);
      expect(mockEthers.Wallet).toHaveBeenCalledTimes(1);
    });

    it("should throw if PLATFORM_PRIVATE_KEY is not set", () => {
      delete process.env.PLATFORM_PRIVATE_KEY;
      jest.resetModules();
      jest.doMock("ethers", mockEthersFull);
      jest.doMock("../../models/PlatformConfig", () => ({ findOne: jest.fn() }));
      const cs = require("../contractService");
      expect(() => cs.getSigner()).toThrow("PLATFORM_PRIVATE_KEY is not configured");
    });
  });

  describe("getPlatformWalletAddress", () => {
    it("should return the signer address", () => {
      expect(contractService.getPlatformWalletAddress()).toBe("0xPlatformWalletAddress");
    });
  });

  describe("getPlatformConfig", () => {
    it("should fetch config from MongoDB", async () => {
      const mockConfig = { key: "blockchain_infra", identityRegistryAddress: "0xIR" };
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockConfig),
      });

      const config = await contractService.getPlatformConfig();
      expect(config).toEqual(mockConfig);
      expect(PlatformConfig.findOne).toHaveBeenCalledWith({ key: "blockchain_infra" });
    });

    it("should cache config after first fetch", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ key: "blockchain_infra" }),
      });

      await contractService.getPlatformConfig();
      await contractService.getPlatformConfig();
      expect(PlatformConfig.findOne).toHaveBeenCalledTimes(1);
    });

    it("should throw if config not found", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });

      await expect(contractService.getPlatformConfig()).rejects.toThrow(
        "Shared blockchain infrastructure not deployed"
      );
    });
  });

  describe("clearPlatformConfigCache", () => {
    it("should force re-fetch on next getPlatformConfig call", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ key: "blockchain_infra" }),
      });

      await contractService.getPlatformConfig();
      contractService.clearPlatformConfigCache();
      await contractService.getPlatformConfig();
      expect(PlatformConfig.findOne).toHaveBeenCalledTimes(2);
    });
  });

  describe("getTokenContract", () => {
    it("should create a Contract with token address and signer", () => {
      contractService.getTokenContract("0xTokenAddr");
      expect(mockEthers.Contract).toHaveBeenCalledWith(
        "0xTokenAddr",
        expect.any(Array),
        expect.any(Object)
      );
    });
  });

  describe("getComplianceContract", () => {
    it("should create a Contract with compliance address", () => {
      contractService.getComplianceContract("0xCompAddr");
      expect(mockEthers.Contract).toHaveBeenCalled();
    });
  });

  describe("getIdentityRegistryContract", () => {
    it("should use IR address from platform config", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ identityRegistryAddress: "0xIRAddr" }),
      });

      await contractService.getIdentityRegistryContract();
      expect(mockEthers.Contract).toHaveBeenCalledWith(
        "0xIRAddr",
        expect.any(Array),
        expect.any(Object)
      );
    });
  });

  describe("getIdentityRegistryStorageContract", () => {
    it("should use IRS address from platform config", async () => {
      PlatformConfig.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ identityRegistryStorageAddress: "0xIRSAddr" }),
      });

      await contractService.getIdentityRegistryStorageContract();
      expect(mockEthers.Contract).toHaveBeenCalledWith(
        "0xIRSAddr",
        expect.any(Array),
        expect.any(Object)
      );
    });
  });

  describe("Contract factories", () => {
    const factoryMethods = [
      "getRoleManagerFactory",
      "getClaimTopicsRegistryFactory",
      "getTrustedIssuersRegistryFactory",
      "getIdentityRegistryStorageFactory",
      "getIdentityRegistryFactory",
      "getMockIdentityFactory",
      "getModularComplianceFactory",
      "getRealEstateTokenFactory",
    ];

    factoryMethods.forEach((method) => {
      it(`${method} should return a ContractFactory`, () => {
        const factory = contractService[method]();
        expect(mockEthers.ContractFactory).toHaveBeenCalled();
        expect(factory).toBeDefined();
        mockEthers.ContractFactory.mockClear();
      });
    });
  });

  describe("parseContractError", () => {
    it("should return reason if present", () => {
      expect(contractService.parseContractError({ reason: "Insufficient balance" })).toBe(
        "Insufficient balance"
      );
    });

    it("should return revert name if present", () => {
      expect(
        contractService.parseContractError({ revert: { name: "NotAuthorized" } })
      ).toBe("Contract reverted: NotAuthorized");
    });

    it("should return shortMessage if present", () => {
      expect(contractService.parseContractError({ shortMessage: "call reverted" })).toBe(
        "call reverted"
      );
    });

    it("should return message as fallback", () => {
      expect(contractService.parseContractError({ message: "network error" })).toBe(
        "network error"
      );
    });

    it("should return generic message for unknown errors", () => {
      expect(contractService.parseContractError({})).toBe("Unknown blockchain error");
    });
  });
});
