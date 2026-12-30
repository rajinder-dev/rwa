jest.mock("../contractService", () => ({
  getIdentityRegistryContract: jest.fn(),
  getPlatformConfig: jest.fn(),
  parseContractError: jest.fn((err) => err.message || "Unknown error"),
}));

const { getIdentityRegistryContract, getPlatformConfig, parseContractError } =
  require("../contractService");
const { isIdentityRegistered, ensureIdentityRegistered } =
  require("../identityService");

describe("identityService", () => {
  let mockIR;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});

    mockIR = {
      contains: jest.fn(),
      registerIdentity: jest.fn(),
    };
    getIdentityRegistryContract.mockResolvedValue(mockIR);
  });

  afterEach(() => {
    console.log.mockRestore();
    console.error.mockRestore();
  });

  describe("isIdentityRegistered", () => {
    it("should return true if wallet is registered", async () => {
      mockIR.contains.mockResolvedValue(true);

      const result = await isIdentityRegistered("0xInvestorWallet");

      expect(getIdentityRegistryContract).toHaveBeenCalled();
      expect(mockIR.contains).toHaveBeenCalledWith("0xInvestorWallet");
      expect(result).toBe(true);
    });

    it("should return false if wallet is not registered", async () => {
      mockIR.contains.mockResolvedValue(false);

      const result = await isIdentityRegistered("0xNewWallet");
      expect(result).toBe(false);
    });
  });

  describe("ensureIdentityRegistered", () => {
    it("should skip registration if already registered", async () => {
      mockIR.contains.mockResolvedValue(true);

      const result = await ensureIdentityRegistered("0xExistingWallet", 0);

      expect(result).toEqual({ registered: true, txHash: null });
      expect(mockIR.registerIdentity).not.toHaveBeenCalled();
    });

    it("should register identity if not already registered", async () => {
      mockIR.contains.mockResolvedValue(false);
      getPlatformConfig.mockResolvedValue({
        mockIdentityAddress: "0xMockIdentity",
      });
      mockIR.registerIdentity.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ hash: "0xRegTxHash" }),
      });

      const result = await ensureIdentityRegistered("0xNewWallet", 0);

      expect(mockIR.registerIdentity).toHaveBeenCalledWith(
        "0xNewWallet",
        "0xMockIdentity",
        0
      );
      expect(result).toEqual({ registered: true, txHash: "0xRegTxHash" });
    });

    it("should use country code 0 by default", async () => {
      mockIR.contains.mockResolvedValue(false);
      getPlatformConfig.mockResolvedValue({
        mockIdentityAddress: "0xMockIdentity",
      });
      mockIR.registerIdentity.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ hash: "0xTx" }),
      });

      await ensureIdentityRegistered("0xWallet");

      expect(mockIR.registerIdentity).toHaveBeenCalledWith(
        "0xWallet",
        "0xMockIdentity",
        0
      );
    });

    it("should pass custom country code to registerIdentity", async () => {
      mockIR.contains.mockResolvedValue(false);
      getPlatformConfig.mockResolvedValue({
        mockIdentityAddress: "0xMockIdentity",
      });
      mockIR.registerIdentity.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ hash: "0xTx" }),
      });

      await ensureIdentityRegistered("0xWallet", 682);

      expect(mockIR.registerIdentity).toHaveBeenCalledWith(
        "0xWallet",
        "0xMockIdentity",
        682
      );
    });

    it("should throw on contract error with parsed message", async () => {
      mockIR.contains.mockResolvedValue(false);
      getPlatformConfig.mockResolvedValue({
        mockIdentityAddress: "0xMockIdentity",
      });
      const contractErr = new Error("execution reverted");
      mockIR.registerIdentity.mockRejectedValue(contractErr);
      parseContractError.mockReturnValue("execution reverted");

      await expect(
        ensureIdentityRegistered("0xWallet", 0)
      ).rejects.toThrow("Identity registration failed: execution reverted");
    });
  });
});
