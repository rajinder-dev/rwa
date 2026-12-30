// Nodemailer: low-level SMTP client for Gmail (or whatever service is configured).
const nodemailer = require("nodemailer");

/**
 * Sends exactly one email over SMTP.
 * Called by: (1) email worker after dequeuing a BullMQ job, or (2) sendEmail() when the queue is off.
 *
 * @param {{ to: string, subject: string, text: string, html?: string }} opts
 */
module.exports = async function deliverEmail({ to, subject, text, html }) {
  // Build transport from env (same settings as the original sendEmail implementation).
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  // Minimal RFC fields; html is optional second body part.
  const mail = {
    from: `"${process.env.SMTP_FROM}" <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
  };
  // Only attach HTML part when provided (multipart/alternative style).
  if (html) mail.html = html;

  // Blocking network I/O — why we offload to a worker when the queue is enabled.
  await transporter.sendMail(mail);
};
