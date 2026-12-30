const crypto = require("crypto");
const Platform = require("../models/Platform");
const {
  PAYMENT_METHOD,
  INVESTMENT_STATUS,
  PAYMENT_STATUS,
} = require("../applicationConstants");
const { getStripeClient } = require("../config/stripe");
const User = require("../models/User");

// Blockchain transfer is handled in investorService.js, not here
const PaymentTransaction = require("../models/payment");
const blockchainService = require("../blockchain");
/**
 * Generate unique payment reference for bank transfer
 */
const generateBankReference = () => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `INV-${ts}-${rand}`;
};

/**
 * Process SAR Bank Transfer - generate reference, return instructions
 */
const processBankTransfer = async (investment, amount) => {
  try {
    const reference = generateBankReference();
    const platform = await Platform.findOne().lean();
    const bankDetails = {
      bankName:
        platform?.bankName || process.env.BANK_NAME || "Saudi National Bank",
      accountNumber:
        platform?.bankAccountNumber || process.env.BANK_ACCOUNT || "***",
      iban: platform?.bankIban || process.env.BANK_IBAN || "SA***************",
      beneficiaryName:
        platform?.bankBeneficiaryName ||
        process.env.BANK_BENEFICIARY ||
        "Tokenitize Platform",
    };
    return {
      success: true,
      message: "Bank transfer processed successfully.",
      data: {
        reference,
        status: PAYMENT_STATUS[0],
        paymentInstructions: {
          method: "SAR_BANK_TRANSFER",
          reference,
          amount,
          currency: "SAR",
          instructions: `Transfer SAR ${amount} to the account below. Use reference: ${reference}`,
          bankDetails,
        },
      },
    };
  } catch (err) {
    console.warn("Bank transfer failed:", err.message);
    return {
      success: false,
      message: "Bank transfer failed.",
      data: null,
    };
  }
};

/**
 * Process Credit/Debit Card via Stripe PaymentIntent.
 * Frontend confirms card payment with Stripe UI first, then backend verifies here.
 */
const processCardPayment = async (investment, amount) => {
  try {
    const paymentIntentId = investment?.paymentIntentId;
    if (!paymentIntentId) {
      return {
        success: false,
        message: "paymentIntentId is required for card payment",
        data: null,
      };
    }

    const stripe = getStripeClient();
    // const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
    //   expand: ["latest_charge.payment_method_details.card"],
    // });
    const owner = await User.findById(investment.ownerId);

    if (!owner?.stripeAccountId) {
      throw new Error("Owner Stripe account not found");
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(
      paymentIntentId,
      {
        expand: ["latest_charge.payment_method_details.card"],
      },
      {
        stripeAccount: owner.stripeAccountId,
      },
    );
    if (!paymentIntent) {
      return {
        success: false,
        message: "Stripe payment intent not found",
        data: null,
      };
    }

    if (paymentIntent.status !== "succeeded") {
      return {
        success: false,
        message: `Card payment is not completed. Stripe status: ${paymentIntent.status}`,
        data: null,
      };
    }

    const amountMinor = Math.round(Number(amount) * 100);
    if (
      paymentIntent.amount !== amountMinor ||
      paymentIntent.currency !== "sar"
    ) {
      return {
        success: false,
        message: "Stripe payment amount/currency mismatch",
        data: null,
      };
    }

    const metadata = paymentIntent.metadata || {};
    if (
      metadata.userId &&
      String(metadata.userId) !== String(investment.userId)
    ) {
      return {
        success: false,
        message: "Stripe payment user mismatch",
        data: null,
      };
    }
    if (
      metadata.assetId &&
      String(metadata.assetId) !== String(investment.assetId)
    ) {
      return {
        success: false,
        message: "Stripe payment asset mismatch",
        data: null,
      };
    }
    if (
      metadata.tokenAmount &&
      Number(metadata.tokenAmount) !== Number(investment.tokenAmount)
    ) {
      return {
        success: false,
        message: "Stripe payment token amount mismatch",
        data: null,
      };
    }

    const card = paymentIntent?.latest_charge?.payment_method_details?.card;
    const ref = paymentIntent.id;
    const existingPayment = await PaymentTransaction.findOne({
      transactionId: ref,
      paymentMethod: "CARD",
    }).lean();
    if (existingPayment) {
      return {
        success: true,
        message: "Card payment already verified.",
        data: {
          reference: ref,
          status: existingPayment.status || PAYMENT_STATUS[1],
          paymentInstructions: null,
          paymentId: existingPayment._id,
        },
      };
    }

    const paymentTransaction = await PaymentTransaction.create({
      userId: investment.userId,
      amount,
      currency: "SAR",
      paymentMethod: "CARD",
      transactionId: ref,
      cardDetails: {
        last4: card?.last4 || null,
        brand: card?.brand ? String(card.brand).toUpperCase() : null,
      },
      paidAt: paymentIntent.created
        ? new Date(paymentIntent.created * 1000)
        : new Date(),
      status: PAYMENT_STATUS[1],
      metadata: {
        stripePaymentIntentId: paymentIntent.id,
        stripeStatus: paymentIntent.status,
        stripeMetadata: metadata,
      },
    });
    if (!paymentTransaction) {
      return {
        success: false,
        message: "Failed to create payment transaction.",
        data: null,
      };
    }
    return {
      success: true,
      message: "Card payment verified successfully.",
      data: {
        reference: ref,
        status: PAYMENT_STATUS[1],
        paymentInstructions: null,
        paymentId: paymentTransaction._id,
      },
    };
  } catch (err) {
    console.warn("Card payment failed:", err.message);
    return {
      success: false,
      message: "Card payment failed.",
      data: null,
    };
  }
};

/**
 * Process Crypto Wallet - store tx hash, keep Pending for admin verification
 */
const processCryptoPayment = async (investment, amount) => {
  try {
    const result = await blockchainService.transferUSDT(
      investment.assetId.toString(),
      investment.fromWallet,
      investment.toWallet,
      investment.amount,
    );
    if (!result.success) {
      return {
        success: false,
        message: "Failed to transfer USDT.",
        data: null,
      };
    }
    // const ref = `CRYPTO-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const paymentTransaction = await PaymentTransaction.create({
      userId: investment.userId,
      ...(investment.stakingPoolId && { stakingPoolId: investment.stakingPoolId }),
      amount,
      currency: "USDT",
      paymentMethod: "CRYPTO",
      transactionId: result.txHash, //ref,
      cryptoDetails: {
        fromWallet: investment.fromWallet,
        toWallet: investment.toWallet,
        network: "ETH",
      },
      paidAt: new Date(),
      status: PAYMENT_STATUS[1],
    });
    if (!paymentTransaction) {
      return {
        success: false,
        message: "Failed to create payment transaction.",
        data: null,
      };
    }
    return {
      success: true,
      message: "Crypto payment processed successfully.",
      data: {
        reference: result.txHash, //ref,
        status: PAYMENT_STATUS[1], // COMPLETED
        payment: {
          method: "CRYPTO",
          amount,
          currency: "USDT",
          paymentId: paymentTransaction._id,
        },
        paymentInstructions: null,
        paymentId: paymentTransaction._id || null,
      },
    };
  } catch (err) {
    console.warn("Crypto payment failed:", err.message);
    return {
      success: false,
      message: "Crypto payment failed.",
      data: null,
    };
  }
  // if (!cryptoTransactionHash || !cryptoTransactionHash.trim()) {
  //   return {
  //     reference: null,
  //     status: INVESTMENT_STATUS[0],
  //     paymentInstructions: {
  //       method: "CRYPTO_WALLET",
  //       amount,
  //       currency: "USDT/USDC/ETH",
  //       instructions: "Send payment to the wallet address provided. Include the reference in the memo field.",
  //       walletAddress: process.env.CRYPTO_WALLET_ADDRESS || "0x...",
  //     },
  //   };
  // }
  // return {
  //   reference: cryptoTransactionHash.trim(),
  //   status: INVESTMENT_STATUS[0],
  //   paymentInstructions: null,
  // };
};

/**
 * Process payment based on method
 */
const processPayment = async (investment, amount, paymentMethod) => {
  switch (paymentMethod) {
    case PAYMENT_METHOD.SAR_BANK_TRANSFER:
      return processBankTransfer(investment, amount);
    case PAYMENT_METHOD.CREDIT_DEBIT_CARD:
      return processCardPayment(investment, amount);
    case PAYMENT_METHOD.CRYPTO_WALLET:
      return processCryptoPayment(investment, amount);
    default:
      throw new Error("Invalid payment method");
  }
};

module.exports = {
  processPayment,
  generateBankReference,
  processCryptoPayment,
};
