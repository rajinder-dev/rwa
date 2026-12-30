// Load .env when started via `npm run worker:email` (no server.js bootstrap).
require("dotenv").config();
// BullMQ consumer: pulls jobs from Redis and runs the processor function.
const { Worker } = require("bullmq");
// Same SMTP routine as inline mode — only the process that runs differs.
const deliverEmail = require("../config/deliverEmail");
// Same queue name + Redis factory as the producer so worker and API agree on where jobs live.
const { QUEUE_NAME, createBullConnection } = require("../queues/emailQueue");

// One Redis connection dedicated to this worker (do not share with Queue in same process).
const connection = createBullConnection();

// Registers processor for QUEUE_NAME; blocks on Redis until jobs arrive.
const worker = new Worker(
  QUEUE_NAME,
  // Executed once per job; BullMQ passes retries automatically using queue defaultJobOptions.
  async (job) => {
    // Payload mirrors enqueueEmail() in emailQueue.js.
    const { to, subject, text, html } = job.data;
    // Actual SMTP send — failures here trigger retry/backoff then failed event.
    await deliverEmail({
      to,
      subject,
      text: text ?? "",
      html: html || undefined,
    });
  },
  { connection }
);

// Observability hooks (stdout; replace with logger if you centralize logs).
worker.on("completed", (job) => {
  console.log(`[email-worker] job ${job.id} completed`);
});

worker.on("failed", (job, err) => {
  console.error(
    `[email-worker] job ${job?.id} failed:`,
    err?.message || err
  );
});

/**
 * Stops accepting jobs, waits for current job to finish policy-wise, closes Redis, exits process.
 */
function shutdown() {
  console.log("[email-worker] shutting down…");
  worker
    .close()
    .then(() => connection.quit())
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

// Docker / PM2 / Ctrl+C typically send these — avoid orphaned Redis connections.
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Confirm worker started (helps when debugging “emails not sending” = worker not running).
console.log(
  `[email-worker] listening on queue "${QUEUE_NAME}" (REDIS_URL=${process.env.REDIS_URL ? "set" : "default"})`
);
