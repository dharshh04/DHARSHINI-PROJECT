import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { AUTH_COOKIE, verifyToken } from '../utils/jwt.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return req.cookies?.[AUTH_COOKIE] ?? null;
}

/** Requires a valid JWT. Sets req.user = { id, email, fullName, onboardingCompleted }. */
export async function requireAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next(ApiError.unauthorized());

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(ApiError.unauthorized('Your session has expired. Please sign in again.', 'TOKEN_EXPIRED'));
    }
    return next(ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN'));
  }

  const userId = Number(payload.sub);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, fullName: true, onboardingCompleted: true, tokenVersion: true },
  });

  // tokenVersion changes on password change/reset, which revokes older tokens.
  if (!user || user.tokenVersion !== payload.tv) {
    return next(ApiError.unauthorized('Your session is no longer valid. Please sign in again.', 'TOKEN_REVOKED'));
  }

  req.user = { id: user.id, email: user.email, fullName: user.fullName, onboardingCompleted: user.onboardingCompleted };
  next();
}
