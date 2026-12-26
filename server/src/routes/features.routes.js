import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { uploadDocument } from '../middleware/upload.js';
import { idParams } from '../validators/common.js';
import * as ai from '../controllers/ai.controller.js';
import * as docs from '../controllers/documents.controller.js';
import * as quizzes from '../controllers/quizzes.controller.js';
import * as revision from '../controllers/revision.controller.js';
import * as analytics from '../controllers/analytics.controller.js';
import * as focus from '../controllers/focus.controller.js';
import * as goals from '../controllers/goals.controller.js';
import * as notifications from '../controllers/notifications.controller.js';
import * as searchCtrl from '../controllers/search.controller.js';
import * as syllabusAi from '../controllers/syllabusAnalyzer.controller.js';
import * as av from '../validators/ai.validators.js';
import * as qv from '../validators/quiz.validators.js';
import * as rv from '../validators/revision.validators.js';
import * as mv from '../validators/misc.validators.js';
import { syllabusImport } from '../validators/syllabus.validators.js';

// ───────────── AI assistant ─────────────
export const aiRoutes = Router();
aiRoutes.post('/chat', aiLimiter, validate({ body: av.chatSchema }), ai.chat);
aiRoutes.post('/explain', aiLimiter, validate({ body: av.explainSchema }), ai.explain);
aiRoutes.post('/summarize', aiLimiter, validate({ body: av.summarizeSchema }), async (req, res) => {
  const result = await docs.generateNotes(req.user.id, req.valid.body.documentId, req.valid.body.type, req.valid.body);
  res.json({ success: true, data: result });
});
aiRoutes.post('/recommend', aiLimiter, validate({ query: av.recommendQuery }), analytics.recommend);
aiRoutes.get('/conversations', validate({ query: av.conversationQuery }), ai.listConversations);
aiRoutes.get('/conversations/:id', validate({ params: idParams }), ai.getConversation);
aiRoutes.put('/conversations/:id', validate({ params: idParams, body: av.conversationUpdate }), ai.updateConversation);
aiRoutes.delete('/conversations/:id', validate({ params: idParams }), ai.deleteConversation);
aiRoutes.delete('/conversations/:id/messages', validate({ params: idParams }), ai.clearConversation);
aiRoutes.post('/conversations/:id/regenerate', aiLimiter, validate({ params: idParams }), ai.regenerate);

// ───────────── Documents / notes ─────────────
export const documentRoutes = Router();
documentRoutes.post('/upload', uploadDocument, docs.upload);
documentRoutes.get('/', docs.list);
documentRoutes.get('/:id', validate({ params: idParams }), docs.getOne);
documentRoutes.get('/:id/file', validate({ params: idParams }), docs.download);
documentRoutes.delete('/:id', validate({ params: idParams }), docs.remove);
documentRoutes.post('/:id/notes', aiLimiter, validate({ params: idParams, body: z.object({ type: av.noteTypeEnum, regenerate: z.boolean().optional() }) }), docs.notes);
documentRoutes.post('/:id/ask', aiLimiter, validate({ params: idParams, body: z.object({ question: z.string().trim().min(2, 'Ask a question').max(2000) }) }), docs.ask);
documentRoutes.get('/:id/conversation', validate({ params: idParams }), docs.conversation);
documentRoutes.delete('/:id/conversation', validate({ params: idParams }), docs.clearConversation);

// ───────────── Syllabus analyzer ─────────────
export const syllabusRoutes = Router();
syllabusRoutes.post('/analyze', aiLimiter, uploadDocument, syllabusAi.analyze);
syllabusRoutes.post('/import', validate({ body: syllabusImport }), syllabusAi.importStructure);

// ───────────── Quizzes ─────────────
export const quizRoutes = Router();
quizRoutes.post('/generate', aiLimiter, validate({ body: qv.generateQuizSchema }), quizzes.generate);
quizRoutes.get('/', validate({ query: qv.quizListQuery }), quizzes.list);
quizRoutes.post('/attempts/:attemptId/analyze', aiLimiter, validate({ params: qv.attemptParams }), quizzes.analyze);
quizRoutes.get('/:id', validate({ params: idParams }), quizzes.getOne);
quizRoutes.delete('/:id', validate({ params: idParams }), quizzes.remove);
quizRoutes.post('/:id/start', validate({ params: idParams }), quizzes.start);
quizRoutes.post('/:id/submit', validate({ params: idParams, body: qv.submitSchema }), quizzes.submit);
quizRoutes.get('/:id/results', validate({ params: idParams, query: qv.resultsQuery }), quizzes.results);
quizRoutes.get('/:id/attempts', validate({ params: idParams }), quizzes.attempts);

// ───────────── Revision ─────────────
export const revisionRoutes = Router();
revisionRoutes.get('/due', validate({ query: rv.dueQuery }), revision.due);
revisionRoutes.get('/stats', revision.stats);
revisionRoutes.get('/history', revision.history);
revisionRoutes.get('/cards', validate({ query: rv.cardQuery }), revision.list);
revisionRoutes.post('/cards', validate({ body: rv.cardCreate }), revision.create);
revisionRoutes.put('/cards/:id', validate({ params: idParams, body: rv.cardUpdate }), revision.update);
revisionRoutes.delete('/cards/:id', validate({ params: idParams }), revision.remove);
revisionRoutes.post('/review', validate({ body: rv.reviewSchema }), revision.review);
revisionRoutes.post('/generate', aiLimiter, validate({ body: rv.generateCardsSchema }), revision.generate);
revisionRoutes.get('/topics', revision.topics);
revisionRoutes.post('/topics/:id/review', validate({ params: idParams, body: rv.topicReviewSchema }), revision.reviewTopic);

// ───────────── Analytics ─────────────
export const analyticsRoutes = Router();
analyticsRoutes.get('/overview', analytics.overview);
analyticsRoutes.get('/subjects', analytics.subjects);
analyticsRoutes.get('/study-hours', validate({ query: z.object({ range: z.enum(['7d', '30d', '12w', '12m']).default('7d') }) }), analytics.studyHours);
analyticsRoutes.get('/performance', analytics.performance);
analyticsRoutes.get('/weak-topics', validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(50).optional() }) }), analytics.weakTopics);
analyticsRoutes.get('/readiness', analytics.readiness);
analyticsRoutes.get('/consistency', validate({ query: z.object({ weeks: z.coerce.number().int().min(1).max(52).optional() }) }), analytics.consistency);

// ───────────── Focus ─────────────
export const focusRoutes = Router();
focusRoutes.post('/start', validate({ body: mv.focusStart }), focus.start);
focusRoutes.post('/complete', validate({ body: mv.focusComplete }), focus.complete);
focusRoutes.get('/current', focus.current);
focusRoutes.get('/history', validate({ query: mv.focusHistoryQuery }), focus.history);
focusRoutes.get('/stats', focus.stats);

// ───────────── Goals ─────────────
export const goalRoutes = Router();
goalRoutes.get('/', validate({ query: mv.goalQuery }), goals.list);
goalRoutes.post('/suggest', aiLimiter, goals.suggest);
goalRoutes.post('/', validate({ body: mv.goalCreate }), goals.create);
goalRoutes.put('/:id', validate({ params: idParams, body: mv.goalUpdate }), goals.update);
goalRoutes.delete('/:id', validate({ params: idParams }), goals.remove);

// ───────────── Notifications ─────────────
export const notificationRoutes = Router();
notificationRoutes.get('/', validate({ query: mv.notificationQuery }), notifications.list);
notificationRoutes.get('/unread-count', notifications.unreadCount);
notificationRoutes.put('/read-all', notifications.markAllRead);
notificationRoutes.delete('/read', notifications.clearRead);
notificationRoutes.put('/:id/read', validate({ params: idParams }), notifications.markRead);
notificationRoutes.put('/:id/unread', validate({ params: idParams }), notifications.markUnread);
notificationRoutes.delete('/:id', validate({ params: idParams }), notifications.remove);

// ───────────── Search ─────────────
export const searchRoutes = Router();
searchRoutes.get('/', validate({ query: mv.searchQuery }), searchCtrl.search);
