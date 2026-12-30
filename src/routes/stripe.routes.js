const express = require("express");
const router = express.Router();
const { stripeWebhookController } = require("../controllers/stripeController");

// Stripe requires the raw request body for webhook signature verification.
router.post("/webhook", express.raw({ type: "application/json" }), stripeWebhookController);

module.exports = router;
