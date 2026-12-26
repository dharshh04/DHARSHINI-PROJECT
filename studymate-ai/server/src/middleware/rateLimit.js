import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (_req, res, _next, options) =>
  res.status(options.statusCode).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: options.message },
  });

const common = { standardHeaders: 'draft-8', legacyHeaders: false, handler, skip: () => env.isTest };

/** Broad limit for the whole API. */
export const apiLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  message: 'Too many requests. Please slow down and try again shortly.',
});

/** Login / register / password reset — brute-force protection. */
export const authLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 25,
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
});

/** AI endpoints — protects the Groq quota. Keyed per user when signed in. */
export const aiLimiter = rateLimit({
  ...common,
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => (req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
  message: 'You are sending AI requests too quickly. Please wait a minute and try again.',
});
