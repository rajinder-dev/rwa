/**
 * Deploy Service - handles one-time shared infrastructure deployment
 * and per-asset RealEstateToken deployment.
 */

const PlatformConfig = require("../models/PlatformConfig");
const {
  getPlatformWalletAddress,
  clearPlatformConfigCache,
  getPlatformConfig,
  // Factories
  getRoleManagerFactory,
  getClaimTopicsRegistryFactory,
  getTrustedIssuersRegistryFactory,
  getIdentityRegistryStorageFactory,
  getIdentityRegistryFactory,
  getMockIdentityFactory,
  getModularComplianceFactory,
  getRealEstateTokenFactory,
} = require("./contractService");
const { ensureIdentityRegistered } = require("./identityService");

/**
 * Deploy shared blockchain infrastructure (one-time setup).
 * Idempotent: returns existing config if already deployed.
 *
 * Deploys: RoleManager → ClaimTopicsRegistry → TrustedIssuersRegistry
 *        → IdentityRegistryStorage → IdentityRegistry → MockIdentity
 *
 * @returns {Promise<object>} PlatformConfig document
 */
const deploySharedInfrastructure = async () => {
  // Check if already deployed
  const existing = await PlatformConfig.findOne({ key: "blockchain_infra" }).lean();
  if (existing) {
    console.log("Shared infrastructure already deployed.");
    return existing;
  }

  const platformWallet = getPlatformWalletAddress();
  console.log(`Deploying shared infrastructure from wallet: ${platformWallet}`);

  // 1. Deploy RoleManager
  console.log("1/6 Deploying RoleManager...");
  const roleManagerFactory = getRoleManagerFactory();
  const roleManager = await roleManagerFactory.deploy();
  await roleManager.waitForDeployment();
  const roleManagerAddress = await roleManager.getAddress();
  console.log(`   RoleManager deployed at: ${roleManagerAddress}`);

  // Initialize RoleManager with platform wallet as initial admin
  const rmInitTx = await roleManager.init(platformWallet);
  await rmInitTx.wait();
  console.log("   RoleManager initialized.");

  // Add platform wallet as agent on RoleManager
  const rmAgentTx = await roleManager.addAgent(platformWallet);
  await rmAgentTx.wait();
  console.log("   Platform wallet added as agent on RoleManager.");

  // 2. Deploy ClaimTopicsRegistry (no topics = permissive verification)
  console.log("2/6 Deploying ClaimTopicsRegistry...");
  const ctrFactory = getClaimTopicsRegistryFactory();
  const ctr = await ctrFactory.deploy();
  await ctr.waitForDeployment();
  const ctrAddress = await ctr.getAddress();
  const ctrInitTx = await ctr.initialize(roleManagerAddress);
  await ctrInitTx.wait();
  console.log(`   ClaimTopicsRegistry deployed at: ${ctrAddress}`);

  // 3. Deploy TrustedIssuersRegistry
  console.log("3/6 Deploying TrustedIssuersRegistry...");
  const tirFactory = getTrustedIssuersRegistryFactory();
  const tir = await tirFactory.deploy();
  await tir.waitForDeployment();
  const tirAddress = await tir.getAddress();
  const tirInitTx = await tir.initialize(roleManagerAddress);
  await tirInitTx.wait();
  console.log(`   TrustedIssuersRegistry deployed at: ${tirAddress}`);

  // 4. Deploy IdentityRegistryStorage (init takes no args, uses OwnableUpgradeable)
  console.log("4/6 Deploying IdentityRegistryStorage...");
  const irsFactory = getIdentityRegistryStorageFactory();
  const irs = await irsFactory.deploy();
  await irs.waitForDeployment();
  const irsAddress = await irs.getAddress();
  const irsInitTx = await irs.init();
  await irsInitTx.wait();
  console.log(`   IdentityRegistryStorage deployed at: ${irsAddress}`);

  // 5. Deploy IdentityRegistry (inherits its own RoleManager internally)
  console.log("5/6 Deploying IdentityRegistry...");
  const irFactory = getIdentityRegistryFactory();
  const ir = await irFactory.deploy();
  await ir.waitForDeployment();
  const irAddress = await ir.getAddress();
  // IR.init(tir, ctr, irs) — sets deployer as admin automatically
  const irInitTx = await ir.init(tirAddress, ctrAddress, irsAddress);
  await irInitTx.wait();
  console.log(`   IdentityRegistry deployed at: ${irAddress}`);

  // Add platform wallet as agent on the IR (needed for registerIdentity calls)
  const irAgentTx = await ir.addAgent(platformWallet);
  await irAgentTx.wait();
  console.log("   Platform wallet added as agent on IdentityRegistry.");

  // Bind IdentityRegistry to IdentityRegistryStorage
  const bindTx = await irs.bindIdentityRegistry(irAddress);
  await bindTx.wait();
  console.log("   IdentityRegistry bound to IdentityRegistryStorage.");

  // 6. Deploy MockIdentity
  console.log("6/6 Deploying MockIdentity...");
  const mockFactory = getMockIdentityFactory();
  const mockIdentity = await mockFactory.deploy();
  await mockIdentity.waitForDeployment();
  const mockIdentityAddress = await mockIdentity.getAddress();
  console.log(`   MockIdentity deployed at: ${mockIdentityAddress}`);

  // Save config to MongoDB
  const chainId = Number(process.env.BLOCKCHAIN_CHAIN_ID) || 31337;
  const config = await PlatformConfig.create({
    key: "blockchain_infra",
    identityRegistryAddress: irAddress,
    identityRegistryStorageAddress: irsAddress,
    claimTopicsRegistryAddress: ctrAddress,
    trustedIssuersRegistryAddress: tirAddress,
    mockIdentityAddress: mockIdentityAddress,
    roleManagerAddress: roleManagerAddress,
    platformWalletAddress: platformWallet,
    chainId,
  });

  clearPlatformConfigCache();
  console.log("\nShared infrastructure deployment complete!");
  console.log(JSON.stringify(config.toObject(), null, 2));

  return config.toObject();
};

/**
 * Deploy a RealEstateToken + ModularCompliance for a specific asset.
 * Called after admin approves the asset.
 *
 * Steps:
 *  1. Deploy ModularCompliance → init()
 *  2. Deploy RealEstateToken(identityRegistry, compliance, name, ticker)
 *  3. Bind compliance to token: compliance.bindToken(token)
 *  4. Register platform wallet identity (if not already)
 *  5. Register property on the token
 *
 * Note: Minting is NOT done here — the asset owner triggers it separately.
 *
 * @param {object} asset - Mongoose Asset document (populated)
 * @returns {Promise<{ tokenAddress, complianceAddress, registerTxHash }>}
 */
const deployAssetToken = async (asset) => {
  const platformWallet = getPlatformWalletAddress();
  const config = await getPlatformConfig();

  const assetName = asset.basicInfo?.assetName || "RWA Token";
  const ticker = asset.tokenEconomics?.ticker || "RWA";
  const totalSupply = asset.tokenEconomics?.totalSupply || 0;
  const valuation = asset.financialDetails?.totalAssetValue || 0;

  if (totalSupply <= 0) {
    throw new Error("Asset totalSupply must be greater than 0");
  }

  console.log(`\nDeploying token for asset: ${assetName} (${ticker})`);

  // 1. Deploy ModularCompliance
  console.log("1/6 Deploying ModularCompliance...");
  const complianceFactory = getModularComplianceFactory();
  const compliance = await complianceFactory.deploy();
  await compliance.waitForDeployment();
  const complianceAddress = await compliance.getAddress();
  const compInitTx = await compliance.init();
  await compInitTx.wait();
  console.log(`   ModularCompliance deployed at: ${complianceAddress}`);

  // 2. Deploy RealEstateToken
  console.log("2/6 Deploying RealEstateToken...");
  const tokenFactory = getRealEstateTokenFactory();
  const token = await tokenFactory.deploy(
    config.identityRegistryAddress,
    complianceAddress,
    assetName,
    ticker
  );
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log(`   RealEstateToken deployed at: ${tokenAddress}`);

  // 3. Bind compliance to token
  console.log("3/6 Binding compliance to token...");
  const bindTx = await compliance.bindToken(tokenAddress);
  await bindTx.wait();
  console.log("   Compliance bound to token.");

  // 4. Ensure platform wallet identity is registered
  console.log("4/6 Ensuring platform wallet identity...");
  await ensureIdentityRegistered(platformWallet, 0);
  console.log("   Platform wallet identity registered.");

  // 5. Register property
  console.log("5/6 Registering property...");
  const propertyAddress = asset.basicInfo?.completeAddress?.streetAddress || "N/A";
  const ipfsHash = asset.documentation?.regaCertificate?.fileUrl || "";
  const assetOwnerUser = asset.createdBy;

  // Get the asset owner's wallet address
  const User = require("../models/User");
  const ownerUser = await User.findById(assetOwnerUser).select("walletAddress").lean();
  const ownerWallet = ownerUser?.walletAddress || platformWallet;

  // Register asset owner identity if they have a wallet
  if (ownerWallet && ownerWallet !== platformWallet) {
    await ensureIdentityRegistered(ownerWallet, 0);
  }

  const registerTx = await token.registerProperty(
    propertyAddress,
    Math.floor(valuation),
    totalSupply,
    ipfsHash,
    ownerWallet
  );
  const registerReceipt = await registerTx.wait();
  console.log(`   Property registered | tx: ${registerReceipt.hash}`);

  // 6. Deployment complete — minting is done separately by the asset owner
  console.log("5/5 Deployment complete — owner will mint tokens separately.");

  const result = {
    tokenAddress,
    complianceAddress,
    registerTxHash: registerReceipt.hash,
  };

  console.log(`\nAsset token deployment complete:`, result);
  return result;
};

/**
 * Mint tokens for an asset to the owner's wallet.
 * Called by the asset owner after admin has approved and deployed the contract.
 *
 * @param {object} asset - Mongoose Asset document
 * @param {string} ownerWallet - Owner's wallet address to receive tokens
 * @returns {Promise<{ mintTxHash }>}
 */
const mintAssetTokenForOwner = async (asset, ownerWallet) => {
  const { getTokenContract } = require("./contractService");

  const tokenAddress = asset.deployment?.smartContract;
  if (!tokenAddress) {
    throw new Error("Asset does not have a deployed token contract");
  }

  const totalSupply = asset.tokenEconomics?.totalSupply || 0;
  if (totalSupply <= 0) {
    throw new Error("Asset totalSupply must be greater than 0");
  }

  // Ensure owner identity is registered on-chain
  await ensureIdentityRegistered(ownerWallet, 0);

  // Get the deployed token contract and mint to owner wallet
  const token = getTokenContract(tokenAddress);

  console.log(`Minting ${totalSupply} tokens to owner wallet ${ownerWallet}...`);
  const mintTx = await token.mint(ownerWallet, totalSupply);
  const mintReceipt = await mintTx.wait();
  console.log(`   Tokens minted | tx: ${mintReceipt.hash}`);

  return { mintTxHash: mintReceipt.hash };
};

module.exports = {
  deploySharedInfrastructure,
  deployAssetToken,
  mintAssetTokenForOwner,
};
