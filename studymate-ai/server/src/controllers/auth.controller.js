import * as authService from '../services/auth.service.js';
import { ok, created } from '../utils/response.js';
import { clearAuthCookie, setAuthCookie, signToken } from '../utils/jwt.js';

export async function register(req, res) {
  const user = await authService.registerUser(req.valid.body);
  const token = signToken(user);
  setAuthCookie(res, token);
  const profile = await authService.getUserWithPreferences(user.id);
  return created(res, { user: profile }, 'Account created');
}

export async function login(req, res) {
  const { remember } = req.valid.body;
  const user = await authService.authenticate(req.valid.body);
  const token = signToken(user, { remember });
  setAuthCookie(res, token, { remember });
  const profile = await authService.getUserWithPreferences(user.id);
  return ok(res, { user: profile }, { message: 'Signed in' });
}

export function logout(_req, res) {
  clearAuthCookie(res);
  return ok(res, null, { message: 'Signed out' });
}

export async function me(req, res) {
  const profile = await authService.getUserWithPreferences(req.user.id);
  return ok(res, { user: profile });
}

export async function forgotPassword(req, res) {
  await authService.requestPasswordReset(req.valid.body.email);
  return ok(res, null, {
    message: 'If an account exists for that email, a password reset link has been sent.',
  });
}

export async function resetPassword(req, res) {
  await authService.resetPassword(req.valid.body);
  clearAuthCookie(res);
  return ok(res, null, { message: 'Your password has been reset. Please sign in.' });
}
