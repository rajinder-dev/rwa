const mongoose = require("mongoose");
const User = require("../models/User");
const Asset = require("../models/Asset");
const Investment = require("../models/Investment");
const Transaction = require("../models/Transaction");
const PaymentTransaction = require("../models/payment");
const Payout = require("../models/Payout");
const Portfolio = require("../models/Portfolio");
const Notification = require("../models/Notification");
const AssetCategory = require("../models/Category");
const paymentService = require("./paymentService");
const portfolioService = require("./portfolioService");
const RegaVerification = require("../models/RegaVerification");
const { sendTransactionalEmail: sendEmail } = require("./emailService");
const { getStripeClient } = require("../config/stripe");
const {
  MESSAGES,
  ASSET_VERIFICATION_STATUS,
  INVESTMENT_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  PAYOUT_STATUS,
  KYC,
  ROLES,
} = require("../applicationConstants");

const blockchainService = require("../blockchain");

const {
  getAsset,
  getPrimaryInvestments,
  getSecondaryTransactions,
  formatTransactions,
  extractDocuments,
  formatLocation,
  sum,
  calculatePercentage,
  getCurrentPayoutPeriod,
  computeDailyAccrualPayout,
} = require("../commonFunctions");

const { getSignObjectS3 } = require("../config/aws");

const { sendNotificationToUser } = require("./notificationService");

const mapPaymentMethodToInvestment = (method) => {
  if (method === PAYMENT_METHOD.CREDIT_DEBIT_CARD) return "CARD";
  if (method === PAYMENT_METHOD.CRYPTO_WALLET) return "CRYPTO";
  if (method === PAYMENT_METHOD.SAR_BANK_TRANSFER) return "BANK";
  return "CARD";
};
const notificationService = require("../services/notificationService");

async function getValidatedInvestmentContext(userId, assetId, tokenAmount) {
  const myWalletAddress = await User.findById(userId, {
    walletAddress: 1,
    kycStatus: 1,
  }).lean();
  if (!myWalletAddress?.walletAddress) {
    throw new Error("Your wallet address is not configured");
  }
  if (myWalletAddress?.kycStatus !== KYC.VERIFIED) {
    throw new Error(
      "Your KYC is not verified. Please verify your KYC to continue",
    );
  }

  const asset = await Asset.findById(assetId)
    .lean()
    .populate("createdBy", "email walletAddress");
  if (!asset) throw new Error("Asset not found");
  if (asset.status !== ASSET_VERIFICATION_STATUS[2]) {
    throw new Error("Asset is not available for investment");
  }

  const pricePerToken = asset.tokenEconomics?.tokenPriceUSD;
  if (!pricePerToken || pricePerToken <= 0) {
    throw new Error("Asset token price is not configured");
  }
  const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
  const tokensSold = asset.tokenEconomics?.tokensSold ?? 0;
  if (totalSupply === tokensSold) throw new Error("Asset is sold out");

  const availableTokens = totalSupply - tokensSold;
  if (availableTokens <= 0 || tokenAmount > availableTokens) {
    throw new Error(
      `Only ${availableTokens} tokens are available for investment`,
    );
  }

  const minimumInvestment =
    asset.financialDetails?.minimumInvestment ?? pricePerToken;
  if (tokenAmount <= 0)
    throw new Error("Token amount must be greater than zero");

  const amount = tokenAmount * pricePerToken;
  if (amount < minimumInvestment) {
    throw new Error(`Minimum investment is SAR ${minimumInvestment}`);
  }

  return {
    asset,
    myWalletAddress,
    pricePerToken,
    amount,
    availableTokens,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Idempotent primary purchase after a succeeded Stripe PaymentIntent.
 * Callable from POST /invest (card) and from payment_intent.succeeded webhook.
 */
// async function fulfillPrimaryPurchaseAfterCardPayment({
//   paymentIntentId,
//   userId,
//   investorEmail: investorEmailArg,
//   ownerEmail: ownerEmailArg,
//   waitForConcurrentFulfillment = true,
// }) {
//   const piId = String(paymentIntentId || "").trim();
//   if (!piId) throw new Error("paymentIntentId is required");
//   const userIdStr = String(userId || "").trim();
//   if (!mongoose.Types.ObjectId.isValid(userIdStr)) {
//     throw new Error("Invalid userId");
//   }
//   const userObjectId = new mongoose.Types.ObjectId(userIdStr);

//   const populateInvestment = (inv) =>
//     Investment.findById(inv._id)
//       .populate("assetId", "basicInfo.assetName financialDetails tokenEconomics")
//       .populate("userId", "firstName lastName email")
//       .lean();

//   const existingInv = await Investment.findOne({ stripePaymentIntentId: piId }).lean();
//   if (existingInv) {
//     if (String(existingInv.userId) !== userIdStr) {
//       throw new Error("Payment intent user mismatch");
//     }
//     const invPop = await populateInvestment(existingInv);
//     const txn =
//       (await Transaction.findOne({ stripePaymentIntentId: piId })) ||
//       (await Transaction.findOne({
//         assetId: existingInv.assetId,
//         toUserId: existingInv.userId,
//         type: "PRIMARY_PURCHASE",
//         tokens: existingInv.tokensPurchased,
//       }));
//     return {
//       alreadyFulfilled: true,
//       skipped: false,
//       investment: invPop,
//       transaction: txn,
//       txHash: existingInv.txHash || null,
//     };
//   }

//   const stripe = getStripeClient();
//   const paymentIntent = await stripe.paymentIntents.retrieve(piId, {
//     expand: ["latest_charge.payment_method_details.card"],
//   });
//   if (paymentIntent.status !== "succeeded") {
//     throw new Error(`Card payment is not completed. Stripe status: ${paymentIntent.status}`);
//   }

//   const metadata = paymentIntent.metadata || {};
//   if (!metadata.userId || String(metadata.userId) !== userIdStr) {
//     throw new Error("Payment intent user mismatch");
//   }
//   if (!metadata.assetId || !mongoose.Types.ObjectId.isValid(String(metadata.assetId))) {
//     throw new Error("Invalid payment intent metadata: assetId");
//   }
//   if (metadata.tokenAmount == null || metadata.tokenAmount === "") {
//     throw new Error("Invalid payment intent metadata: tokenAmount");
//   }

//   const assetId = String(metadata.assetId);
//   const tokenAmount = Number(metadata.tokenAmount);
//   if (!Number.isFinite(tokenAmount) || tokenAmount <= 0) {
//     throw new Error("Invalid token amount on payment intent");
//   }

//   const { asset, myWalletAddress, pricePerToken, amount } =
//     await getValidatedInvestmentContext(userObjectId, assetId, tokenAmount);

//   const amountMinor = Math.round(Number(amount) * 100);
//   if (
//     paymentIntent.amount !== amountMinor ||
//     String(paymentIntent.currency || "").toLowerCase() !== "sar"
//   ) {
//     throw new Error("Stripe payment amount/currency mismatch");
//   }

//   if (metadata.amountSar != null) {
//     const diff = Math.abs(Number(metadata.amountSar) - Number(amount));
//     if (diff > 0.02) {
//       throw new Error("Stripe payment amount mismatch with asset pricing");
//     }
//   }

//   const paymentRow = await PaymentTransaction.findOne({
//     transactionId: piId,
//     paymentMethod: "CARD",
//   });
//   if (!paymentRow) {
//     throw new Error("Payment record not found for this card payment");
//   }
//   if (String(paymentRow.userId) !== userIdStr) {
//     throw new Error("Payment record user mismatch");
//   }
//   if (paymentRow.status !== PAYMENT_STATUS[1]) {
//     throw new Error("Payment is not completed");
//   }

//   const claimResult = await PaymentTransaction.findOneAndUpdate(
//     {
//       transactionId: piId,
//       paymentMethod: "CARD",
//       status: PAYMENT_STATUS[1],
//       $or: [
//         { primaryFulfillmentAt: { $exists: false } },
//         { primaryFulfillmentAt: null }
//       ]
//     },
//     { $set: { primaryFulfillmentAt: new Date() } },
//     { new: true }
//   );
//   if (!claimResult) {
//     if (waitForConcurrentFulfillment) {
//       for (let i = 0; i < 25; i++) {
//         await sleep(100);
//         const inv = await Investment.findOne({ stripePaymentIntentId: piId }).lean();
//         if (inv) {
//           if (String(inv.userId) !== userIdStr) {
//             throw new Error("Payment intent user mismatch");
//           }
//           const invPop = await populateInvestment(inv);
//           const txn = await Transaction.findOne({ stripePaymentIntentId: piId });
//           return {
//             alreadyFulfilled: true,
//             skipped: false,
//             investment: invPop,
//             transaction: txn,
//             txHash: inv.txHash || null,
//           };
//         }
//       }
//       throw new Error(
//         "Investment is still being processed. Please wait a moment and check your portfolio."
//       );
//     }
//     return {
//       alreadyFulfilled: false,
//       skipped: true,
//       investment: null,
//       transaction: null,
//       txHash: null,
//     };
//   }

//   const investorEmail =
//     investorEmailArg ||
//     (await User.findById(userObjectId).select("email").lean())?.email;
//   const ownerEmail =
//     ownerEmailArg ||
//     asset.createdBy?.email ||
//     (await User.findById(asset.createdBy?._id || asset.createdBy).select("email").lean())?.email;

//   let transaction = await Transaction.findOne({ stripePaymentIntentId: piId });
//   if (!transaction) {
//     try {
//       transaction = await Transaction.create({
//         assetId,
//         fromUserId: asset.createdBy?._id || asset.createdBy,
//         toUserId: userObjectId,
//         tokens: tokenAmount,
//         tokenPrice: pricePerToken,
//         totalAmount: amount,
//         txHash: null,
//         type: "PRIMARY_PURCHASE",
//         status: "PENDING",
//         stripePaymentIntentId: piId,
//       });
//     } catch (e) {
//       if (e.code === 11000) {
//         transaction = await Transaction.findOne({ stripePaymentIntentId: piId });
//       } else {
//         await PaymentTransaction.updateOne(
//           { transactionId: piId, paymentMethod: "CARD" },
//           { $unset: { primaryFulfillmentAt: "" } }
//         ).catch(() => {});
//         throw e;
//       }
//     }
//   }

//   let txHash = null;
//   let fulfillmentCommitted = false;
//   try {
//     if (process.env.BLOCKCHAIN_USE_REAL_API === "true") {
//       await blockchainService.ensureIdentityRegistered(myWalletAddress.walletAddress, 0);
//       const ownerWallet = asset.createdBy?.walletAddress || null;
//       const onChainResult = await blockchainService.transferTokens(
//         assetId,
//         ownerWallet,
//         myWalletAddress.walletAddress,
//         tokenAmount
//       );
//       if (onChainResult?.txHash) {
//         txHash = onChainResult.txHash;
//         await Transaction.findByIdAndUpdate(transaction._id, {
//           txHash: onChainResult.txHash,
//           blockNumber: onChainResult.blockNumber,
//           status: onChainResult.status === "CONFIRMED" ? "CONFIRMED" : "PENDING",
//         });
//       }
//     }
//     await portfolioService.ensureTreasuryInitialized(assetId);
//     await portfolioService.transfer(asset.createdBy, userObjectId, assetId, tokenAmount);
//     fulfillmentCommitted = true;

//     const updatedAsset = await Asset.findByIdAndUpdate(
//       assetId,
//       { $inc: { "tokenEconomics.tokensSold": tokenAmount } },
//       { new: true }
//     );

//     const tokensSoldUpdated = updatedAsset.tokenEconomics.tokensSold;
//     const totalSupplyUpdated = updatedAsset.tokenEconomics.totalSupply;
//     if (tokensSoldUpdated >= totalSupplyUpdated) {
//       await Asset.findByIdAndUpdate(
//         assetId,
//         { status: ASSET_VERIFICATION_STATUS[4] },
//         { new: true }
//       );
//     }

//     let investment;
//     try {
//       investment = await Investment.create({
//         userId: userObjectId,
//         assetId,
//         tokensPurchased: tokenAmount,
//         amountPaid: amount,
//         paymentMethod: "CARD",
//         txHash: txHash || undefined,
//         paymentId: paymentRow._id,
//         stripePaymentIntentId: piId,
//       });
//     } catch (e) {
//       if (e.code === 11000 && e.keyPattern?.stripePaymentIntentId) {
//         const inv = await Investment.findOne({ stripePaymentIntentId: piId }).lean();
//         if (inv) {
//           if (String(inv.userId) !== userIdStr) {
//             throw new Error("Payment intent user mismatch");
//           }
//           const invPop = await populateInvestment(inv);
//           return {
//             alreadyFulfilled: true,
//             skipped: false,
//             investment: invPop,
//             transaction: await Transaction.findOne({ stripePaymentIntentId: piId }),
//             txHash: inv.txHash || txHash,
//           };
//         }
//       }
//       throw e;
//     }

//     const invPop = await populateInvestment(investment);

//     if (investorEmail && ownerEmail) {
//       await Promise.all([
//         sendEmail({
//           to: investorEmail,
//           subject: "Investment Successful",
//           text: `You have invested ${tokenAmount} tokens in the ${asset.basicInfo?.assetName} asset.`,
//         }).catch((err) => {
//           console.log("Error sending email to investor while fulfilling investment", err);
//         }),
//         sendEmail({
//           to: ownerEmail,
//           subject: "Investment Successful",
//           text: `Investor ${investorEmail} has invested ${tokenAmount} tokens in your ${asset.basicInfo?.assetName} asset.`,
//         }).catch((err) => {
//           console.log("Error sending email to owner while fulfilling investment", err);
//         }),
//       ]);
//     }

//     return {
//       alreadyFulfilled: false,
//       skipped: false,
//       investment: invPop,
//       transaction,
//       txHash,
//     };
//   } catch (err) {
//     if (!fulfillmentCommitted) {
//       await PaymentTransaction.updateOne(
//         { transactionId: piId, paymentMethod: "CARD" },
//         { $unset: { primaryFulfillmentAt: "" } }
//       ).catch(() => {});
//     }
//     throw err;
//   }
// }
async function fulfillPrimaryPurchaseAfterCardPayment({
  paymentIntentId,
  userId,
  investorEmail: investorEmailArg,
  ownerEmail: ownerEmailArg,
  ownerId: ownerIdArg,
}) {
  const piId = String(paymentIntentId || "").trim();
  if (!piId) throw new Error("paymentIntentId is required");

  const userIdStr = String(userId || "").trim();
  if (!mongoose.Types.ObjectId.isValid(userIdStr)) {
    throw new Error("Invalid userId");
  }
  const userObjectId = new mongoose.Types.ObjectId(userIdStr);

  const populateInvestment = (inv) =>
    Investment.findById(inv._id)
      .populate(
        "assetId",
        "basicInfo.assetName financialDetails tokenEconomics",
      )
      .populate("userId", "firstName lastName email")
      .lean();

  // ✅ STEP 1: Idempotency check
  const existingInv = await Investment.findOne({
    stripePaymentIntentId: piId,
  }).lean();

  if (existingInv) {
    if (String(existingInv.userId) !== userIdStr) {
      throw new Error("Payment intent user mismatch");
    }

    const invPop = await populateInvestment(existingInv);
    const txn = await Transaction.findOne({
      stripePaymentIntentId: piId,
    });

    return {
      alreadyFulfilled: true,
      skipped: false,
      investment: invPop,
      transaction: txn,
      txHash: existingInv.txHash || null,
    };
  }

  // ✅ STEP 2: Stripe validation
  const stripe = getStripeClient();
  // const paymentIntent = await stripe.paymentIntents.retrieve(piId);

  const owner = await User.findById(ownerIdArg);

  if (!owner?.stripeAccountId) {
    throw new Error("Owner Stripe account not found");
  }
  const paymentIntent = await stripe.paymentIntents.retrieve(
    piId,
    {},
    {
      stripeAccount: owner.stripeAccountId,
    },
  );

  if (paymentIntent.status !== "succeeded") {
    throw new Error(`Payment not completed: ${paymentIntent.status}`);
  }

  const metadata = paymentIntent.metadata || {};
  if (String(metadata.userId) !== userIdStr) {
    throw new Error("Payment intent user mismatch");
  }

  const assetId = String(metadata.assetId);
  const tokenAmount = Number(metadata.tokenAmount);

  if (!assetId || !tokenAmount || tokenAmount <= 0) {
    throw new Error("Invalid metadata");
  }

  // ✅ STEP 3: Business validation
  const { asset, myWalletAddress, pricePerToken, amount } =
    await getValidatedInvestmentContext(userObjectId, assetId, tokenAmount);

  // ✅ STEP 4: Payment validation
  const paymentRow = await PaymentTransaction.findOne({
    transactionId: piId,
    paymentMethod: "CARD",
  });

  if (!paymentRow) throw new Error("Payment record not found");
  if (String(paymentRow.userId) !== userIdStr) {
    throw new Error("Payment user mismatch");
  }
  if (paymentRow.status !== PAYMENT_STATUS[1]) {
    throw new Error("Payment not completed");
  }

  // ✅ STEP 5: Atomic lock with timeout
  const LOCK_TIMEOUT = 5 * 60 * 1000;

  const claimResult = await PaymentTransaction.findOneAndUpdate(
    {
      transactionId: piId,
      paymentMethod: "CARD",
      status: PAYMENT_STATUS[1],
      $or: [
        { primaryFulfillmentAt: { $exists: false } },
        { primaryFulfillmentAt: null },
        { primaryFulfillmentAt: { $lt: new Date(Date.now() - LOCK_TIMEOUT) } },
      ],
    },
    { $set: { primaryFulfillmentAt: new Date() } },
    { new: true },
  );

  // 🔴 If another process is handling it
  if (!claimResult) {
    const inv = await Investment.findOne({
      stripePaymentIntentId: piId,
    }).lean();

    if (inv) {
      const invPop = await populateInvestment(inv);
      const txn = await Transaction.findOne({
        stripePaymentIntentId: piId,
      });

      return {
        alreadyFulfilled: true,
        skipped: false,
        investment: invPop,
        transaction: txn,
        txHash: inv.txHash || null,
      };
    }

    return {
      skipped: true,
      status: "PROCESSING",
      message: "Investment is being processed. Please check shortly.",
    };
  }

  // ✅ STEP 6: Create transaction (idempotent)
  let transaction = await Transaction.findOne({
    stripePaymentIntentId: piId,
  });

  if (!transaction) {
    try {
      transaction = await Transaction.create({
        assetId,
        fromUserId: asset.createdBy,
        toUserId: userObjectId,
        tokens: tokenAmount,
        tokenPrice: pricePerToken,
        totalAmount: amount,
        type: "PRIMARY_PURCHASE",
        status: "PENDING",
        stripePaymentIntentId: piId,
      });
    } catch (e) {
      if (e.code === 11000) {
        transaction = await Transaction.findOne({
          stripePaymentIntentId: piId,
        });
      } else {
        throw e;
      }
    }
  }

  // ✅ STEP 7: Blockchain (async, non-blocking)
  if (process.env.BLOCKCHAIN_USE_REAL_API === "true") {
    try {
      await blockchainService.ensureIdentityRegistered(
        myWalletAddress.walletAddress,
        0,
      );
      const ownerWallet = asset.createdBy?.walletAddress || null;
      const onChainResult = await blockchainService.transferTokens(
        assetId,
        ownerWallet,
        myWalletAddress.walletAddress,
        tokenAmount,
      );
      if (onChainResult?.txHash) {
        await Transaction.findByIdAndUpdate(transaction._id, {
          txHash: onChainResult.txHash,
          blockNumber: onChainResult.blockNumber,
          status:
            onChainResult.status === "CONFIRMED" ? "CONFIRMED" : "PENDING",
        });
      }
    } catch (bcErr) {
      console.warn("On-chain primary transfer failed :", bcErr.message);
      throw new Error(`On-chain primary transfer failed: ${bcErr.message}`);
    }
  }

  let fulfillmentCommitted = false;

  try {
    // ✅ STEP 8: Portfolio update
    await portfolioService.ensureTreasuryInitialized(assetId);
    await portfolioService.transfer(
      asset.createdBy,
      userObjectId,
      assetId,
      tokenAmount,
    );

    fulfillmentCommitted = true;

    // ✅ STEP 9: Update asset
    const updatedAsset = await Asset.findByIdAndUpdate(
      assetId,
      { $inc: { "tokenEconomics.tokensSold": tokenAmount } },
      { new: true },
    );

    if (
      updatedAsset.tokenEconomics.tokensSold >=
      updatedAsset.tokenEconomics.totalSupply
    ) {
      await Asset.findByIdAndUpdate(assetId, {
        status: ASSET_VERIFICATION_STATUS[4],
      });
    }

    // ✅ STEP 10: Create investment
    let investment;
    try {
      investment = await Investment.create({
        userId: userObjectId,
        assetId,
        tokensPurchased: tokenAmount,
        amountPaid: amount,
        paymentMethod: "CARD",
        paymentId: paymentRow._id,
        stripePaymentIntentId: piId,
      });
    } catch (e) {
      if (e.code === 11000) {
        investment = await Investment.findOne({
          stripePaymentIntentId: piId,
        });
      } else {
        throw e;
      }
    }

    const invPop = await populateInvestment(investment);

    // ✅ STEP 11: Email (queue-based → non-blocking assumed)
    const investorEmail = investorEmailArg || invPop.userId.email;
    const ownerEmail = ownerEmailArg || asset.createdBy.email;
    const ownerId = ownerIdArg;

    if (investorEmail && ownerEmail) {
      await Promise.all([
        sendEmail({
          to: investorEmail,
          subject: "Investment Successful",
          text: `You have invested ${tokenAmount} tokens in the ${asset.basicInfo?.assetName} asset.`,
        }).catch((err) => {
          console.log(
            "Error sending email to investor while fulfilling investment",
            err,
          );
        }),
        sendEmail({
          to: ownerEmail,
          subject: "Investment Successful",
          text: `Investor ${investorEmail} has invested ${tokenAmount} tokens in your ${asset.basicInfo?.assetName} asset.`,
        }).catch((err) => {
          console.log(
            "Error sending email to owner while fulfilling investment",
            err,
          );
        }),
        sendNotificationToUser(
          userId,
          "Property",
          `You have invested ${tokenAmount} tokens in the ${asset.basicInfo?.assetName} asset`,
          "Property Investment.",
        ).catch((err) => {
          console.log("Error sending notification to investor", err);
        }),
        sendNotificationToUser(
          ownerId,
          "Property",
          `Investor ${investorEmail} has invested ${tokenAmount} tokens in your ${asset.basicInfo?.assetName} asset.`,
          "Property Investment",
        ).catch((err) => {
          console.log("Error sending notification to owner", err);
        }),
      ]);
    }

    return {
      alreadyFulfilled: false,
      skipped: false,
      investment: invPop,
      transaction,
    };
  } catch (err) {
    if (!fulfillmentCommitted) {
      await PaymentTransaction.updateOne(
        { transactionId: piId },
        { $unset: { primaryFulfillmentAt: "" } },
      ).catch(() => {});
    }
    throw err;
  }
}

const createStripePaymentIntent = async (req) => {
  try {
    const userId = req.user.id;
    const { assetId, tokenAmount, ownerId } = req.body;

    const owner = await User.findById(ownerId);
    if (!owner?.stripeAccountId) {
      throw new Error("Asset owner has not connected Stripe");
    }

    const { asset, pricePerToken, amount } =
      await getValidatedInvestmentContext(userId, assetId, tokenAmount);

    const stripe = getStripeClient();

    const stripeAccount = await stripe.accounts.retrieve(owner.stripeAccountId);
    if (!stripeAccount.charges_enabled) {
      throw new Error("Owner Stripe not verified");
    }
    const amountMinor = Math.round(Number(amount) * 100);
    // const paymentIntent = await stripe.paymentIntents.create({
    //   amount: amountMinor,
    //   currency: "sar",
    //   automatic_payment_methods: { enabled: true },
    //   transfer_data: {
    //     destination: owner.stripeAccountId,
    //   },
    //   on_behalf_of: owner.stripeAccountId,
    //   metadata: {
    //     userId: String(userId),
    //     assetId: String(assetId),
    //     tokenAmount: String(tokenAmount),
    //     amountSar: String(amount),
    //     ownerId: String(owner.stripeAccountId),
    //   },
    //   description: `Investment in ${asset?.basicInfo?.assetName || "asset"}`,
    // });
    // DIRECT CHARGE
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: amountMinor,
        currency: "sar",
        automatic_payment_methods: {
          enabled: true,
        },
        metadata: {
          userId: String(userId),
          assetId: String(assetId),
          tokenAmount: String(tokenAmount),
          amountSar: String(amount),
          ownerId: String(owner._id),
        },

        description: `Investment in ${asset?.basicInfo?.assetName || "asset"}`,
      },
      {
        stripeAccount: owner.stripeAccountId,
      },
    );

    return {
      message: "Stripe payment intent created successfully",
      data: {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
        amount: paymentIntent.amount,
        amountSar: amount,
        currency: paymentIntent.currency,
        assetId,
        tokenAmount,
        pricePerToken,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to create Stripe payment intent");
  }
};

// ✅ Register function
const getMyNotifications = async (req, res) => {
  try {
    return await notificationService.getMyNotifications(req, res);
    // let page = parseInt(req.query.page) || 1; // default page = 1
    // let limit = parseInt(req.query.limit) || 10; // default limit = 10

    // let skip = (page - 1) * limit;

    // const notifications = await Notification.find({ userId: req.user.id })
    //   .sort({ createdAt: -1 })
    //   .skip(skip)
    //   .limit(limit);

    // const total = await Notification.countDocuments({ userId: req.user.id });

    // return {
    //   message: "Notifications fetched successfully",
    //   data: {
    //     total,
    //     page: Number(page),
    //     limit: Number(limit),
    //     pages: Math.ceil(total / limit),
    //     notifications,
    //   },
    // };
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

const markNotificationRead = async (req, res) => {
  try {
    return await notificationService.markNotificationRead(req, res);
    // const notificationId = req.body.notificationId;
    // const userId = req.user.id; // logged-in user

    // // Update only user's notification
    // const updated = await Notification.findOneAndUpdate(
    //   { _id: notificationId, userId },
    //   { $set: { isRead: true } },
    //   { new: true, projection: { __v: 0 } }
    // ).lean();

    // if (!updated) {
    //   throw new Error(error.message || "Notification not found.");
    // }

    // return {
    //   success: true,
    //   message: "Notification marked as read",
    // };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    return await notificationService.markAllNotificationsRead(req, res);
    // const userId = req.user.id;

    // // Bulk update all unread notifications for this user
    // const result = await Notification.updateMany(
    //   { userId, isRead: false },
    //   { $set: { isRead: true } }
    // );

    // return {
    //   success: true,
    //   message: "All notifications marked as read",
    //   updatedCount: result.modifiedCount,
    // };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

// -------------------------------------------------------
// GET ACTIVE ASSETS (for View & Invest - investor marketplace)
// -------------------------------------------------------
const getActiveAssets = async (req) => {
  try {
    const { category, search, page = 1, limit = 12 } = req.query;

    const filter = { status: ASSET_VERIFICATION_STATUS[2] };

    if (category && category !== "All" && category.trim()) {
      const cat = await AssetCategory.findOne({
        name: new RegExp(`^${category.trim()}$`, "i"),
      });
      if (cat) filter.assetCategory = cat._id;
    }

    if (search && search.trim()) {
      filter["basicInfo.assetName"] = new RegExp(
        search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = Math.min(parseInt(limit) || 12, 50);

    const [assets, total] = await Promise.all([
      Asset.find(filter)
        .populate("assetCategory", "name")
        .populate("basicInfo.completeAddress.country", "name")
        .populate("basicInfo.completeAddress.state", "name")
        .populate("basicInfo.completeAddress.city", "name")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),

      Asset.countDocuments(filter),
    ]);

    const assetIds = assets.map((a) => a._id);
    const tokensSoldAgg = await Investment.aggregate([
      { $match: { assetId: { $in: assetIds } } },
      { $group: { _id: "$assetId", total: { $sum: "$tokensPurchased" } } },
    ]);
    const tokensSoldMap = Object.fromEntries(
      tokensSoldAgg.map((t) => [t._id.toString(), t.total]),
    );

    // const data = assets.map((a) => {
    //   const country = a.basicInfo?.completeAddress?.country;
    //   const state = a.basicInfo?.completeAddress?.state;
    //   const city = a.basicInfo?.completeAddress?.city;
    //   const location = [city?.name, state?.name, country?.name]
    //     .filter(Boolean)
    //     .join(", ") || "-";

    //   const categoryName = a.assetCategory?.name || "-";
    //   const propertyType = a.basicInfo?.propertySpecifications?.propertyType || null;

    //   const tokensSold =
    //     a.tokenEconomics?.tokensSold != null
    //       ? a.tokenEconomics.tokensSold
    //       : (tokensSoldMap[a._id.toString()] || 0);

    //   return {
    //     _id: a._id,
    //     assetName: a.basicInfo?.assetName,
    //     description: a.basicInfo?.description,
    //     location,
    //     category: categoryName,
    //     propertyType,
    //     status: a.status,
    //     mainImage: a.assetImages?.mainImage?.fileUrl || null,
    //     expectedROI: a.financialDetails?.expectedROI ?? null,
    //     yield: a.financialDetails?.rentalYield ?? null,
    //     totalAssetValue: a.financialDetails?.totalAssetValue ?? null,
    //     totalSupply: a.tokenEconomics?.totalSupply ?? null,
    //     tokensSold,
    //     pricePerToken: a.tokenEconomics?.tokenPriceUSD ?? null,
    //     minimumInvestment: a.financialDetails?.minimumInvestment ?? a.tokenEconomics?.tokenPriceUSD ?? null,
    //   };
    // });
    const data = await Promise.all(
      assets.map(async (a) => {
        const country = a.basicInfo?.completeAddress?.country;
        const state = a.basicInfo?.completeAddress?.state;
        const city = a.basicInfo?.completeAddress?.city;

        const location =
          [city?.name, state?.name, country?.name].filter(Boolean).join(", ") ||
          "-";

        const categoryName = a.assetCategory?.name || "-";
        const propertyType =
          a.basicInfo?.propertySpecifications?.propertyType || null;

        const tokensSold =
          a.tokenEconomics?.tokensSold != null
            ? a.tokenEconomics.tokensSold
            : tokensSoldMap[a._id.toString()] || 0;

        // 🔥 SIGN MAIN IMAGE
        let mainImage = null;

        if (a.assetImages?.mainImage?.fileUrl) {
          const signed = await getSignObjectS3(a.assetImages.mainImage.fileUrl);
          mainImage = signed?.signedUrl || null;
        }

        return {
          _id: a._id,
          assetName: a.basicInfo?.assetName,
          description: a.basicInfo?.description,
          location,
          category: categoryName,
          propertyType,
          status: a.status,
          mainImage, // ✅ signed URL
          expectedROI: a.financialDetails?.expectedROI ?? null,
          yield: a.financialDetails?.rentalYield ?? null,
          totalAssetValue: a.financialDetails?.totalAssetValue ?? null,
          totalSupply: a.tokenEconomics?.totalSupply ?? null,
          tokensSold,
          pricePerToken: a.tokenEconomics?.tokenPriceUSD ?? null,
          minimumInvestment:
            a.financialDetails?.minimumInvestment ??
            a.tokenEconomics?.tokenPriceUSD ??
            null,
        };
      }),
    );

    return {
      message: "Assets fetched successfully",
      data: {
        assets: data,
        pagination: {
          page: parseInt(page) || 1,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch assets");
  }
};

// -------------------------------------------------------
// GET ASSET BY ID (for View & Invest - single asset details)
// -------------------------------------------------------
const getAssetById = async (req) => {
  try {
    const { assetId } = req.params;
    const userId = req.user.id;

    if (!assetId) throw new Error("Asset ID is required");

    const asset = await Asset.findOne({
      _id: assetId,
      status: ASSET_VERIFICATION_STATUS[2],
    })
      .populate("assetCategory", "name description")
      .populate("basicInfo.completeAddress.country", "name")
      .populate("basicInfo.completeAddress.state", "name")
      .populate("basicInfo.completeAddress.city", "name")
      .populate("createdBy", "nafathStatus verifiedByVARA stripeAccountId")
      .lean();

    if (!asset) throw new Error("Asset not found");

    // 📍 Location
    const streelAddress = asset.basicInfo?.completeAddress?.streetAddress;
    const country = asset.basicInfo?.completeAddress?.country;
    const state = asset.basicInfo?.completeAddress?.state;
    const city = asset.basicInfo?.completeAddress?.city;

    const location =
      [streelAddress, city?.name, state?.name, country?.name]
        .filter(Boolean)
        .join(", ") || "-";

    // 👁️ Viewed logic
    const viewedIds = (asset.viewedBy || []).map((id) =>
      id && id.toString ? id.toString() : String(id),
    );

    if (!viewedIds.includes(userId)) {
      await Asset.updateOne(
        { _id: assetId },
        { $addToSet: { viewedBy: new mongoose.Types.ObjectId(userId) } },
      );
    }

    // =========================
    // 🔥 DOCUMENTS (FILES ARRAY)
    // =========================
    const files = [];

    // SPV
    const spvDocument = asset.spvDetails?.spvDocuments[0];

    if (spvDocument?.fileUrl) {
      const signed = await getSignObjectS3(spvDocument.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "spvDocument",
          ...spvDocument,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // Title Deed
    const titleDeed = asset.documentation?.titleDeed;

    if (titleDeed?.fileUrl) {
      const signed = await getSignObjectS3(titleDeed.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "titleDeed",
          ...titleDeed,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // Legal Documents
    const legalDocuments = asset.documentation?.legalDocuments || [];

    const signedLegalDocs = await Promise.all(
      legalDocuments.map(async (doc) => {
        if (!doc?.fileUrl) return null;

        const signed = await getSignObjectS3(doc.fileUrl);
        if (!signed?.signedUrl) return null;

        return {
          type: "legalDocument",
          ...doc,
          fileUrl: signed.signedUrl,
        };
      }),
    );

    files.push(...signedLegalDocs.filter(Boolean));

    const regaCertificate = asset.documentation?.regaCertificate;
    if (regaCertificate?.fileUrl) {
      const signed = await getSignObjectS3(regaCertificate.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "regaCertificate",
          ...regaCertificate,
          fileUrl: signed.signedUrl,
        });
      }
    }

    const valuationReport = asset.financialDetails?.valuationReport;
    if (valuationReport?.fileUrl) {
      const signed = await getSignObjectS3(valuationReport.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "valuationReport",
          ...valuationReport,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // =========================
    // 🔍 VERIFICATIONS
    // =========================
    const nafathVerification = asset.createdBy.nafathStatus;
    const varaVerification = asset.createdBy.verifiedByVARA;
    const regaVerification = await RegaVerification.findOne(
      { assetId: assetId },
      { status: 1 },
    );
    const regaStatus = regaVerification?.status;
    const taufeeqVerification =
      asset.financialDetails?.isValuationReportVerified;

    const verification = {
      nafath: nafathVerification || null,
      vara: varaVerification || null,
      rega: regaStatus || null,
      taufeeq: taufeeqVerification || null,
    };

    // =========================
    // 🖼️ MAIN IMAGE SIGNED
    // =========================

    if (asset.assetImages?.mainImage?.fileUrl) {
      const signed = await getSignObjectS3(asset.assetImages.mainImage.fileUrl);

      asset.assetImages.mainImage.fileUrl =
        signed?.signedUrl || asset.assetImages.mainImage.fileUrl;
    }
    if (Array.isArray(asset.assetImages?.galleryImages)) {
      asset.assetImages.galleryImages = await Promise.all(
        asset.assetImages.galleryImages.map(async (img) => {
          if (!img?.fileUrl) return img;

          const signed = await getSignObjectS3(img.fileUrl);

          return {
            ...img,
            fileUrl: signed?.signedUrl || img.fileUrl,
          };
        }),
      );
    }

    const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
    // const tokensSold = asset.tokenEconomics?.tokensSold ?? 0;

    const oidAsset = new mongoose.Types.ObjectId(assetId);
    const [invStats] = await Investment.aggregate([
      { $match: { assetId: oidAsset } },
      {
        $group: {
          _id: null,
          tokensSold: { $sum: "$tokensPurchased" },
          investorIds: { $addToSet: "$userId" },
        },
      },
      {
        $project: {
          _id: 0,
          tokensSold: 1,
          currentInvestors: { $size: "$investorIds" },
        },
      },
    ]);

    let tokensSold = invStats?.tokensSold ?? 0;
    if (totalSupply > 0 && tokensSold > totalSupply) {
      tokensSold = totalSupply;
    }
    const tokensAvailable = Math.max(0, totalSupply - tokensSold);
    const investmentProgressPercent =
      totalSupply > 0 ? Math.round((tokensSold / totalSupply) * 1000) / 10 : 0;

    const investmentProgress = {
      totalSupply,
      tokensSold: Math.round(tokensSold * 10000) / 10000,
      tokensAvailable: Math.round(tokensAvailable * 10000) / 10000,
      investmentProgressPercent,
      currentInvestors: invStats?.currentInvestors ?? 0,
    };

    const stripeAccountId = asset.createdBy.stripeAccountId;

    return {
      message: "Asset fetched successfully",
      data: {
        ...asset,
        location, // ✅ signed
        documents: files, // ✅ all docs
        verification, // ✅ all verifications
        investmentProgress,
        stripeAccountId,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch asset");
  }
};
// const getAssetById = async (req) => {
//   try {
//     const { assetId } = req.params;
//     const userId = req.user.id;
//     if (!assetId) throw new Error("Asset ID is required");

//     const asset = await Asset.findOne({
//       _id: assetId,
//       status: ASSET_VERIFICATION_STATUS[1],
//     })
//       .populate("assetCategory", "name description")
//       .populate("basicInfo.completeAddress.country", "name")
//       .populate("basicInfo.completeAddress.state", "name")
//       .populate("basicInfo.completeAddress.city", "name")
//       .lean();

//     if (!asset) throw new Error("Asset not found");

//     const country = asset.basicInfo?.completeAddress?.country;
//     const state = asset.basicInfo?.completeAddress?.state;
//     const city = asset.basicInfo?.completeAddress?.city;
//     const location = [city?.name, state?.name, country?.name]
//       .filter(Boolean)
//       .join(", ") || "-";

//     const viewedIds = (asset.viewedBy || []).map((id) =>
//       id && id.toString ? id.toString() : String(id)
//     );
//     const alreadyViewed = viewedIds.includes(userId);

//     if (!alreadyViewed) {
//       await Asset.updateOne(
//         { _id: assetId },
//         { $addToSet: { viewedBy: new mongoose.Types.ObjectId(userId) } }
//       );
//     }

//     return {
//       message: "Asset fetched successfully",
//       data: {
//         ...asset,
//         location,
//       },
//     };
//   } catch (err) {
//     throw new Error(err.message || "Failed to fetch asset");
//   }
// };

// -------------------------------------------------------
// CREATE INVESTMENT (invest in asset + process payment)
// -------------------------------------------------------
const createInvestment = async (req) => {
  try {
    const userId = req.user.id;
    const investorEmail = req.user.email;
    const {
      assetId,
      tokenAmount,
      paymentMethod,
      cryptoTransactionHash,
      cardToken,
      paymentIntentId,
    } = req.body;

    const { asset, myWalletAddress, pricePerToken, amount } =
      await getValidatedInvestmentContext(userId, assetId, tokenAmount);
    const ownerEmail = asset.createdBy.email;
    const ownerId = asset.createdBy._id;
    const toWallet = asset.createdBy?.walletAddress || null;
    if (
      paymentMethod === PAYMENT_METHOD.CREDIT_DEBIT_CARD &&
      (!paymentIntentId || !String(paymentIntentId).trim())
    ) {
      throw new Error("paymentIntentId is required for card investment");
    }
    const paymentResult = await paymentService.processPayment(
      {
        userId,
        assetId,
        ownerId,
        tokenAmount,
        pricePerToken,
        amount,
        fromWallet: myWalletAddress?.walletAddress,
        toWallet,
        cryptoTransactionHash,
        cardToken,
        paymentIntentId,
      },
      amount,
      paymentMethod,
    );

    if (!paymentResult.success) {
      throw new Error(paymentResult.message);
    }

    let txHash =
      paymentMethod === PAYMENT_METHOD.CRYPTO_WALLET
        ? paymentResult.data.reference || null
        : paymentMethod === PAYMENT_METHOD.CREDIT_DEBIT_CARD
          ? paymentResult.data.reference || null
          : paymentMethod === PAYMENT_METHOD.SAR_BANK_TRANSFER
            ? paymentResult.data.reference || null
            : null;

    const isCardCompleted =
      paymentMethod === PAYMENT_METHOD.CREDIT_DEBIT_CARD &&
      paymentResult.data.status === PAYMENT_STATUS[1];

    let transaction = null;
    let investment = null;

    if (isCardCompleted) {
      const fr = await fulfillPrimaryPurchaseAfterCardPayment({
        paymentIntentId,
        userId,
        investorEmail,
        ownerEmail,
        ownerId,
        waitForConcurrentFulfillment: true,
      });
      if (fr.skipped) {
        throw new Error(
          "Investment is still being finalized. Please refresh your portfolio in a moment.",
        );
      }
      transaction = fr.transaction;
      investment = fr.investment;
      txHash = fr.txHash ?? txHash;
    } else {
      transaction = await Transaction.create({
        assetId,
        fromUserId: asset.createdBy,
        toUserId: userId,
        tokens: tokenAmount,
        tokenPrice: pricePerToken,
        totalAmount: amount,
        txHash: null,
        type: "PRIMARY_PURCHASE",
        status: "PENDING",
      });

      if (paymentResult.data.status === PAYMENT_STATUS[1]) {
        if (process.env.BLOCKCHAIN_USE_REAL_API === "true") {
          try {
            await blockchainService.ensureIdentityRegistered(
              myWalletAddress.walletAddress,
              0,
            );
            const ownerWallet = asset.createdBy?.walletAddress || null;
            const onChainResult = await blockchainService.transferTokens(
              assetId,
              ownerWallet,
              myWalletAddress.walletAddress,
              tokenAmount,
            );
            if (onChainResult?.txHash) {
              txHash = onChainResult.txHash;
              await Transaction.findByIdAndUpdate(transaction._id, {
                txHash: onChainResult.txHash,
                blockNumber: onChainResult.blockNumber,
                status:
                  onChainResult.status === "CONFIRMED"
                    ? "CONFIRMED"
                    : "PENDING",
              });
            }
          } catch (bcErr) {
            console.warn("On-chain primary transfer failed :", bcErr.message);
            throw new Error(
              `On-chain primary transfer failed: ${bcErr.message}`,
            );
          }
        }
        await portfolioService.ensureTreasuryInitialized(assetId);
        await portfolioService.transfer(
          asset.createdBy,
          userId,
          assetId,
          tokenAmount,
        );

        const updatedAsset = await Asset.findByIdAndUpdate(
          assetId,
          {
            $inc: { "tokenEconomics.tokensSold": tokenAmount },
          },
          { new: true },
        );

        const tokensSoldUpdated = updatedAsset.tokenEconomics.tokensSold;
        const totalSupplyUpdated = updatedAsset.tokenEconomics.totalSupply;

        if (tokensSoldUpdated >= totalSupplyUpdated) {
          await Asset.findByIdAndUpdate(
            assetId,
            {
              status: ASSET_VERIFICATION_STATUS[4],
            },
            { new: true },
          );
        }

        investment = await Investment.create({
          userId,
          assetId,
          tokensPurchased: tokenAmount,
          amountPaid: amount,
          paymentMethod: mapPaymentMethodToInvestment(paymentMethod),
          txHash: txHash || undefined,
          paymentId: paymentResult.data.paymentId || null,
        });
      }
    }

    const populated = investment
      ? isCardCompleted
        ? investment
        : await Investment.findById(investment._id)
            .populate(
              "assetId",
              "basicInfo.assetName financialDetails tokenEconomics",
            )
            .populate("userId", "firstName lastName email")
            .lean()
      : {
          userId: { _id: userId },
          assetId: await Asset.findById(assetId)
            .select("basicInfo.assetName financialDetails tokenEconomics")
            .lean(),
          tokensPurchased: tokenAmount,
          amountPaid: amount,
          paymentMethod: mapPaymentMethodToInvestment(paymentMethod),
          txHash: txHash || null,
          createdAt: transaction.createdAt,
        };

    const message =
      paymentResult.data.status === PAYMENT_STATUS[1]
        ? "Investment completed successfully. Payment transferred."
        : "Investment created. Complete your payment using the instructions below.";

    const sendInvestmentEmails = !(
      paymentMethod === PAYMENT_METHOD.CREDIT_DEBIT_CARD &&
      paymentResult.data.status === PAYMENT_STATUS[1]
    );
    if (sendInvestmentEmails) {
      await Promise.all([
        sendEmail({
          to: investorEmail,
          subject: "Investment Successful",
          text: `You have invested ${tokenAmount} tokens in the ${asset.basicInfo?.assetName} asset.`,
        }).catch((err) => {
          console.log(
            "Error sending email to investor while creating investment",
            err,
          );
        }),
        sendEmail({
          to: ownerEmail,
          subject: "Investment Successful",
          text: `Investor ${investorEmail} has invested ${tokenAmount} tokens in your ${asset.basicInfo?.assetName} asset.`,
        }).catch((err) => {
          console.log(
            "Error sending email to owner while creating investment",
            err,
          );
        }),
        sendNotificationToUser(
          userId,
          "Property",
          `You have invested ${tokenAmount} tokens in the ${asset.basicInfo?.assetName} asset`,
          "Property Investment.",
        ).catch((err) => {
          console.log("Error sending notification to investor", err);
        }),
        sendNotificationToUser(
          ownerId,
          "Property",
          `Investor ${investorEmail} has invested ${tokenAmount} tokens in your ${asset.basicInfo?.assetName} asset.`,
          "Property Investment",
        ).catch((err) => {
          console.log("Error sending notification to owner", err);
        }),
      ]);
    }

    return {
      message,
      data: {
        ...populated,
        _id: investment?._id || transaction?._id,
        transactionId: transaction?._id,
        paymentInstructions: paymentResult.data.paymentInstructions,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to create investment");
  }
};

// -------------------------------------------------------
// GET MY INVESTED ASSETS (assets where user has invested - grouped by asset)
// -------------------------------------------------------
const getMyInvestedAssets = async (req) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 12 } = req.query;

    const limitNum = Math.min(parseInt(limit) || 12, 50);
    const skip = (parseInt(page) - 1) * limitNum;

    const investments = await Investment.find({
      userId,
    })
      .populate({
        path: "assetId",
        populate: [
          { path: "assetCategory", select: "name" },
          { path: "basicInfo.completeAddress.country", select: "name" },
          { path: "basicInfo.completeAddress.state", select: "name" },
          { path: "basicInfo.completeAddress.city", select: "name" },
        ],
      })
      .sort({ createdAt: -1 })
      .lean();

    const soldByAsset = await Transaction.aggregate([
      {
        $match: {
          fromUserId: new mongoose.Types.ObjectId(userId),
          type: "SECONDARY_TRADE",
          status: "CONFIRMED",
        },
      },
      { $group: { _id: "$assetId", sold: { $sum: "$tokens" } } },
    ]);
    const soldMap = Object.fromEntries(
      soldByAsset.map((s) => [s._id.toString(), s.sold]),
    );

    const byAsset = {};
    for (const inv of investments) {
      if (!inv.assetId) continue;
      const assetId = inv.assetId._id.toString();
      if (!byAsset[assetId]) {
        byAsset[assetId] = { asset: inv.assetId, investments: [] };
      }
      byAsset[assetId].investments.push({
        _id: inv._id,
        tokenAmount: inv.tokensPurchased,
        amount: inv.amountPaid,
        paymentMethod: inv.paymentMethod,
        investedAt: inv.createdAt,
      });
    }

    const grouped = Object.values(byAsset).sort((a, b) => {
      const aLatest = a.investments[0]?.investedAt || 0;
      const bLatest = b.investments[0]?.investedAt || 0;
      return new Date(bLatest) - new Date(aLatest);
    });
    const total = grouped.length;
    const paginated = grouped.slice(skip, skip + limitNum);
    const paginatedAssetIds = paginated.map((p) => p.asset._id);

    const portfolios = await Portfolio.find({
      userId: new mongoose.Types.ObjectId(userId),
      assetId: { $in: paginatedAssetIds },
    }).lean();
    const balanceMap = Object.fromEntries(
      portfolios.map((p) => [p.assetId.toString(), p.tokenAmount]),
    );

    const nowForPeriod = new Date();
    const yearStart = new Date(Date.UTC(nowForPeriod.getUTCFullYear(), 0, 1));
    const yearEnd = new Date(Date.UTC(nowForPeriod.getUTCFullYear() + 1, 0, 1));
    const userObjectId = new mongoose.Types.ObjectId(userId);

    const [primaryBuysInYear, secondaryTradesInYear] = await Promise.all([
      Investment.find({
        userId: userObjectId,
        assetId: { $in: paginatedAssetIds },
        createdAt: { $gte: yearStart, $lt: yearEnd },
      })
        .select("assetId tokensPurchased createdAt")
        .lean(),
      Transaction.find({
        assetId: { $in: paginatedAssetIds },
        type: "SECONDARY_TRADE",
        status: "CONFIRMED",
        $or: [{ fromUserId: userObjectId }, { toUserId: userObjectId }],
        createdAt: { $gte: yearStart, $lt: yearEnd },
      })
        .select("assetId fromUserId toUserId tokens createdAt")
        .lean(),
    ]);

    const userIdStr = userObjectId.toString();
    const eventsByAsset = {};
    for (const inv of primaryBuysInYear) {
      const k = inv.assetId.toString();
      (eventsByAsset[k] ||= []).push({
        date: new Date(inv.createdAt),
        deltaTokens: inv.tokensPurchased,
      });
    }
    for (const tx of secondaryTradesInYear) {
      const k = tx.assetId.toString();
      const isSell = tx.fromUserId?.toString() === userIdStr;
      (eventsByAsset[k] ||= []).push({
        date: new Date(tx.createdAt),
        deltaTokens: isSell ? -tx.tokens : tx.tokens,
      });
    }

    const data = paginated.map(({ asset, investments: invs }) => {
      const country = asset.basicInfo?.completeAddress?.country;
      const state = asset.basicInfo?.completeAddress?.state;
      const city = asset.basicInfo?.completeAddress?.city;
      const location =
        [city?.name, state?.name, country?.name].filter(Boolean).join(", ") ||
        "-";

      const purchasedTokens = invs.reduce((sum, t) => sum + t.tokenAmount, 0);
      const soldTokens = soldMap[asset._id.toString()] || 0;
      const tokensFromTx = Math.max(0, purchasedTokens - soldTokens);
      const tokenBalance = balanceMap[asset._id.toString()] ?? 0;
      const totalTokenAmount = tokenBalance > 0 ? tokenBalance : tokensFromTx;
      const totalAmount = invs.reduce((sum, t) => sum + t.amount, 0);

      const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
      const totalSupply = asset.tokenEconomics?.totalSupply ?? 1;
      const totalAssetValue = asset.financialDetails?.totalAssetValue ?? 0;
      const rentalYield = asset.financialDetails?.rentalYield ?? 0;
      const currentValue = totalAssetValue ?? 0; //totalTokenAmount * pricePerToken;
      const totalReturn = currentValue - totalAmount;
      const ownershipPercent =
        totalSupply > 0 ? (totalTokenAmount / totalSupply) * 100 : 0;

      const dividendFrequency = (
        asset.financialDetails?.dividendFrequency || "monthly"
      ).toLowerCase();
      const { periodStart, periodEnd } = getCurrentPayoutPeriod(
        dividendFrequency,
        nowForPeriod,
      );
      const nextPayoutDate = periodEnd;
      const accrualEnd = nowForPeriod < periodEnd ? nowForPeriod : periodEnd;

      const dailyYieldPerToken =
        totalAssetValue > 0 && rentalYield > 0 && totalSupply > 0
          ? (totalAssetValue * (rentalYield / 100)) / (365 * totalSupply)
          : 0;

      const assetEvents = eventsByAsset[asset._id.toString()] || [];
      const inPeriodEvents = assetEvents.filter(
        (e) => e.date >= periodStart && e.date < accrualEnd,
      );
      const inPeriodNetDelta = inPeriodEvents.reduce(
        (s, e) => s + e.deltaTokens,
        0,
      );
      const startingTokens = Math.max(0, totalTokenAmount - inPeriodNetDelta);

      const estimatedPayoutAmount =
        dailyYieldPerToken === 0
          ? 0
          : computeDailyAccrualPayout({
              events: inPeriodEvents,
              startingTokens,
              periodStart,
              periodEnd: accrualEnd,
              dailyYieldPerToken,
            });

      const categoryName = asset.assetCategory?.name || "-";
      const propertyType =
        asset.basicInfo?.propertySpecifications?.propertyType || null;

      return {
        asset: {
          _id: asset._id,
          assetName: asset.basicInfo?.assetName,
          description: asset.basicInfo?.description,
          location,
          category: categoryName,
          propertyType,
          mainImage: asset.assetImages?.mainImage?.fileUrl || null,
          expectedROI: asset.financialDetails?.expectedROI ?? null,
          yield: asset.financialDetails?.rentalYield ?? null,
          status: asset.status,
          totalAssetValue,
          pricePerToken,
        },
        statusType: asset.status,
        totalReturn: Math.round(totalReturn * 100) / 100,
        currentValue: Math.round(currentValue * 100) / 100,
        myStake: totalTokenAmount * pricePerToken, //Math.round(totalAmount * 100) / 100,
        tokensOwned: totalTokenAmount,
        nextPayoutDate: nextPayoutDate.toISOString().split("T")[0],
        estimatedPayoutAmount: Math.round(estimatedPayoutAmount * 100) / 100,
        payoutPeriod: {
          frequency: dividendFrequency,
          start: periodStart.toISOString().split("T")[0],
          end: new Date(periodEnd.getTime() - 86400000)
            .toISOString()
            .split("T")[0],
          accruedThrough: accrualEnd.toISOString().split("T")[0],
          dailyYieldPerToken: Math.round(dailyYieldPerToken * 10000) / 10000,
          inPeriodActivityCount: inPeriodEvents.length,
        },
        investments: invs,
        totalTokenAmount,
        totalAmount,
        investmentCount: invs.length,
      };
    });

    return {
      message: "Invested assets fetched successfully",
      data: {
        assets: data,
        pagination: {
          page: parseInt(page) || 1,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch invested assets");
  }
};

// -------------------------------------------------------
// GET MY TOKENS SUMMARY (all tokens across platform)
// -------------------------------------------------------
const getMyTokensSummary = async (req) => {
  try {
    const userId = req.user.id;

    const [buys, sells] = await Promise.all([
      Investment.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(userId),
          },
        },
        {
          $group: {
            _id: "$assetId",
            tokens: { $sum: "$tokensPurchased" },
            amount: { $sum: "$amountPaid" },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            fromUserId: new mongoose.Types.ObjectId(userId),
            type: "SECONDARY_TRADE",
            status: "CONFIRMED",
          },
        },
        {
          $group: {
            _id: "$assetId",
            tokens: { $sum: "$tokens" },
          },
        },
      ]),
    ]);

    const soldMap = Object.fromEntries(
      sells.map((s) => [s._id.toString(), s.tokens]),
    );
    let totalTokens = 0;
    let totalInvestedAmount = 0;
    const byAsset = buys.map((b) => {
      const assetId = b._id.toString();
      const sold = soldMap[assetId] || 0;
      const available = Math.max(0, b.tokens - sold);
      totalTokens += available;
      totalInvestedAmount += b.amount;
      return {
        assetId,
        purchased: b.tokens,
        sold,
        available,
        investedAmount: b.amount,
      };
    });

    return {
      message: "Tokens summary fetched successfully",
      data: {
        totalTokens,
        totalInvestedAmount,
        assetCount: byAsset.length,
        byAsset,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch tokens summary");
  }
};

// -------------------------------------------------------
// GET ASSET SUMMARY (detailed summary for one invested asset)
// -------------------------------------------------------
const getAssetSummary = async (req) => {
  try {
    const userId = req.user.id;
    const assetId = req.params.assetId;

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const assetObjectId = new mongoose.Types.ObjectId(assetId);
    const userIdStr = userId.toString();

    /** ================= FETCH ================= */
    const [asset, investments, transactions, portfolioBalance] =
      await Promise.all([
        getAsset(assetId),
        getPrimaryInvestments(userObjectId, assetObjectId),
        getSecondaryTransactions(assetObjectId, userIdStr),
        portfolioService.getBalance(userId, assetId),
      ]);

    if (!asset) throw new Error("Asset not found");

    /** ================= TOKEN CALC ================= */
    const purchasedTokens = sum(investments, "tokensPurchased");

    const soldTokens = sum(
      transactions.filter((t) => t.fromUserId.toString() === userIdStr),
      "tokens",
    );

    const tokensOwned =
      portfolioBalance > 0
        ? portfolioBalance
        : Math.max(0, purchasedTokens - soldTokens);

    // if (tokensOwned <= 0) {
    //   throw new Error("You have not invested in this asset");
    // }

    // const totalInvestment = sum(investments, "amountPaid");
    // const [payoutRevenueAgg, nextPendingPayout] = await Promise.all([
    const [payoutRevenueAgg] = await Promise.all([
      Payout.aggregate([
        {
          $match: {
            userId: userObjectId,
            assetId: assetObjectId,
            status: PAYOUT_STATUS[1],
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      // Payout.findOne({
      //   userId: userObjectId,
      //   assetId: assetObjectId,
      //   status: PAYOUT_STATUS[0],
      // })
      //   .sort({ scheduledDate: 1 })
      //   .select("amount scheduledDate")
      //   .lean(),
    ]);

    /** ================= FINANCIAL ================= */
    const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
    const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;

    const currentValue = asset.financialDetails?.totalAssetValue ?? 0; //tokensOwned * pricePerToken;
    // const totalGain = currentValue - totalInvestment;

    // const gainPercent = calculatePercentage(totalGain, totalInvestment);
    const ownershipPercent = calculatePercentage(tokensOwned, totalSupply);

    const totalRevenue =
      Math.round((payoutRevenueAgg[0]?.total ?? 0) * 100) / 100;

    let nextPayout = 0;
    let nextPayoutDate = null;
    let payoutPeriodInfo = null;
    // if (nextPendingPayout) {
    //   nextPayout = Math.round((nextPendingPayout.amount ?? 0) * 100) / 100;
    //   nextPayoutDate = nextPendingPayout.scheduledDate
    //     ? new Date(nextPendingPayout.scheduledDate).toISOString().split("T")[0]
    //     : null;
    // } else {
    const dividendFrequency = (
      asset.financialDetails?.dividendFrequency || "monthly"
    ).toLowerCase();
    const nowForPeriod = new Date();
    const { periodStart, periodEnd } = getCurrentPayoutPeriod(
      dividendFrequency,
      nowForPeriod,
    );
    const accrualEnd = nowForPeriod < periodEnd ? nowForPeriod : periodEnd;

    const totalAssetValue = asset.financialDetails?.totalAssetValue ?? 0;
    const rentalYield = asset.financialDetails?.rentalYield ?? 0;
    const dailyYieldPerToken =
      totalAssetValue > 0 && rentalYield > 0 && totalSupply > 0
        ? (totalAssetValue * (rentalYield / 100)) / (365 * totalSupply)
        : 0;

    const events = [
      ...investments.map((inv) => ({
        date: new Date(inv.createdAt),
        deltaTokens: inv.tokensPurchased,
      })),
      ...transactions.map((tx) => ({
        date: new Date(tx.createdAt),
        deltaTokens:
          tx.fromUserId?.toString() === userIdStr ? -tx.tokens : tx.tokens,
      })),
    ];
    const inPeriodEvents = events.filter(
      (e) => e.date >= periodStart && e.date < accrualEnd,
    );
    const inPeriodNetDelta = inPeriodEvents.reduce(
      (s, e) => s + e.deltaTokens,
      0,
    );
    const startingTokens = Math.max(0, tokensOwned - inPeriodNetDelta);

    const estimatedPayout =
      dailyYieldPerToken === 0
        ? 0
        : computeDailyAccrualPayout({
            events: inPeriodEvents,
            startingTokens,
            periodStart,
            periodEnd: accrualEnd,
            dailyYieldPerToken,
          });

    nextPayoutDate = periodEnd.toISOString().split("T")[0];
    nextPayout = Math.round(estimatedPayout * 100) / 100;
    payoutPeriodInfo = {
      frequency: dividendFrequency,
      start: periodStart.toISOString().split("T")[0],
      end: new Date(periodEnd.getTime() - 86400000).toISOString().split("T")[0],
      accruedThrough: accrualEnd.toISOString().split("T")[0],
      dailyYieldPerToken: Math.round(dailyYieldPerToken * 10000) / 10000,
      inPeriodActivityCount: inPeriodEvents.length,
    };
    //}

    /** ================= LOCATION ================= */
    const location = formatLocation(asset);

    const purchaseDate = investments[0]?.createdAt || null;

    /** ================= DOCUMENTS ================= */
    const docs = extractDocuments(asset);
    const legalDocument = docs.legalDocument;
    const titleDeedDoc = docs.titleDeed;
    const spvDocument = docs.spvDocument;
    const regaCertificate = docs.regaCertificate;
    const valuationReport = docs.valuationReport;

    /** ================= TRANSACTIONS ================= */
    const formattedTransactions = formatTransactions(
      investments,
      transactions,
      userIdStr,
    );

    /** ================= FINAL RESPONSE ================= */
    return {
      message: "Asset summary fetched successfully",
      data: {
        asset: {
          _id: asset._id,
          assetName: asset.basicInfo?.assetName,
          description: asset.basicInfo?.description,
          //mainImage: asset.assetImages?.mainImage?.fileUrl || null,
          mainImage: asset.assetImages?.mainImage?.fileUrl
            ? (await getSignObjectS3(asset.assetImages.mainImage.fileUrl))
                .signedUrl
            : null,
          location,
          category: asset.assetCategory?.name || "-",
          propertyType:
            asset.basicInfo?.propertySpecifications?.propertyType || null,
          status: asset.status,
          transactionHash: asset?.deployment?.mintTxHash || null,
        },

        assetDocument: {
          ...(legalDocument
            ? {
                legalDocument: {
                  ...legalDocument,
                  fileUrl: (await getSignObjectS3(legalDocument.fileUrl))
                    .signedUrl,
                },
              }
            : {}),

          ...(titleDeedDoc
            ? {
                titleDeed: {
                  ...titleDeedDoc,
                  fileUrl: (await getSignObjectS3(titleDeedDoc.fileUrl))
                    .signedUrl,
                },
              }
            : {}),

          ...(spvDocument
            ? {
                spvDocument: {
                  ...spvDocument,
                  fileUrl: (await getSignObjectS3(spvDocument.fileUrl))
                    .signedUrl,
                },
              }
            : {}),

          ...(regaCertificate
            ? {
                regaCertificate: {
                  ...regaCertificate,
                  fileUrl: (await getSignObjectS3(regaCertificate.fileUrl))
                    .signedUrl,
                },
              }
            : {}),
          ...(valuationReport
            ? {
                valuationReport: {
                  ...valuationReport,
                  fileUrl: (await getSignObjectS3(valuationReport.fileUrl))
                    .signedUrl,
                },
              }
            : {}),
        },
        overview: {
          yourInvestment: tokensOwned * pricePerToken, //totalInvestment,
          currentValue,
          // totalGain,
          // gainPercent,
          ownershipPercent,
        },

        investmentSummary: {
          tokensOwned,
          totalSupply,
          // totalReturn: totalGain,
          totalRevenue,
          nextPayout,
          nextPayoutDate,
          payoutPeriod: payoutPeriodInfo,
        },

        investmentDetails: {
          purchaseDate,
          tokenPrice: pricePerToken,
          expectedROI: asset.financialDetails?.expectedROI ?? null,
          rentalYield: asset.financialDetails?.rentalYield ?? null,
          blockchain: asset.deployment?.blockchainNetwork || null,
          tokenType: asset.deployment?.tokenType || null,
          // totalProfit: 0,
          // availableForReinvest: 0,
          // availableForWithdrawal: 0,
        },

        // valueBreakdown: {
        //   totalInvestment,
        //   capitalGains: totalGain,
        // },

        availableForWithdrawal: 0,
        transactions: formattedTransactions,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch asset summary");
  }
};
// const getAssetSummary = async (req) => {
//   try {
//     const userId = req.user.id;
//     const assetId = req.params.assetId;

//     const userObjectId = new mongoose.Types.ObjectId(userId);
//     const assetObjectId = new mongoose.Types.ObjectId(assetId);
//     const userIdStr = userId.toString();

//     const now = new Date();
//     const year = now.getFullYear();
//     const yearStart = new Date(year, 0, 1);
//     const yearEnd = new Date(year, 11, 31, 23, 59, 59);
//     const currentMonth = now.getMonth();

//     /** ================= FETCH ================= */
//     const [
//       asset,
//       investments,
//       transactions,
//       portfolioBalance,
//       payouts,
//     ] = await Promise.all([
//       getAsset(assetId),
//       getPrimaryInvestments(userObjectId, assetObjectId),
//       getSecondaryTransactions(assetObjectId, userIdStr),
//       portfolioService.getBalance(userId, assetId),
//       getYearlyPayouts(userObjectId, assetObjectId, yearStart, yearEnd),
//     ]);

//     if (!asset) throw new Error("Asset not found");

//     /** ================= TOKEN CALC ================= */
//     const purchasedTokens = sum(investments, "tokensPurchased");

//     const soldTokens = sum(
//       transactions.filter((t) => t.fromUserId.toString() === userIdStr),
//       "tokens"
//     );

//     const tokensOwned =
//       portfolioBalance > 0
//         ? portfolioBalance
//         : Math.max(0, purchasedTokens - soldTokens);

//     if (tokensOwned <= 0) {
//       throw new Error("You have not invested in this asset");
//     }

//     const totalInvestment = sum(investments, "amountPaid");

//     /** ================= FINANCIAL ================= */
//     const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
//     const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;

//     const currentValue = tokensOwned * pricePerToken;
//     const totalGain = currentValue - totalInvestment;

//     const gainPercent = calculatePercentage(totalGain, totalInvestment);
//     const ownershipPercent = calculatePercentage(tokensOwned, totalSupply);

//     /** ================= LOCATION ================= */
//     const location = formatLocation(asset);

//     const purchaseDate = investments[0]?.createdAt || null;

//     /** ================= LEDGER ================= */
//     const ledger = [
//       ...investments.map((i) => ({
//         type: "buy",
//         tokenAmount: i.tokensPurchased,
//         createdAt: i.createdAt,
//       })),
//       ...transactions.map((t) => ({
//         type: t.fromUserId.toString() === userIdStr ? "sell" : "buy",
//         tokenAmount: t.tokens,
//         createdAt: t.createdAt,
//       })),
//     ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

//     /** ================= GROWTH ================= */
//     const { investmentValueGrowth } = calculateGrowth({
//       ledger,
//       yearStart,
//       currentMonth,
//       tokenPrice: pricePerToken,
//       expectedROI: asset.financialDetails?.expectedROI ?? 0,
//     });

//     /** ================= INCOME ================= */
//     const {
//       monthlyIncomeDistribution,
//       incomeDistribution,
//     } = calculateIncome(payouts, year, currentMonth, PAYOUT_TYPE);

//     /** ================= PERFORMANCE ================= */
//     const detailedPerformanceAnalytics = calculatePerformance({
//       investmentValueGrowth,
//       gainPercent,
//       expectedROI: asset.financialDetails?.expectedROI,
//     });

//     /** ================= VALUE ALLOCATION ================= */
//     const valueAllocation = {
//       segments: [
//         { label: "Total Investment", value: Math.round(totalInvestment * 100) / 100 },
//         { label: "Capital Gains", value: Math.round(totalGain * 100) / 100 },
//       ],
//       total: Math.round(currentValue * 100) / 100,
//     };

//     /** ================= DOCUMENTS ================= */
//     const docs = extractDocuments(asset);
//     const legalDocument = docs.legalDocument;
//     const titleDeedDoc = docs.titleDeed;
//     const spvDocument = docs.spvDocument;

//     /** ================= TRANSACTIONS ================= */
//     const formattedTransactions = formatTransactions(
//       investments,
//       transactions,
//       userIdStr
//     );

//     /** ================= FINAL RESPONSE ================= */
//     return {
//       message: "Asset summary fetched successfully",
//       data: {
//         asset: {
//           _id: asset._id,
//           assetName: asset.basicInfo?.assetName,
//           description: asset.basicInfo?.description,
//           //mainImage: asset.assetImages?.mainImage?.fileUrl || null,
//           mainImage: asset.assetImages?.mainImage?.fileUrl
//           ? (await getSignObjectS3(asset.assetImages.mainImage.fileUrl)).signedUrl
//           : null,
//           location,
//           category: asset.assetCategory?.name || "-",
//           propertyType:
//             asset.basicInfo?.propertySpecifications?.propertyType || null,
//           status: asset.status,
//         },

//         assetDocument: {
//           ...(legalDocument
//             ? {
//                 legalDocument: {
//                   ...legalDocument,
//                   fileUrl: (await getSignObjectS3(legalDocument.fileUrl)).signedUrl,
//                 },
//               }
//             : {}),

//           ...(titleDeedDoc
//             ? {
//                 titleDeed: {
//                   ...titleDeedDoc,
//                   fileUrl: (await getSignObjectS3(titleDeedDoc.fileUrl)).signedUrl,
//                 },
//               }
//             : {}),

//           ...(spvDocument
//             ? {
//                 spvDocument: {
//                   ...spvDocument,
//                   fileUrl: (await getSignObjectS3(spvDocument.fileUrl)).signedUrl,
//                 },
//               }
//             : {}),
//         },
//         overview: {
//           yourInvestment: totalInvestment,
//           currentValue,
//           totalGain,
//           gainPercent,
//           ownershipPercent,
//         },

//         investmentSummary: {
//           tokensOwned,
//           totalSupply,
//           totalReturn: totalGain,
//           totalRevenue: 0,
//           lastPayout: 0,
//           lastPayoutDate: null,
//         },

//         investmentDetails: {
//           purchaseDate,
//           tokenPrice: pricePerToken,
//           expectedROI: asset.financialDetails?.expectedROI ?? null,
//           rentalYield: asset.financialDetails?.rentalYield ?? null,
//           blockchain: asset.deployment?.blockchainNetwork || null,
//           tokenType: asset.deployment?.tokenType || null,
//           totalProfit: 0,
//           availableForReinvest: 0,
//           availableForWithdrawal: 0,
//         },

//         valueBreakdown: {
//           totalInvestment,
//           capitalGains: totalGain,
//         },

//         investmentValueGrowth,
//         monthlyIncomeDistribution,
//         incomeDistribution,
//         valueAllocation,
//         detailedPerformanceAnalytics,
//         availableForWithdrawal: 0,
//         transactions: formattedTransactions,
//       },
//     };
//   } catch (err) {
//     throw new Error(err.message || "Failed to fetch asset summary");
//   }
// };
// const getAssetSummary = async (req) => {
//   try {
//     // Step 1: Identify investor and asset from the request
//     const userId = req.user.id;
//     const uidStr = userId.toString();
//     const { assetId } = req.params;
//     const oidUser = new mongoose.Types.ObjectId(userId);
//     const oidAsset = new mongoose.Types.ObjectId(assetId);

//     // Step 2: Calendar context — current year bounds and month index (0–11) for YTD charts
//     const now = new Date();
//     const year = now.getFullYear();
//     const yearStart = new Date(year, 0, 1);
//     const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);
//     const currentMonthIndex = now.getMonth();

//     // Step 3: Match secondary-market trades where this user is buyer or seller
//     const secondaryMatch = {
//       assetId: oidAsset,
//       type: "SECONDARY_TRADE",
//       status: "CONFIRMED",
//       $or: [{ fromWallet: uidStr }, { toWallet: uidStr }],
//     };

//     // Step 4: Load asset (full document + key populates), investments, trades, balance, and YTD payouts in parallel
//     const [asset, buys, secondaryTrades, portfolioBalance, payoutsYtd] =
//       await Promise.all([
//         Asset.findById(assetId)
//           .populate("assetCategory", "name")
//           .populate("basicInfo.completeAddress.country", "name")
//           .populate("basicInfo.completeAddress.state", "name")
//           .populate("basicInfo.completeAddress.city", "name")
//           .lean(),
//         Investment.find({ userId: oidUser, assetId: oidAsset })
//           .sort({ createdAt: 1 })
//           .lean(),
//         Transaction.find(secondaryMatch).sort({ createdAt: 1 }).lean(),
//         portfolioService.getBalance(userId, assetId),
//         Payout.find({
//           userId: oidUser,
//           assetId: oidAsset,
//           status: "Paid",
//           paidDate: { $ne: null, $gte: yearStart, $lte: yearEnd },
//         })
//           .select("amount type paidDate")
//           .lean(),
//       ]);

//     if (!asset) throw new Error("Asset not found");

//     // Step 5: Reconcile token balance — primary purchases minus user’s sells; prefer on-chain/portfolio balance when set
//     const purchasedTokens = buys.reduce((s, t) => s + t.tokensPurchased, 0);
//     const soldTokens = secondaryTrades
//       .filter((t) => t.fromWallet === uidStr)
//       .reduce((s, t) => s + t.tokens, 0);
//     const tokensFromTx = Math.max(0, purchasedTokens - soldTokens);
//     const tokensOwned = portfolioBalance > 0 ? portfolioBalance : tokensFromTx;
//     const totalInvestment = buys.reduce((s, t) => s + t.amountPaid, 0);

//     if (tokensOwned <= 0) throw new Error("You have not invested in this asset");

//     // Step 6: Valuation and ownership — current token price from asset, gain vs cost, % of supply
//     const pricePerToken = asset.tokenEconomics?.tokenPriceUSD ?? 0;
//     const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
//     const currentValue = tokensOwned * pricePerToken;
//     const totalGain = currentValue - totalInvestment;
//     const gainPercent = totalInvestment > 0 ? (totalGain / totalInvestment) * 100 : 0;
//     const ownershipPercent = totalSupply > 0 ? (tokensOwned / totalSupply) * 100 : 0;

//     // Step 7: Human-readable location string for the summary card
//     const country = asset.basicInfo?.completeAddress?.country;
//     const state = asset.basicInfo?.completeAddress?.state;
//     const city = asset.basicInfo?.completeAddress?.city;
//     const location = [city?.name, state?.name, country?.name]
//       .filter(Boolean)
//       .join(", ") || "-";

//     const firstPurchase = buys[0];
//     const purchaseDate = firstPurchase?.createdAt || null;

//     // Step 8: Unified chronological ledger — primary buys + secondary buy/sell legs for this user
//     const combinedTx = [
//       ...buys.map((i) => ({
//         type: "buy",
//         tokenAmount: i.tokensPurchased,
//         createdAt: i.createdAt,
//       })),
//       ...secondaryTrades.map((t) => ({
//         type: t.fromWallet === uidStr ? "sell" : "buy",
//         tokenAmount: t.tokens,
//         createdAt: t.createdAt,
//       })),
//     ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

//     // Step 9: Helper — apply one ledger row to running token balance (floor at zero)
//     const applyTokenDelta = (running, tx) => {
//       const delta = tx.type === "buy" ? tx.tokenAmount : -tx.tokenAmount;
//       return Math.max(0, running + delta);
//     };

//     // Step 10: Replay all activity before Jan 1 so January starts at correct token count
//     let growthIdx = 0;
//     let runningTokens = 0;
//     while (
//       growthIdx < combinedTx.length &&
//       new Date(combinedTx[growthIdx].createdAt) < yearStart
//     ) {
//       runningTokens = applyTokenDelta(runningTokens, combinedTx[growthIdx]);
//       growthIdx++;
//     }

//     // Step 11: Target trajectory — linear ramp from Jan 1 market value to +expectedROI% by year-end
//     const expectedROI = asset.financialDetails?.expectedROI ?? 0;
//     const yearStartValue = runningTokens * pricePerToken;
//     const yearEndTargetValue =
//       expectedROI > 0 && yearStartValue > 0
//         ? yearStartValue * (1 + expectedROI / 100)
//         : yearStartValue;

//     // Step 12: Month-end actual vs target for Jan through current month only (same token price for all months)
//     const investmentValueGrowth = [];
//     for (let m = 0; m <= currentMonthIndex; m++) {
//       const monthEnd = new Date(year, m + 1, 0, 23, 59, 59, 999);
//       while (
//         growthIdx < combinedTx.length &&
//         new Date(combinedTx[growthIdx].createdAt) <= monthEnd
//       ) {
//         runningTokens = applyTokenDelta(runningTokens, combinedTx[growthIdx]);
//         growthIdx++;
//       }
//       const monthKey = `${year}-${String(m + 1).padStart(2, "0")}`;
//       const actualValue = Math.round(runningTokens * pricePerToken * 100) / 100;
//       const targetValue =
//         yearStartValue <= 0
//           ? 0
//           : Math.round(
//               (yearStartValue +
//                 (yearEndTargetValue - yearStartValue) * ((m + 1) / 12)) *
//                 100
//             ) / 100;
//       investmentValueGrowth.push({
//         month: monthKey,
//         actualValue,
//         targetValue,
//       });
//     }

//     // Step 13: One row per displayed month for payout breakdown (rental vs capital gains)
//     const monthlyIncomeDistribution = Array.from(
//       { length: currentMonthIndex + 1 },
//       (_, i) => ({
//         month: `${year}-${String(i + 1).padStart(2, "0")}`,
//         rentalIncome: 0,
//         capitalGain: 0,
//       })
//     );

//     // Step 14: Bucket paid payouts into monthly bars (YTD months) and pie totals (full year query window)
//     let pieRental = 0;
//     let pieDividend = 0;
//     let pieCapital = 0;
//     for (const p of payoutsYtd) {
//       const d = new Date(p.paidDate);
//       if (d.getFullYear() !== year) continue;
//       const idx = d.getMonth();
//       const amt = p.amount || 0;
//       const inDisplayedMonths = idx <= currentMonthIndex;
//       if (p.type === PAYOUT_TYPE.RENTAL || p.type === PAYOUT_TYPE.REVENUE_SHARE) {
//         if (inDisplayedMonths) monthlyIncomeDistribution[idx].rentalIncome += amt;
//         pieRental += amt;
//       } else if (p.type === PAYOUT_TYPE.CAPITAL_GAINS) {
//         if (inDisplayedMonths) monthlyIncomeDistribution[idx].capitalGain += amt;
//         pieCapital += amt;
//       } else if (p.type === PAYOUT_TYPE.DIVIDEND) {
//         pieDividend += amt;
//         if (inDisplayedMonths) monthlyIncomeDistribution[idx].rentalIncome += amt;
//       } else if (p.type === PAYOUT_TYPE.STORAGE_FEE_REBATE) {
//         if (inDisplayedMonths) monthlyIncomeDistribution[idx].rentalIncome += amt;
//         pieRental += amt;
//       }
//     }

//     // Step 15: Round monthly income figures for the API
//     for (const row of monthlyIncomeDistribution) {
//       row.rentalIncome = Math.round(row.rentalIncome * 100) / 100;
//       row.capitalGain = Math.round(row.capitalGain * 100) / 100;
//     }

//     // Step 16: Pie chart aggregates for the current year (from Step 14)
//     const incomeDistribution = {
//       labels: ["Rental Income", "Dividends", "Capital Gains"],
//       values: [
//         Math.round(pieRental * 100) / 100,
//         Math.round(pieDividend * 100) / 100,
//         Math.round(pieCapital * 100) / 100,
//       ],
//       total: Math.round((pieRental + pieDividend + pieCapital) * 100) / 100,
//     };

//     // Step 17: Cost vs unrealized gain split for allocation UI
//     const valueAllocation = {
//       segments: [
//         { label: "Total Investment", value: Math.round(totalInvestment * 100) / 100 },
//         { label: "Capital Gains", value: Math.round(totalGain * 100) / 100 },
//       ],
//       total: Math.round(currentValue * 100) / 100,
//     };

//     // Step 18: ROI headline — actual gain % vs asset expected ROI when configured
//     const vsTargetROIPercent =
//       expectedROI > 0 ? Math.round((gainPercent - expectedROI) * 100) / 100 : gainPercent;

//     // Step 19: CAGR when holding period & gain allow; else fall back to simple gain %
//     let annualizedReturn = null;
//     if (purchaseDate && totalInvestment > 0 && totalGain >= 0) {
//       const startDate = new Date(purchaseDate);
//       const years = (now - startDate) / (365.25 * 24 * 60 * 60 * 1000);
//       if (years > 0) {
//         const cagr = (Math.pow(currentValue / totalInvestment, 1 / years) - 1) * 100;
//         annualizedReturn = Math.round(cagr * 100) / 100;
//       }
//     }
//     if (annualizedReturn === null && gainPercent !== 0) {
//       annualizedReturn = gainPercent;
//     }

//     // Step 20: Sharpe-style ratio from consecutive monthly actualValue returns (annualized √12)
//     let sharpeRatio = null;
//     if (investmentValueGrowth.length >= 2) {
//       const returns = [];
//       for (let i = 1; i < investmentValueGrowth.length; i++) {
//         const prev = investmentValueGrowth[i - 1].actualValue || 0;
//         const curr = investmentValueGrowth[i].actualValue;
//         if (prev > 0) returns.push((curr - prev) / prev);
//       }
//       if (returns.length > 0) {
//         const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
//         const variance = returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / returns.length;
//         const std = Math.sqrt(variance);
//         sharpeRatio = std > 0 ? Math.round((mean / std) * Math.sqrt(12) * 100) / 100 : null;
//       }
//     }

//     // Step 21: Human-readable vs-target line for the analytics card
//     const vsTargetLabel =
//       expectedROI > 0
//         ? vsTargetROIPercent >= 0
//           ? `Outperforming target by ${vsTargetROIPercent}%`
//           : `Underperforming target by ${Math.abs(vsTargetROIPercent)}%`
//         : "No target ROI set";

//     // Step 22: Same as monthlyIncomeDistribution plus totalIncome per month
//     const incomeTrendAnalysis = monthlyIncomeDistribution.map((row) => ({
//       month: row.month,
//       rentalIncome: row.rentalIncome,
//       capitalGain: row.capitalGain,
//       totalIncome: Math.round((row.rentalIncome + row.capitalGain) * 100) / 100,
//     }));

//     // Step 23: Bundle performance widgets for the client
//     const detailedPerformanceAnalytics = {
//       vsTargetROI: {
//         value: vsTargetROIPercent,
//         label: vsTargetLabel,
//       },
//       annualizedReturn: {
//         value: annualizedReturn ?? gainPercent,
//         label: "Based on current performance",
//       },
//       sharpeRatio: {
//         value: sharpeRatio,
//         label: "Risk-adjusted returns",
//       },
//       valueGrowthTrend: investmentValueGrowth,
//       incomeTrendAnalysis,
//     };

//     // Step 24: Recent activity — primary investments + secondary trades, newest first (cap 20)
//     const transactions = [
//       ...buys.map((i) => ({
//         _id: i._id,
//         type: "buy",
//         tokenAmount: i.tokensPurchased,
//         amount: i.amountPaid,
//         status: "CONFIRMED",
//         createdAt: i.createdAt,
//       })),
//       ...secondaryTrades.map((s) => ({
//         _id: s._id,
//         type: s.fromWallet === uidStr ? "sell" : "buy",
//         tokenAmount: s.tokens,
//         amount: s.totalAmount,
//         status: s.status,
//         createdAt: s.createdAt,
//       })),
//     ]
//       .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
//       .slice(0, 20);

//     // Step 25: Single document objects for investors (no arrays) — omit key if missing
//     const documentation = asset.documentation;
//     const spvDetails = asset.spvDetails;
//     const legalDocument =
//       documentation?.legalDocuments?.find((d) => d?.fileUrl) ?? null;
//     const titleDeedDoc =
//       documentation?.titleDeed?.fileUrl ? documentation.titleDeed : null;
//     const spvDocument =
//       spvDetails?.spvDocuments?.find((d) => d?.fileUrl) ?? null;

//     // Step 26: Full Mongo document (lean + populates); asset = compact card
//     return {
//       message: "Asset summary fetched successfully",
//       data: {
//         asset: {
//           _id: asset._id,
//           assetName: asset.basicInfo?.assetName,
//           description: asset.basicInfo?.description,
//           mainImage: asset.assetImages?.mainImage?.fileUrl || null,
//           location,
//           category: asset.assetCategory?.name || "-",
//           propertyType: asset.basicInfo?.propertySpecifications?.propertyType || null,
//           status: asset.status,
//         },
//         assetDocument: {
//         ...(legalDocument ? { legalDocument } : {}),
//         ...(titleDeedDoc ? { titleDeed: titleDeedDoc } : {}),
//         ...(spvDocument ? { spvDocument } : {})
//         },
//         overview: {
//           yourInvestment: totalInvestment,
//           currentValue,
//           totalGain,
//           gainPercent,
//           ownershipPercent,
//         },
//         investmentSummary: {
//           tokensOwned,
//           totalSupply,
//           totalReturn: totalGain,
//           totalRevenue: 0,
//           lastPayout:0,
//           lastPayoutDate: null,
//         },
//         investmentDetails: {
//           purchaseDate,
//           tokenPrice: pricePerToken,
//           expectedROI: asset.financialDetails?.expectedROI ?? null,
//           rentalYield: asset.financialDetails?.rentalYield ?? null,
//           blockchain: asset.deployment?.blockchainNetwork || null,
//           tokenType: asset.deployment?.tokenType || null,
//           totalProfit: 0,
//           availableForReinvest:  0,
//           availableForWithdrawal: 0,
//         },
//         valueBreakdown: {
//           totalInvestment,
//           capitalGains: totalGain,
//         },
//         investmentValueGrowth,
//         monthlyIncomeDistribution,
//         incomeDistribution,
//         valueAllocation,
//         detailedPerformanceAnalytics,
//         availableForWithdrawal: 0,
//         transactions,
//       },
//     };
//   } catch (err) {
//     throw new Error(err.message || "Failed to fetch asset summary");
//   }
// };

module.exports = {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getActiveAssets,
  getAssetById,
  createStripePaymentIntent,
  fulfillPrimaryPurchaseAfterCardPayment,
  createInvestment,
  getMyInvestedAssets,
  getMyTokensSummary,
  getAssetSummary,
};
