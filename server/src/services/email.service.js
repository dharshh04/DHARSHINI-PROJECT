import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter;

function getTransporter() {
  if (!env.smtpConfigured) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

/**
 * Send an email. Without SMTP configuration the message is written to the server
 * log (development fallback) and { delivered: false } is returned — callers must
 * not report delivery to the user in that case.
 */
export async function sendEmail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    if (!env.isTest) {
      console.info(`\n[email:not-configured] To: ${to}\nSubject: ${subject}\n${text}\n`);
    }
    return { delivered: false };
  }
  try {
    await t.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
    return { delivered: true };
  } catch (err) {
    console.error('[email] Failed to send:', err.message);
    return { delivered: false, error: err.message };
  }
}

export function emailLayout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:32px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
    <div style="padding:20px 28px;background:#6366f1;color:#fff;font-weight:700;font-size:18px">StudyMate AI</div>
    <div style="padding:28px"><h2 style="margin:0 0 12px;font-size:20px">${title}</h2>${bodyHtml}</div>
    <div style="padding:16px 28px;color:#64748b;font-size:12px;border-top:1px solid #e2e8f0">You are receiving this because you have a StudyMate AI account.</div>
  </div></body></html>`;
}
