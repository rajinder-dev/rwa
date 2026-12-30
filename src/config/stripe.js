const Stripe = require("stripe");

let stripeClient = null;

function getStripeClient() {
  if (stripeClient) return stripeClient;

  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("Stripe is not configured (missing STRIPE_SECRET_KEY)");
  }

  stripeClient = new Stripe(key);
  return stripeClient;
}

module.exports = { getStripeClient };
