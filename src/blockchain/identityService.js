/**
 * Identity Service - manages investor identity registration on the shared IdentityRegistry.
 *
 * In MVP mode (zero claim topics + MockIdentity), registering a wallet is sufficient
 * for it to pass isVerified() checks on RealEstateToken transfers.
 */

const {
  getIdentityRegistryContract,
  getPlatformConfig,
  parseContractError,
} = require("./contractService");

/**
 * Check if a wallet address is already registered in the IdentityRegistry.
 * @param {string} walletAddress - Ethereum address
 * @returns {Promise<boolean>}
 */
const isIdentityRegistered = async (walletAddress) => {
  const ir = await getIdentityRegistryContract();
  return ir.contains(walletAddress);
};

/**
 * Ensure a wallet is registered in the shared IdentityRegistry.
 * Uses the MockIdentity contract and the given country code.
 * Idempotent: safe to call multiple times for the same wallet.
 *
 * @param {string} walletAddress - Investor's Ethereum address
 * @param {number} countryCode - ISO 3166-1 numeric country code (default 0)
 * @returns {Promise<{ registered: boolean, txHash: string|null }>}
 */
const ensureIdentityRegistered = async (walletAddress, countryCode = 0) => {
  try {
    const alreadyRegistered = await isIdentityRegistered(walletAddress);
    if (alreadyRegistered) {
      return { registered: true, txHash: null };
    }

    const config = await getPlatformConfig();
    const ir = await getIdentityRegistryContract();

    const tx = await ir.registerIdentity(
      walletAddress,
      config.mockIdentityAddress,
      countryCode
    );
    const receipt = await tx.wait();

    console.log(
      `Identity registered for ${walletAddress} | tx: ${receipt.hash}`
    );

    return { registered: true, txHash: receipt.hash };
  } catch (err) {
    const message = parseContractError(err);
    console.error(`Failed to register identity for ${walletAddress}: ${message}`);
    throw new Error(`Identity registration failed: ${message}`);
  }
};

module.exports = {
  isIdentityRegistered,
  ensureIdentityRegistered,
};
