import { ok } from '../utils/response.js';
import * as analytics from '../services/analytics.service.js';
import { getRecommendations } from '../services/recommendation.service.js';

export const overview = async (req, res) => ok(res, await analytics.getOverview(req.user.id));
export const subjects = async (req, res) => ok(res, await analytics.getSubjectAnalytics(req.user.id));
export const studyHours = async (req, res) => ok(res, await analytics.getStudyHours(req.user.id, req.valid.query.range));
export const performance = async (req, res) => ok(res, await analytics.getPerformance(req.user.id));
export const weakTopics = async (req, res) => ok(res, await analytics.getWeakTopics(req.user.id, req.valid.query.limit ?? 10));
export const readiness = async (req, res) => ok(res, await analytics.getReadiness(req.user.id));
export const consistency = async (req, res) => ok(res, await analytics.getConsistency(req.user.id, req.valid.query.weeks ?? 12));

export const recommend = async (req, res) => ok(res, await getRecommendations(req.user.id, { refresh: req.valid.query.refresh === 'true' || req.body?.refresh === true }));
