/**
 * Payout cron jobs - automatic creation and payment.
 *
 * Job 1 (create): Runs 1st of month at 00:05 - creates Payout records for previous period
 * Job 2 (pay): Runs daily at 01:00 - processes due payouts, credits user walletBalance
 *
 * Set PAYOUT_CRON_ENABLED=false to disable. Cron expressions in .env override defaults.
 */

const cron = require("node-cron");
const payoutService = require("../services/payoutService");




const CRON_ENABLED = process.env.PAYOUT_CRON_ENABLED !== "false";
const CRON_CREATE = process.env.PAYOUT_CRON_CREATE || "5 0 1 * *"; // 1st of month 00:05
const CRON_PAY = process.env.PAYOUT_CRON_PAY || "0 1 * * *"; // Daily at 01:00

let createTask = null;
let payTask = null;

const startPayoutCron = () => {
  if (!CRON_ENABLED) {
    console.log("[Payout Cron] Disabled (PAYOUT_CRON_ENABLED=false)");
    return;
  }

  createTask = cron.schedule(CRON_CREATE, async () => {
    try {
      console.log("[Payout Cron] Running createScheduledPayouts...");
      const result = await payoutService.createScheduledPayouts();
      console.log(`[Payout Cron] Created ${result.created} payout(s)`);
    } catch (err) {
      console.error("[Payout Cron] createScheduledPayouts failed:", err.message);
    }
  });

  payTask = cron.schedule(CRON_PAY, async () => {
    try {
      console.log("[Payout Cron] Running processDuePayouts...");
      const result = await payoutService.processDuePayouts();
      console.log(`[Payout Cron] Paid ${result.paid}, failed ${result.failed}`);
    } catch (err) {
      console.error("[Payout Cron] processDuePayouts failed:", err.message);
    }
  });

  console.log("[Payout Cron] Started (create, pay)");
};

const stopPayoutCron = () => {
  if (createTask) createTask.stop();
  if (payTask) payTask.stop();
  createTask = null;
  payTask = null;
  console.log("[Payout Cron] Stopped");
};

module.exports = { startPayoutCron, stopPayoutCron };
