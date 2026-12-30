// BullMQ: Redis-backed job queue API (producer side in the HTTP app).
const { Queue } = require("bullmq");
// ioredis: Redis client BullMQ uses internally (separate from the app’s `redis` v5 client).
const IORedis = require("ioredis");

// Logical queue name; worker must subscribe to the same string.
const QUEUE_NAME = "transactional-email";

/**
 * Returns true only when env explicitly enables queued email.
 * Any value other than the string "true" keeps legacy inline SMTP in the API process.
 */
function isEmailQueueEnabled() {
  return process.env.EMAIL_QUEUE_ENABLED === "true";
}

/**
 * Creates a new ioredis connection for BullMQ.
 * maxRetriesPerRequest: null is required by BullMQ for blocking commands.
 */
function createBullConnection() {
  const url = process.env.REDIS_URL || "redis://127.0.0.1:6379";
  return new IORedis(url, {
    maxRetriesPerRequest: null,
  });
}

// Lazy singleton so we do not open Redis until the first enqueue.
let queueInstance = null;

/**
 * Returns a shared Queue instance (creates it on first use).
 * defaultJobOptions apply to every job.add unless overridden per job.
 */
function getEmailQueue() {
  if (!queueInstance) {
    queueInstance = new Queue(QUEUE_NAME, {
      // Dedicated Redis connection for this queue producer.
      connection: createBullConnection(),
      defaultJobOptions: {
        attempts: 5, // Retry up to 5 times on failure (e.g. SMTP timeout).
        backoff: { type: "exponential", delay: 3000 }, // 3s, 6s, 12s, … between retries.
        removeOnComplete: { count: 1000 }, // Trim Redis: keep metadata for last 1000 successes.
        removeOnFail: { count: 5000 }, // Keep more failed job records for debugging.
      },
    });
  }
  return queueInstance;
}

/**
 * Pushes one email as a BullMQ job. Payload is JSON stored in Redis until a worker processes it.
 */
async function enqueueEmail({ to, subject, text, html }) {
  const queue = getEmailQueue();
  // Job name "send" is arbitrary; worker listens for all jobs on this queue.
  await queue.add(
    "send",
    {
      to,
      subject,
      text: text ?? "", // Never store undefined in Redis payload.
      html: html || null,
    },
    {} // Per-job overrides could go here (priority, delay, jobId, …).
  );
}

/**
 * Closes the queue and its Redis connection (e.g. graceful API shutdown).
 * Safe to call multiple times after the first close.
 */
async function closeEmailQueue() {
  if (queueInstance) {
    await queueInstance.close();
    queueInstance = null;
  }
}

module.exports = {
  QUEUE_NAME,
  isEmailQueueEnabled,
  createBullConnection,
  enqueueEmail,
  closeEmailQueue,
};
