import { Router } from 'express';
import * as c from '../controllers/users.controller.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import * as v from '../validators/user.validators.js';

const router = Router();

router.get('/profile', c.getProfile);
router.put('/profile', validate({ body: v.profileUpdate }), c.updateProfile);
router.put('/preferences', validate({ body: v.preferencesUpdate }), c.updatePreferences);
router.put('/password', authLimiter, validate({ body: v.changePasswordSchema }), c.changePassword);
router.delete('/account', authLimiter, validate({ body: v.deleteAccountSchema }), c.deleteAccount);
router.post('/onboarding', validate({ body: v.onboardingSchema }), c.completeOnboarding);

export default router;
