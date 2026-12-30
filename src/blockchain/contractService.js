

const { ethers } = require("ethers");
const path = require("path");

const PlatformConfig = require("../models/PlatformConfig");


// ABI + bytecode loaders

const RealEstateTokenArtifact = require("./abis/RealEstateToken.json");

const ModularComplianceArtifact = require("./abis/ModularCompliance.json");

const IdentityRegistryArtifact = require("./abis/IdentityRegistry.json");

const IdentityRegistryStorageArtifact = require("./abis/IdentityRegistryStorage.json");

const ClaimTopicsRegistryArtifact = require("./abis/ClaimTopicsRegistry.json");

const TrustedIssuersRegistryArtifact = require("./abis/TrustedIssuersRegistry.json");

const MockIdentityArtifact = require("./abis/MockIdentity.json");

const RoleManagerArtifact = require("./abis/RoleManager.json");



// Cached singletons

let _provider = null;
let _wallet = null;

let _platformConfig = null;



/**

* Get JSON-RPC provider (cached singleton).

*/

const getProvider = () => {
  if (!_provider) {

    const rpcUrl = process.env.BLOCKCHAIN_RPC_URL;

    if (!rpcUrl) throw new Error("BLOCKCHAIN_RPC_URL is not configured");
    _provider = new ethers.JsonRpcProvider(rpcUrl, undefined, {
      cacheTimeout: -1,
    });
  }

  return _provider;

};



/**
 * Get platform wallet signer (cached singleton).
 * Uses plain Wallet (no NonceManager) — lets ethers query the correct nonce each time.
 */
const getSigner = () => {
  if (!_wallet) {
    const privateKey = process.env.PLATFORM_PRIVATE_KEY;

    if (!privateKey) throw new Error("PLATFORM_PRIVATE_KEY is not configured");

    _wallet = new ethers.Wallet(privateKey, getProvider());
  }
  return _wallet;
};



/**

* Get platform wallet address.

*/

const getPlatformWalletAddress = () => {
  return getSigner().address;
};



/**

* Get shared infrastructure config from MongoDB (cached).

*/

const getPlatformConfig = async () => {

  if (!_platformConfig) {

    _platformConfig = await PlatformConfig.findOne({ key: "blockchain_infra" }).lean();

    if (!_platformConfig) {

      throw new Error(

        "Shared blockchain infrastructure not deployed. Run: node src/scripts/deployInfrastructure.js"

      );

    }

  }

  return _platformConfig;

};



/**

* Clear cached platform config (call after deploying infra).

*/

const clearPlatformConfigCache = () => {

  _platformConfig = null;

};



// ── Contract Instance Getters ───────────────────────────────────────────



const getTokenContract = (tokenAddress) => {

  return new ethers.Contract(tokenAddress, RealEstateTokenArtifact.abi, getSigner());

};



const getComplianceContract = (complianceAddress) => {

  return new ethers.Contract(complianceAddress, ModularComplianceArtifact.abi, getSigner());

};



const getIdentityRegistryContract = async () => {

  const config = await getPlatformConfig();

  return new ethers.Contract(

    config.identityRegistryAddress,

    IdentityRegistryArtifact.abi,

    getSigner()

  );

};



const getIdentityRegistryStorageContract = async () => {

  const config = await getPlatformConfig();

  return new ethers.Contract(

    config.identityRegistryStorageAddress,

    IdentityRegistryStorageArtifact.abi,

    getSigner()

  );

};



// ── Contract Factories (for deployment) ─────────────────────────────────



const getRoleManagerFactory = () => {

  return new ethers.ContractFactory(

    RoleManagerArtifact.abi,

    RoleManagerArtifact.bytecode,

    getSigner()

  );

};



const getClaimTopicsRegistryFactory = () => {

  return new ethers.ContractFactory(

    ClaimTopicsRegistryArtifact.abi,

    ClaimTopicsRegistryArtifact.bytecode,

    getSigner()

  );

};



const getTrustedIssuersRegistryFactory = () => {

  return new ethers.ContractFactory(

    TrustedIssuersRegistryArtifact.abi,

    TrustedIssuersRegistryArtifact.bytecode,

    getSigner()

  );

};



const getIdentityRegistryStorageFactory = () => {

  return new ethers.ContractFactory(

    IdentityRegistryStorageArtifact.abi,

    IdentityRegistryStorageArtifact.bytecode,

    getSigner()

  );

};



const getIdentityRegistryFactory = () => {

  return new ethers.ContractFactory(

    IdentityRegistryArtifact.abi,

    IdentityRegistryArtifact.bytecode,

    getSigner()

  );

};



const getMockIdentityFactory = () => {

  return new ethers.ContractFactory(

    MockIdentityArtifact.abi,

    MockIdentityArtifact.bytecode,

    getSigner()

  );

};



const getModularComplianceFactory = () => {

  return new ethers.ContractFactory(

    ModularComplianceArtifact.abi,

    ModularComplianceArtifact.bytecode,

    getSigner()

  );

};



const getRealEstateTokenFactory = () => {

  return new ethers.ContractFactory(

    RealEstateTokenArtifact.abi,

    RealEstateTokenArtifact.bytecode,

    getSigner()

  );

};



/**

* Parse contract revert reason from ethers error.

*/

const parseContractError = (err) => {

  if (err?.reason) return err.reason;

  if (err?.revert?.name) return `Contract reverted: ${err.revert.name}`;

  if (err?.shortMessage) return err.shortMessage;

  return err.message || "Unknown blockchain error";

};



module.exports = {

  getProvider,

  getSigner,

  getPlatformWalletAddress,

  getPlatformConfig,

  clearPlatformConfigCache,

  // Contract instances

  getTokenContract,

  getComplianceContract,

  getIdentityRegistryContract,

  getIdentityRegistryStorageContract,

  // Factories

  getRoleManagerFactory,

  getClaimTopicsRegistryFactory,

  getTrustedIssuersRegistryFactory,

  getIdentityRegistryStorageFactory,

  getIdentityRegistryFactory,

  getMockIdentityFactory,

  getModularComplianceFactory,

  getRealEstateTokenFactory,

  // Utils

  parseContractError,

};