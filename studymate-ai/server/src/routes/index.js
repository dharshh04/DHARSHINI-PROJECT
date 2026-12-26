import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import authRoutes from './auth.routes.js';
import userRoutes from './users.routes.js';
import { chapterRoutes, examRoutes, subjectRoutes, topicRoutes } from './syllabus.routes.js';
import { plannerRoutes, sessionRoutes } from './planner.routes.js';
import {
  aiRoutes,
  analyticsRoutes,
  documentRoutes,
  focusRoutes,
  goalRoutes,
  notificationRoutes,
  quizRoutes,
  revisionRoutes,
  searchRoutes,
  syllabusRoutes,
} from './features.routes.js';

const router = Router();

// Public
router.use('/auth', authRoutes);

// Everything below requires a signed-in student
router.use(requireAuth);
router.use('/users', userRoutes);
router.use('/subjects', subjectRoutes);
router.use('/chapters', chapterRoutes);
router.use('/topics', topicRoutes);
router.use('/exams', examRoutes);
router.use('/syllabus', syllabusRoutes);
router.use('/planner', plannerRoutes);
router.use('/sessions', sessionRoutes);
router.use('/ai', aiRoutes);
router.use('/documents', documentRoutes);
router.use('/quizzes', quizRoutes);
router.use('/revision', revisionRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/focus', focusRoutes);
router.use('/goals', goalRoutes);
router.use('/notifications', notificationRoutes);
router.use('/search', searchRoutes);

export default router;
