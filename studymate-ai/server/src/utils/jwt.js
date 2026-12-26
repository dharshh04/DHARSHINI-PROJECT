import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const AUTH_COOKIE = 'sm_token';

export function signToken(user, { remember = false } = {}) {
  const expiresIn = remember ? env.JWT_REMEMBER_EXPIRES_IN : env.JWT_EXPIRES_IN;
  return jwt.sign({ sub: String(user.id), tv: user.tokenVersion }, env.JWT_SECRET, {
    expiresIn,
    issuer: 'studymate-ai',
  });
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { issuer: 'studymate-ai' });
}

/** Convert "30d" / "12h" / "15m" / "45s" / plain seconds to milliseconds. */
export function durationToMs(value) {
  const match = /^(\d+)\s*([smhd]?)$/i.exec(String(value).trim());
  if (!match) return 24 * 60 * 60 * 1000;
  const n = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  return n * { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
}

export function setAuthCookie(res, token, { remember = false } = {}) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    // Without "remember me" the cookie is a browser-session cookie.
    ...(remember ? { maxAge: durationToMs(env.JWT_REMEMBER_EXPIRES_IN) } : {}),
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, secure: env.isProd, sameSite: 'lax', path: '/' });
}
