const { processStripeWebhook } = require("../services/stripeWebhookService");

const stripeWebhookController = async (req, res) => {
  try {
    await processStripeWebhook(req);
    return res.status(200).json({ received: true });
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
};

module.exports = { stripeWebhookController };
