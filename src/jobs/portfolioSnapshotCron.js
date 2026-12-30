/**
 * Portfolio snapshot cron - stores daily portfolio value for totalPortfolioChangePercent.
 *
 * Runs daily at 00:05 - creates snapshots for yesterday for all users with portfolio activity.
 * Set PORTFOLIO_SNAPSHOT_CRON_ENABLED=false to disable.
 */

const cron = require("node-cron");
const portfolioSnapshotService = require("../services/portfolioSnapshotService");

const CRON_ENABLED = process.env.PORTFOLIO_SNAPSHOT_CRON_ENABLED !== "false";
const CRON_SCHEDULE = process.env.PORTFOLIO_SNAPSHOT_CRON || "5 0 * * *"; // Daily at 00:05

let snapshotTask = null;

const startPortfolioSnapshotCron = () => {
  if (!CRON_ENABLED) {
    console.log("[Portfolio Snapshot Cron] Disabled (PORTFOLIO_SNAPSHOT_CRON_ENABLED=false)");
    return;
  }

  snapshotTask = cron.schedule(CRON_SCHEDULE, async () => {
    try {
      console.log("[Portfolio Snapshot Cron] Running createDailySnapshots...");
      const result = await portfolioSnapshotService.createDailySnapshots();
      console.log(`[Portfolio Snapshot Cron] Created ${result.created} snapshot(s)`);
    } catch (err) {
      console.error("[Portfolio Snapshot Cron] createDailySnapshots failed:", err.message);
    }
  });

  console.log("[Portfolio Snapshot Cron] Started");
};

const stopPortfolioSnapshotCron = () => {
  if (snapshotTask) snapshotTask.stop();
  snapshotTask = null;
  console.log("[Portfolio Snapshot Cron] Stopped");
};

module.exports = { startPortfolioSnapshotCron, stopPortfolioSnapshotCron };
