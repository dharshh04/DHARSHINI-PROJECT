import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { emailLayout, sendEmail } from './email.service.js';

/** Types that are also emailed when the student has enabled email notifications. */
const EMAIL_TYPES = new Set(['UPCOMING_EXAM', 'MISSED_SESSION', 'GOAL_DEADLINE', 'REVISION_REMINDER', 'TIMETABLE_UPDATE']);

/**
 * Create an in-app notification, respecting the student's per-type preferences.
 * A dedupeKey makes the call idempotent (used by background reminders).
 * @returns the notification, or null when disabled / already sent.
 */
export async function notify(userId, { type, title, message, link, dedupeKey }) {
  const prefs = await prisma.userPreference.findUnique({
    where: { userId },
    select: { notificationPrefs: true, emailNotifications: true },
  });
  const typePrefs = prefs?.notificationPrefs ?? {};
  if (type !== 'SYSTEM' && typePrefs[type] === false) return null;

  if (dedupeKey) {
    const exists = await prisma.notification.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
    if (exists) return null;
  }

  let notification;
  try {
    notification = await prisma.notification.create({ data: { userId, type, title, message, link, dedupeKey } });
  } catch (err) {
    if (err.code === 'P2002') return null; // created concurrently
    throw err;
  }

  if (prefs?.emailNotifications && EMAIL_TYPES.has(type) && env.smtpConfigured) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, fullName: true } });
    const url = link ? `${env.clientOrigins[0]}${link}` : env.clientOrigins[0];
    const result = await sendEmail({
      to: user.email,
      subject: `StudyMate AI · ${title}`,
      text: `${message}\n\nOpen StudyMate AI: ${url}`,
      html: emailLayout(title, `<p>${escape(message)}</p><p><a href="${url}" style="color:#6366f1;font-weight:600">Open StudyMate AI →</a></p>`),
    });
    if (result.delivered) await prisma.notification.update({ where: { id: notification.id }, data: { emailSent: true } });
  }
  return notification;
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
