import { DateTime } from 'luxon';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs, findOwned } from '../utils/ownership.js';
import { generateJson, isAiConfigured } from '../services/groq.service.js';
import { getPreferences } from '../services/user.service.js';

const include = { subject: { select: { id: true, name: true, color: true } }, exam: { select: { id: true, title: true, examDate: true } } };

/** Measured value of a goal from real activity inside its date window. */
async function measure(goal) {
  const window = { gte: goal.startDate, lte: goal.deadline };
  const subject = goal.subjectId ? { subjectId: goal.subjectId } : {};
  switch (goal.metric) {
    case 'STUDY_HOURS': {
      const agg = await prisma.studyLog.aggregate({ where: { userId: goal.userId, loggedAt: window, ...subject }, _sum: { minutes: true } });
      return Math.round(((agg._sum.minutes ?? 0) / 60) * 10) / 10;
    }
    case 'SESSIONS_COMPLETED':
      return prisma.studySession.count({ where: { userId: goal.userId, status: 'COMPLETED', type: { not: 'BREAK' }, completedAt: window, ...subject } });
    case 'TOPICS_COMPLETED':
      return prisma.topic.count({ where: { userId: goal.userId, status: 'COMPLETED', completedAt: window, ...subject } });
    case 'QUIZ_SCORE': {
      const agg = await prisma.quizAttempt.aggregate({
        where: { userId: goal.userId, status: 'SUBMITTED', submittedAt: window, ...(goal.subjectId ? { quizSet: { subjectId: goal.subjectId } } : {}) },
        _avg: { percentage: true },
      });
      return Math.round(agg._avg.percentage ?? 0);
    }
    case 'FOCUS_SESSIONS':
      return prisma.focusSession.count({ where: { userId: goal.userId, type: 'FOCUS', status: 'COMPLETED', startedAt: window } });
    default:
      return goal.currentValue;
  }
}

/** Attach progress and persist automatic status changes (completed / expired). */
async function withProgress(goal) {
  const value = await measure(goal);
  const progress = Math.min(100, Math.round((value / goal.targetValue) * 100));
  let { status, completedAt } = goal;
  if (status === 'ACTIVE' && value >= goal.targetValue) {
    status = 'COMPLETED';
    completedAt = new Date();
  } else if (status === 'ACTIVE' && goal.deadline < new Date()) {
    status = 'EXPIRED';
  } else if (status === 'EXPIRED' && value >= goal.targetValue) {
    status = 'COMPLETED';
    completedAt = new Date();
  }
  if (status !== goal.status) await prisma.studyGoal.update({ where: { id: goal.id }, data: { status, completedAt } });
  const msLeft = goal.deadline.getTime() - Date.now();
  return { ...goal, status, completedAt, value, progress, daysLeft: Math.ceil(msLeft / 86_400_000), autoTracked: goal.metric !== 'CUSTOM' };
}

export async function list(req, res) {
  const { status, type } = req.valid.query;
  const goals = await prisma.studyGoal.findMany({
    where: { userId: req.user.id, ...(type ? { type } : {}) },
    orderBy: [{ deadline: 'asc' }],
    include,
  });
  const withP = await Promise.all(goals.map(withProgress));
  return ok(res, status ? withP.filter((g) => g.status === status) : withP);
}

export async function create(req, res) {
  await assertOwnedRefs(req.user.id, req.valid.body);
  const goal = await prisma.studyGoal.create({ data: { ...req.valid.body, userId: req.user.id }, include });
  return created(res, await withProgress(goal), 'Goal created');
}

export async function update(req, res) {
  const existing = await findOwned('studyGoal', req.valid.params.id, req.user.id, { label: 'Goal' });
  await assertOwnedRefs(req.user.id, req.valid.body);
  const data = { ...req.valid.body };
  const start = data.startDate ?? existing.startDate;
  const end = data.deadline ?? existing.deadline;
  if (end < start) throw ApiError.badRequest('Deadline must be after the start date');
  if (data.status === 'COMPLETED' && existing.status !== 'COMPLETED') data.completedAt = new Date();
  if (data.status === 'ACTIVE') data.completedAt = null;
  // Editing the target or dates re-opens an expired goal so it is re-evaluated.
  if (existing.status === 'EXPIRED' && (data.deadline || data.targetValue) && !data.status) data.status = 'ACTIVE';
  const goal = await prisma.studyGoal.update({ where: { id: existing.id }, data, include });
  return ok(res, await withProgress(goal), { message: 'Goal updated' });
}

export async function remove(req, res) {
  await findOwned('studyGoal', req.valid.params.id, req.user.id, { label: 'Goal' });
  await prisma.studyGoal.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}

// ───────────────────────────── AI suggestions ─────────────────────────────

const suggestionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        title: z.string().max(191),
        description: z.string().max(500),
        type: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'SEMESTER', 'EXAM', 'LEARNING']).catch('WEEKLY'),
        metric: z.enum(['STUDY_HOURS', 'SESSIONS_COMPLETED', 'TOPICS_COMPLETED', 'QUIZ_SCORE', 'FOCUS_SESSIONS']).catch('STUDY_HOURS'),
        targetValue: z.coerce.number().positive().max(1000),
        subject: z.string().max(120).nullable().optional(),
      })
    )
    .min(1)
    .max(5),
});

const PERIOD_DAYS = { DAILY: 1, WEEKLY: 7, MONTHLY: 30, SEMESTER: 120, EXAM: 30, LEARNING: 30 };

async function recentStats(userId, zone) {
  const fourWeeksAgo = DateTime.now().setZone(zone).minus({ weeks: 4 }).toJSDate();
  const [minutes, sessions, topics, quiz, focus, subjects] = await Promise.all([
    prisma.studyLog.aggregate({ where: { userId, loggedAt: { gte: fourWeeksAgo } }, _sum: { minutes: true } }),
    prisma.studySession.groupBy({ by: ['status'], where: { userId, type: { not: 'BREAK' }, startTime: { gte: fourWeeksAgo, lte: new Date() } }, _count: true }),
    prisma.topic.count({ where: { userId, status: 'COMPLETED', completedAt: { gte: fourWeeksAgo } } }),
    prisma.quizAttempt.aggregate({ where: { userId, status: 'SUBMITTED', submittedAt: { gte: fourWeeksAgo } }, _avg: { percentage: true }, _count: true }),
    prisma.focusSession.count({ where: { userId, type: 'FOCUS', status: 'COMPLETED', startedAt: { gte: fourWeeksAgo } } }),
    prisma.subject.findMany({ where: { userId }, select: { id: true, name: true } }),
  ]);
  const count = (s) => sessions.find((x) => x.status === s)?._count ?? 0;
  const completed = count('COMPLETED');
  const planned = sessions.reduce((n, x) => n + x._count, 0);
  return {
    avgWeeklyStudyHours: Math.round(((minutes._sum.minutes ?? 0) / 60 / 4) * 10) / 10,
    weeklySessionsCompleted: Math.round((completed / 4) * 10) / 10,
    sessionCompletionRate: planned ? Math.round((completed / planned) * 100) : null,
    weeklyTopicsCompleted: Math.round((topics / 4) * 10) / 10,
    averageQuizScore: quiz._count ? Math.round(quiz._avg.percentage) : null,
    weeklyFocusSessions: Math.round((focus / 4) * 10) / 10,
    subjects,
  };
}

function ruleSuggestions(stats) {
  const hours = Math.max(2, Math.round((stats.avgWeeklyStudyHours || 5) * 1.1));
  const out = [
    { title: `Study ${hours} hours this week`, description: `About 10% more than your recent average of ${stats.avgWeeklyStudyHours} h/week — challenging but achievable.`, type: 'WEEKLY', metric: 'STUDY_HOURS', targetValue: hours },
    { title: `Complete ${Math.max(2, Math.ceil(stats.weeklyTopicsCompleted * 1.2) || 3)} topics this week`, description: 'Steady syllabus coverage keeps exam preparation on track.', type: 'WEEKLY', metric: 'TOPICS_COMPLETED', targetValue: Math.max(2, Math.ceil(stats.weeklyTopicsCompleted * 1.2) || 3) },
  ];
  if (stats.averageQuizScore !== null) {
    out.push({ title: `Average ${Math.min(100, stats.averageQuizScore + 10)}% on quizzes this month`, description: `Your recent average is ${stats.averageQuizScore}%.`, type: 'MONTHLY', metric: 'QUIZ_SCORE', targetValue: Math.min(100, stats.averageQuizScore + 10) });
  }
  out.push({ title: `Complete ${Math.max(5, Math.round(stats.weeklyFocusSessions * 1.2) || 10)} focus sessions this week`, description: 'Pomodoro sessions build a consistent study habit.', type: 'WEEKLY', metric: 'FOCUS_SESSIONS', targetValue: Math.max(5, Math.round(stats.weeklyFocusSessions * 1.2) || 10) });
  return out;
}

export async function suggest(req, res) {
  const prefs = await getPreferences(req.user.id);
  const zone = prefs.timeZone || 'UTC';
  const stats = await recentStats(req.user.id, zone);
  let suggestions;
  let source = 'rules';

  if (isAiConfigured()) {
    try {
      const { subjects, ...numbers } = stats;
      const result = await generateJson({
        userId: req.user.id,
        feature: 'goals.suggest',
        schema: suggestionSchema,
        maxTokens: 1200,
        system:
          'You are a study coach. Suggest 3–4 SMART study goals that are achievable given the student\'s recent performance (stretch about 10–25% beyond recent averages). Base targets only on the data provided. QUIZ_SCORE targets are percentages.',
        prompt: `Recent 4-week stats: ${JSON.stringify(numbers)}\nStudent's goals: daily ${prefs.dailyGoalMinutes} min, weekly ${prefs.weeklyGoalHours} h.\nSubjects: ${JSON.stringify(subjects.map((s) => s.name))}\n\nReturn JSON: { "suggestions": [{ "title", "description", "type": "DAILY|WEEKLY|MONTHLY|SEMESTER|EXAM|LEARNING", "metric": "STUDY_HOURS|SESSIONS_COMPLETED|TOPICS_COMPLETED|QUIZ_SCORE|FOCUS_SESSIONS", "targetValue": number, "subject": "optional subject name" }] }`,
      });
      suggestions = result.suggestions.map((s) => ({ ...s, targetValue: s.metric === 'QUIZ_SCORE' ? Math.min(100, s.targetValue) : s.targetValue }));
      source = 'ai';
    } catch {
      /* fall back to rule-based suggestions */
    }
  }
  if (!suggestions) suggestions = ruleSuggestions(stats);

  const today = DateTime.now().setZone(zone).startOf('day');
  const bySubject = new Map(stats.subjects.map((s) => [s.name.toLowerCase(), s.id]));
  return ok(res, {
    source,
    basedOn: { ...stats, subjects: undefined },
    suggestions: suggestions.map((s) => ({
      ...s,
      subjectId: s.subject ? bySubject.get(String(s.subject).toLowerCase()) ?? null : null,
      unit: { STUDY_HOURS: 'hours', SESSIONS_COMPLETED: 'sessions', TOPICS_COMPLETED: 'topics', QUIZ_SCORE: '%', FOCUS_SESSIONS: 'sessions' }[s.metric],
      startDate: today.toJSDate(),
      deadline: today.plus({ days: PERIOD_DAYS[s.type] - 1 }).endOf('day').toJSDate(),
    })),
  });
}
