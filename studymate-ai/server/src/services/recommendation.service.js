import { z } from 'zod';
import { generateJson, isAiConfigured } from './groq.service.js';
import { getOverview, getSubjectAnalytics, getWeakTopics, getStudyHours } from './analytics.service.js';
import { prisma } from '../config/prisma.js';

const CACHE_MS = 30 * 60 * 1000;
const cache = new Map(); // userId → { at, value }

const recSchema = z.object({
  recommendations: z
    .array(
      z.object({
        title: z.string().max(120),
        detail: z.string().max(500),
        priority: z.enum(['high', 'medium', 'low']).catch('medium'),
        category: z.enum(['planning', 'subject', 'revision', 'quiz', 'consistency', 'exam', 'wellbeing']).catch('planning'),
        action: z.enum(['planner', 'subjects', 'revision', 'quizzes', 'focus', 'analytics', 'goals', 'assistant']).catch('planner'),
      })
    )
    .max(6),
});

const ACTION_LINKS = {
  planner: { label: 'Open planner', link: '/planner' },
  subjects: { label: 'View subjects', link: '/subjects' },
  revision: { label: 'Start revision', link: '/revision' },
  quizzes: { label: 'Take a quiz', link: '/quizzes' },
  focus: { label: 'Start focus timer', link: '/focus' },
  analytics: { label: 'See analytics', link: '/analytics' },
  goals: { label: 'Review goals', link: '/goals' },
  assistant: { label: 'Ask the AI tutor', link: '/assistant' },
};

/** Collect the facts recommendations may be based on. */
async function gatherFacts(userId) {
  const [overview, subjects, weak, hours, exams] = await Promise.all([
    getOverview(userId),
    getSubjectAnalytics(userId),
    getWeakTopics(userId, 5),
    getStudyHours(userId, '7d'),
    prisma.exam.findMany({ where: { userId, examDate: { gte: new Date() } }, orderBy: { examDate: 'asc' }, take: 5, include: { subject: { select: { name: true } } } }),
  ]);
  return {
    overview: {
      totalStudyHours: Math.round(overview.totalStudyMinutes / 6) / 10,
      studyHoursThisWeek: Math.round(overview.weekStudyMinutes / 6) / 10,
      weeklyGoalHours: Math.round(overview.weeklyGoalMinutes / 6) / 10,
      currentStreakDays: overview.streak.current,
      missedSessionsNotRescheduled: overview.missedSessions,
      pendingTasks: overview.pendingTasks,
      overallSyllabusCompletion: overview.overallCompletion,
      averageQuizScore: overview.averageQuizScore,
      revisionCardsDue: overview.dueRevisionCards,
    },
    subjects: subjects.map((s) => ({
      name: s.name,
      completionPercent: s.progress,
      averageMastery: s.averageMastery,
      averageQuizScore: s.averageQuizScore,
      hoursStudied: Math.round(s.studiedMinutes / 6) / 10,
      missedSessions: s.missedSessions,
      nextExamInDays: s.nextExam ? Math.ceil((new Date(s.nextExam.examDate) - Date.now()) / 86_400_000) : null,
    })),
    weakTopics: weak.topics.map((t) => ({ topic: t.title, subject: t.subject.name, reasons: t.reasons })),
    last7DaysMinutes: hours.series.map((b) => ({ day: b.label, planned: b.plannedMinutes, actual: b.actualMinutes })),
    upcomingExams: exams.map((e) => ({ title: e.title, subject: e.subject?.name ?? null, inDays: Math.ceil((e.examDate - Date.now()) / 86_400_000) })),
  };
}

/** Deterministic recommendations from the same facts (used when AI is unavailable). */
export function ruleBasedRecommendations(facts) {
  const out = [];
  const { overview, subjects, weakTopics, upcomingExams } = facts;

  if (subjects.length === 0) {
    return [{ title: 'Add your subjects', detail: 'Add your subjects and chapters so StudyMate AI can build a personalised plan and track your progress.', priority: 'high', category: 'planning', action: 'subjects' }];
  }
  const exam = upcomingExams.find((e) => e.inDays <= 14);
  if (exam) {
    const subj = subjects.find((s) => s.name === exam.subject);
    out.push({
      title: `${exam.title} is in ${exam.inDays} day${exam.inDays === 1 ? '' : 's'}`,
      detail: subj ? `${subj.name} is ${subj.completionPercent}% complete. Prioritise its remaining topics and schedule revision before the exam.` : 'Make sure revision sessions are scheduled before the exam.',
      priority: 'high',
      category: 'exam',
      action: 'planner',
    });
  }
  const lowest = [...subjects].filter((s) => s.completionPercent < 100).sort((a, b) => a.completionPercent - b.completionPercent)[0];
  const avg = subjects.reduce((n, s) => n + s.completionPercent, 0) / subjects.length;
  if (lowest && subjects.length > 1 && lowest.completionPercent < avg - 10) {
    out.push({
      title: `${lowest.name} is behind your other subjects`,
      detail: `${lowest.name} is ${lowest.completionPercent}% complete versus an average of ${Math.round(avg)}%. Consider scheduling additional sessions for it.`,
      priority: 'medium',
      category: 'subject',
      action: 'planner',
    });
  }
  if (weakTopics[0]) {
    out.push({
      title: `Strengthen "${weakTopics[0].topic}"`,
      detail: `${weakTopics[0].subject}: ${weakTopics[0].reasons.join('; ')}. Review it with the AI tutor, then take a short quiz.`,
      priority: 'medium',
      category: 'quiz',
      action: 'assistant',
    });
  }
  if (overview.missedSessionsNotRescheduled > 0) {
    out.push({
      title: `Reschedule ${overview.missedSessionsNotRescheduled} missed session${overview.missedSessionsNotRescheduled > 1 ? 's' : ''}`,
      detail: 'Use smart rescheduling to find new slots that fit your availability and exam deadlines.',
      priority: 'medium',
      category: 'planning',
      action: 'planner',
    });
  }
  if (overview.revisionCardsDue > 0) {
    out.push({ title: `${overview.revisionCardsDue} flashcards are due`, detail: 'Reviewing due cards today keeps your spaced-repetition schedule on track.', priority: 'low', category: 'revision', action: 'revision' });
  }
  if (overview.weeklyGoalHours > 0 && overview.studyHoursThisWeek < overview.weeklyGoalHours * 0.5) {
    out.push({
      title: 'Build momentum this week',
      detail: `You have studied ${overview.studyHoursThisWeek} of your ${overview.weeklyGoalHours}-hour weekly goal. A couple of focused Pomodoro sessions today will help.`,
      priority: 'low',
      category: 'consistency',
      action: 'focus',
    });
  }
  return out.slice(0, 5);
}

export async function getRecommendations(userId, { refresh = false } = {}) {
  const hit = cache.get(userId);
  if (hit && !refresh && Date.now() - hit.at < CACHE_MS) return hit.value;

  const facts = await gatherFacts(userId);
  let recommendations;
  let source = 'rules';
  let aiError = null;

  if (isAiConfigured() && facts.subjects.length > 0) {
    try {
      const result = await generateJson({
        userId,
        feature: 'ai.recommend',
        schema: recSchema,
        maxTokens: 1500,
        system:
          'You are an academic coach. Write 3–5 specific, actionable study recommendations based ONLY on the student data provided. ' +
          'Quote real numbers from the data. Never invent subjects, scores, exams or trends that are not in the data. If data is sparse, recommend building data (e.g. take a quiz).',
        prompt: `Student data:\n${JSON.stringify(facts)}\n\nReturn JSON: { "recommendations": [{ "title": string, "detail": string, "priority": "high|medium|low", "category": "planning|subject|revision|quiz|consistency|exam|wellbeing", "action": "planner|subjects|revision|quizzes|focus|analytics|goals|assistant" }] }`,
      });
      recommendations = result.recommendations;
      source = 'ai';
    } catch (err) {
      aiError = err.message;
    }
  }
  if (!recommendations?.length) recommendations = ruleBasedRecommendations(facts);

  const value = {
    source,
    aiError,
    generatedAt: new Date().toISOString(),
    recommendations: recommendations.map((r) => ({ ...r, ...ACTION_LINKS[r.action] })),
  };
  cache.set(userId, { at: Date.now(), value });
  return value;
}

export { gatherFacts };
