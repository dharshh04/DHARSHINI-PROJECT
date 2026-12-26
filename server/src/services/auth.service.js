import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { defaultPreferences, getUserWithPreferences } from './user.service.js';
import { emailLayout, sendEmail } from './email.service.js';

const BCRYPT_ROUNDS = env.isTest ? 4 : 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

// A real hash so login timing is similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync('studymate-timing-guard', 4);

export const hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS);
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export async function registerUser({ fullName, email, password, educationLevel }) {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw ApiError.conflict('An account with this email already exists');

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      fullName,
      email,
      passwordHash,
      educationLevel,
      preferences: { create: defaultPreferences() },
    },
  });
  return user;
}

export async function authenticate({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) throw ApiError.unauthorized('Incorrect email or password', 'INVALID_CREDENTIALS');
  return prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
}

/**
 * Always resolves the same way whether or not the account exists, so the endpoint
 * cannot be used to discover registered emails.
 */
export async function requestPasswordReset(email) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, fullName: true, email: true } });
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  await prisma.user.update({
    where: { id: user.id },
    data: { resetTokenHash: sha256(token), resetTokenExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  });

  const resetUrl = `${env.clientOrigins[0]}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: 'Reset your StudyMate AI password',
    text: `Hi ${user.fullName},\n\nUse this link to reset your password (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: emailLayout(
      'Reset your password',
      `<p>Hi ${escapeHtml(user.fullName)},</p><p>Use the button below to choose a new password. The link is valid for 1 hour.</p>
       <p><a href="${resetUrl}" style="display:inline-block;background:#6366f1;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">Reset password</a></p>
       <p style="color:#64748b;font-size:13px">If you did not request this, you can safely ignore this email.</p>`
    ),
  });
}

export async function resetPassword({ token, password }) {
  const user = await prisma.user.findFirst({
    where: { resetTokenHash: sha256(token), resetTokenExpiresAt: { gt: new Date() } },
    select: { id: true },
  });
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired. Please request a new one.');

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(password),
      resetTokenHash: null,
      resetTokenExpiresAt: null,
      tokenVersion: { increment: 1 }, // sign out every existing session
    },
  });
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw ApiError.badRequest('Your current password is incorrect');
  }
  return prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
  });
}

export async function verifyPassword(userId, plain) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return Boolean(user) && bcrypt.compare(plain, user.passwordHash);
}

export { getUserWithPreferences };

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
