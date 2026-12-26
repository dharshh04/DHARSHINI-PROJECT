import { Router } from 'express';
import * as planner from '../controllers/planner.controller.js';
import * as sessions from '../controllers/sessions.controller.js';
import { validate } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { idParams } from '../validators/common.js';
import * as v from '../validators/planner.validators.js';

export const plannerRoutes = Router();
plannerRoutes.post('/generate', aiLimiter, validate({ body: v.generateSchema }), planner.generate);
plannerRoutes.get('/', planner.list);
plannerRoutes.get('/active', planner.active);
plannerRoutes.post('/approve', validate({ body: v.approveSchema }), planner.approve);
plannerRoutes.post('/reschedule', validate({ body: v.rescheduleSchema }), planner.reschedule);
plannerRoutes.post('/reschedule/confirm', validate({ body: v.confirmRescheduleSchema }), planner.confirmReschedule);
plannerRoutes.get('/:id', validate({ params: idParams }), planner.getOne);
plannerRoutes.get('/:id/pdf', validate({ params: idParams }), planner.pdf);
plannerRoutes.delete('/:id', validate({ params: idParams }), planner.remove);

export const sessionRoutes = Router();
sessionRoutes.get('/', validate({ query: v.sessionQuery }), sessions.list);
sessionRoutes.get('/today', sessions.today);
sessionRoutes.post('/', validate({ body: v.sessionCreate }), sessions.create);
sessionRoutes.get('/:id', validate({ params: idParams }), sessions.getOne);
sessionRoutes.put('/:id', validate({ params: idParams, body: v.sessionUpdate }), sessions.update);
sessionRoutes.delete('/:id', validate({ params: idParams }), sessions.remove);
sessionRoutes.post('/:id/start', validate({ params: idParams }), sessions.start);
sessionRoutes.post('/:id/complete', validate({ params: idParams, body: v.completeSchema }), sessions.complete);
sessionRoutes.post('/:id/incomplete', validate({ params: idParams, body: v.incompleteSchema }), sessions.incomplete);
