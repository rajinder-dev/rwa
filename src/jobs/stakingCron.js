/**
 * Staking maturity cron job.
 * Runs daily at 01:30 to process due stakings and credit rewards.
 * 
 * Set STAKING_CRON_ENABLED=false to disable.
 */

const cron = require("node-cron");
const stakingService = require("../services/stakingService");

const CRON_ENABLED = process.env.STAKING_CRON_ENABLED !== "false";
const CRON_SCHEDULE = process.env.STAKING_CRON_SCHEDULE || "30 1 * * *"; // Daily at 01:30

let stakingTask = null;

const startStakingCron = () => {
    if (!CRON_ENABLED) {
        console.log("[Staking Cron] Disabled (STAKING_CRON_ENABLED=false)");
        return;
    }

    stakingTask = cron.schedule(CRON_SCHEDULE, async () => {
        try {
            console.log("[Staking Cron] Running processDueStakings...");
            const result = await stakingService.processDueStakings();
            console.log(`[Staking Cron] Processed ${result.processed} matured staking position(s)`);
        } catch (err) {
            console.error("[Staking Cron] processDueStakings failed:", err.message);
        }
    });

    console.log("[Staking Cron] Started");
};

const stopStakingCron = () => {
    if (stakingTask) stakingTask.stop();
    stakingTask = null;
    console.log("[Staking Cron] Stopped");
};

module.exports = { startStakingCron, stopStakingCron };
