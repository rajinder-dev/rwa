const mongoose = require("mongoose");
const PaymentTransaction = require("../models/payment");
const { PAYMENT_STATUS } = require("../applicationConstants");
const { getStripeClient } = require("../config/stripe");
const { fulfillPrimaryPurchaseAfterCardPayment } = require("./investorService");

function mapStripeIntentStatus(status) {
  if (status === "succeeded") return PAYMENT_STATUS[1];
  if (status === "canceled" || status === "requires_payment_method") {
    return PAYMENT_STATUS[2];
  }
  return PAYMENT_STATUS[0];
}

async function upsertCardPaymentFromIntent(paymentIntent) {
  const stripe = getStripeClient();
  const detailedIntent = await stripe.paymentIntents.retrieve(paymentIntent.id, {
    expand: ["latest_charge.payment_method_details.card"],
  });

  const status = mapStripeIntentStatus(detailedIntent.status);
  const card = detailedIntent?.latest_charge?.payment_method_details?.card;
  const metadata = detailedIntent.metadata || {};
  const baseUpdate = {
    amount: Number(detailedIntent.amount || 0) / 100,
    currency: String(detailedIntent.currency || "sar").toUpperCase(),
    status,
    paidAt:
      detailedIntent.status === "succeeded" && detailedIntent.created
        ? new Date(detailedIntent.created * 1000)
        : null,
    cardDetails: {
      last4: card?.last4 || null,
      brand: card?.brand ? String(card.brand).toUpperCase() : null,
    },
    metadata: {
      stripePaymentIntentId: detailedIntent.id,
      stripeStatus: detailedIntent.status,
      stripeMetadata: metadata,
    },
    failureReason: detailedIntent?.last_payment_error?.message || null,
  };

  const existing = await PaymentTransaction.findOne({
    transactionId: detailedIntent.id,
    paymentMethod: "CARD",
  });
  if (existing) {
    Object.assign(existing, baseUpdate);
    await existing.save();
    return;
  }

  if (!metadata.userId || !mongoose.Types.ObjectId.isValid(String(metadata.userId))) {
    return;
  }
  await PaymentTransaction.create({
    userId: new mongoose.Types.ObjectId(String(metadata.userId)),
    paymentMethod: "CARD",
    transactionId: detailedIntent.id,
    ...baseUpdate,
  });
}

async function processStripeWebhook(req) {
  const stripe = getStripeClient();
  const sig = req.headers["stripe-signature"];
  if (!sig) throw new Error("Missing stripe signature");
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("Missing STRIPE_WEBHOOK_SECRET");
  }

  const event = stripe.webhooks.constructEvent(
    req.body,
    sig,
    process.env.STRIPE_WEBHOOK_SECRET
  );

  if (
    event.type === "payment_intent.succeeded" ||
    event.type === "payment_intent.payment_failed" ||
    event.type === "payment_intent.canceled" ||
    event.type === "payment_intent.processing"
  ) {
    await upsertCardPaymentFromIntent(event.data.object);
  }

  if (event.type === "payment_intent.succeeded") {
    const metaUserId = event.data.object?.metadata?.userId;
    if (metaUserId && mongoose.Types.ObjectId.isValid(String(metaUserId))) {
      try {
        await fulfillPrimaryPurchaseAfterCardPayment({
          paymentIntentId: event.data.object.id,
          userId: String(metaUserId),
          waitForConcurrentFulfillment: false,
        });
      } catch (err) {
        console.warn("Stripe webhook primary fulfill:", err.message);
      }
    }
  }
}

module.exports = { processStripeWebhook };
