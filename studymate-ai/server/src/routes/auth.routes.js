import { Router } from 'express';
import * as c from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '../validators/auth.validators.js';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), c.register);
router.post('/login', authLimiter, validate({ body: loginSchema }), c.login);
router.post('/logout', c.logout);
router.get('/me', requireAuth, c.me);
router.post('/forgot-password', authLimiter, validate({ body: forgotPasswordSchema }), c.forgotPassword);
router.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), c.resetPassword);

export default router;
