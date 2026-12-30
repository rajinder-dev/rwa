/**
 * Single entry for app email. All paths go through ../config/sendEmail, which:
 * - enqueues to BullMQ when EMAIL_QUEUE_ENABLED=true (run `npm run worker:email`), or
 * - sends via SMTP immediately otherwise.
 */
const sendMail = require("../config/sendEmail");

/**
 * Object-shaped API (matches nodemailer-style payloads used across services).
 * @param {{ to: string, subject: string, text: string, html?: string }} opts
 */
exports.sendTransactionalEmail = async (opts) => {
  return sendMail(opts);
};

/**
 * Legacy three-argument helper (e.g. notificationService).
 */
exports.sendEmail = async (email, subject, message) => {
  await sendMail({
    to: email,
    subject,
    text: message,
  });
  console.log(`📧 Email queued/sent to ${email}: ${subject}`);
  return true;
};
