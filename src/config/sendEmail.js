// SMTP delivery implementation (used when queue is disabled or by the worker).
const deliverEmail = require("./deliverEmail");
// BullMQ producer: toggle + enqueue job to Redis.
const {
  isEmailQueueEnabled,
  enqueueEmail,
} = require("../queues/emailQueue");

/**
 * Public email API for the whole app.
 * - When EMAIL_QUEUE_ENABLED=true → job is stored in Redis; a separate worker sends SMTP.
 * - Otherwise → send immediately in this process (same behaviour as before the queue).
 *
 * @param {{ to: string, subject: string, text: string, html?: string }} args
 */
module.exports = async function sendEmail({ to, subject, text, html }) {
  // Queue path: fast return after Redis accepts the job (SMTP happens later in worker).
  if (isEmailQueueEnabled()) {
    return enqueueEmail({ to, subject, text, html });
  }
  // Inline path: nodemailer runs here; no Redis job.
  return deliverEmail({ to, subject, text, html });
};
