import { DateTime } from 'luxon';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { buildSchedule, findRescheduleSlots, formatMinutes } from './scheduler/engine.js';
import { generateJson } from './groq.service.js';
import { getPreferences } from './user.service.js';
import { notify } from './notification.service.js';
import { pct } from './progress.service.js';

const PRIORITY_W = { LOW: 0.8, MEDIUM: 1, HIGH: 1.25 };
const DIFF_W = { EASY: 0.9, MEDIUM: 1, HARD: 1.2 };
const DIFF_MINUTES = { EASY: 0.85, MEDIUM: 1, HARD: 1.25 };
const STATUS_W = { NOT_STARTED: 1, IN_PROGRESS: 1.05, NEEDS_REVISION: 1.15 };
const STATUS_MINUTES = { NOT_STARTED: 1, IN_PROGRESS: 0.6, NEEDS_REVISION: 0.5 };

const ACTIVE_SCOPE = [{ planId: null }, { plan: { status: 'APPROVED' } }];

export const sessionInclude = {
  subject: { select: { id: true, name: true, color: true } },
  chapter: { select: { id: true, title: true } },
  topic: { select: { id: true, title: true, status: true } },
};

// ───────────────────────────── data gathering ─────────────────────────────

/** Accuracy per subject and per topic from submitted quiz attempts (0–1). */
export async function getQuizPerformance(userId) {
  const attempts = await prisma.quizAttempt.findMany({
    where: { userId, status: 'SUBMITTED' },
    orderBy: { submittedAt: 'desc' },
    take: 100,
    select: { percentage: true, quizSet: { select: { subjectId: true } } },
  });
  const subj = new Map();
  for (const a of attempts) {
    const id = a.quizSet.subjectId;
    if (!id) continue;
    const s = subj.get(id) ?? { sum: 0, n: 0 };
    s.sum += a.percentage;
    s.n += 1;
    subj.set(id, s);
  }

  const answers = await prisma.quizAnswer.findMany({
    where: { attempt: { userId, status: 'SUBMITTED' }, question: { topicId: { not: null } } },
    select: { isCorrect: true, question: { select: { topicId: true } } },
    take: 2000,
    orderBy: { id: 'desc' },
  });
  const topic = new Map();
  for (const a of answers) {
    const t = topic.get(a.question.topicId) ?? { correct: 0, n: 0 };
    t.correct += a.isCorrect ? 1 : 0;
    t.n += 1;
    topic.set(a.question.topicId, t);
  }

  return {
    bySubject: new Map([...subj].map(([id, s]) => [id, s.sum / s.n / 100])),
    byTopic: new Map([...topic].map(([id, t]) => [id, t.correct / t.n])),
  };
}

async function gatherPlanningData(userId, subjectIds) {
  const subjects = await prisma.subject.findMany({
    where: { userId, ...(subjectIds?.length ? { id: { in: subjectIds } } : {}) },
    include: {
      chapters: {
        orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        include: { topics: { orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] } },
      },
    },
  });
  if (subjectIds?.length && subjects.length !== new Set(subjectIds).size) throw ApiError.notFound('Subject');

  const exams = await prisma.exam.findMany({
    where: { userId, examDate: { gte: new Date() }, subjectId: { in: subjects.map((s) => s.id) } },
    orderBy: { examDate: 'asc' },
  });
  const performance = await getQuizPerformance(userId);
  return { subjects, exams, performance };
}

const perfFactor = (accuracy) => (accuracy === undefined ? 1 : 1 + (0.7 - accuracy) * 0.5);
const masteryFactor = (mastery) => 1 + (50 - (mastery ?? 0)) / 200;

/** Turn the syllabus into schedulable learning items with priority scores and deadlines. */
export function buildWorkItems({ subjects, exams, performance, ai, timeZone }) {
  const nextExam = new Map();
  for (const e of exams) if (e.subjectId && !nextExam.has(e.subjectId)) nextExam.set(e.subjectId, e);

  const items = [];
  subjects.forEach((subject, sIdx) => {
    const exam = nextExam.get(subject.id);
    const deadline = exam
      ? DateTime.fromJSDate(exam.examDate, { zone: timeZone }).startOf('day').toJSDate()
      : subject.targetDate
        ? DateTime.fromJSDate(subject.targetDate, { zone: timeZone }).endOf('day').toJSDate()
        : null;
    const subjectWeight =
      PRIORITY_W[subject.priority] * (exam ? 1.1 : 1) * perfFactor(performance.bySubject.get(subject.id)) * (ai?.subjectWeights.get(subject.id) ?? 1);

    subject.chapters.forEach((chapter, cIdx) => {
      const open = chapter.topics.filter((t) => t.status !== 'COMPLETED');
      const base = {
        subjectId: subject.id,
        subjectName: subject.name,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        deadline,
      };

      if (chapter.topics.length === 0) {
        if (chapter.status === 'COMPLETED') return;
        const status = chapter.status;
        items.push({
          ...base,
          key: `c${chapter.id}`,
          topicId: null,
          title: chapter.title,
          minutes: Math.round(chapter.estimatedHours * 60 * DIFF_MINUTES[chapter.difficulty] * STATUS_MINUTES[status]),
          priorityScore: round(subjectWeight * DIFF_W[chapter.difficulty] * STATUS_W[status]),
          order: sIdx * 1e6 + cIdx * 1e3,
        });
        return;
      }

      const perTopic = Math.max(20, Math.round((chapter.estimatedHours * 60) / chapter.topics.length));
      open.forEach((topic) => {
        const minutes = (topic.estimatedMinutes ?? perTopic) * DIFF_MINUTES[topic.difficulty] * STATUS_MINUTES[topic.status];
        items.push({
          ...base,
          key: `t${topic.id}`,
          topicId: topic.id,
          title: topic.title,
          minutes: Math.max(20, Math.round(minutes)),
          priorityScore: round(
            subjectWeight *
              DIFF_W[topic.difficulty] *
              STATUS_W[topic.status] *
              masteryFactor(topic.mastery) *
              perfFactor(performance.byTopic.get(topic.id)) *
              (ai?.topicWeights.get(topic.id) ?? 1)
          ),
          order: sIdx * 1e6 + cIdx * 1e3 + topic.orderIndex,
        });
      });
    });
  });
  return items;
}

const round = (n) => Math.round(n * 1000) / 1000;

// ───────────────────────────── AI analysis ─────────────────────────────

const aiPlanSchema = z.object({
  subjectWeights: z
    .array(z.object({ subjectId: z.coerce.number().int(), weight: z.coerce.number(), reason: z.string().max(400).optional().default('') }))
    .default([]),
  topicWeights: z.array(z.object({ topicId: z.coerce.number().int(), weight: z.coerce.number() })).default([]),
  insights: z.array(z.string().max(500)).max(8).default([]),
  strategy: z.string().max(1500).default(''),
});

const clampWeight = (w) => Math.min(1.5, Math.max(0.5, Number.isFinite(w) ? w : 1));

async function analyzeWithAI(userId, { subjects, exams, performance, prefs, startDate, endDate }) {
  const today = DateTime.now().setZone(prefs.timeZone);
  const topicList = [];
  const subjectSummary = subjects.map((s) => {
    const topics = s.chapters.flatMap((c) => c.topics);
    const done = topics.filter((t) => t.status === 'COMPLETED').length;
    for (const c of s.chapters) {
      for (const t of c.topics) {
        if (t.status !== 'COMPLETED' && topicList.length < 80) {
          topicList.push({
            topicId: t.id,
            subjectId: s.id,
            title: t.title,
            chapter: c.title,
            difficulty: t.difficulty,
            status: t.status,
            mastery: t.mastery,
            quizAccuracy: performance.byTopic.has(t.id) ? Math.round(performance.byTopic.get(t.id) * 100) : null,
          });
        }
      }
    }
    const exam = exams.find((e) => e.subjectId === s.id);
    return {
      subjectId: s.id,
      name: s.name,
      difficulty: s.difficulty,
      priority: s.priority,
      chapters: s.chapters.length,
      topics: topics.length,
      completionPercent: pct(done, topics.length),
      averageQuizPercent: performance.bySubject.has(s.id) ? Math.round(performance.bySubject.get(s.id) * 100) : null,
      nextExamInDays: exam ? Math.ceil(DateTime.fromJSDate(exam.examDate).diff(today, 'days').days) : null,
    };
  });

  const result = await generateJson({
    userId,
    feature: 'planner.analyze',
    schema: aiPlanSchema,
    system:
      'You are an expert academic study planner. Analyse a student\'s real syllabus data and decide relative priorities. ' +
      'Weights are multipliers between 0.5 (de-prioritise) and 1.5 (prioritise strongly). Base every judgement only on the data given; ' +
      'never invent subjects, topics, scores or exams. Consider exam urgency, difficulty, incomplete work, mastery, quiz accuracy and revision needs.',
    prompt: `Plan period: ${startDate} to ${endDate}. Daily capacity: ${prefs.dailyStudyHours} hours on ISO weekdays ${JSON.stringify(prefs.studyDays)}.

Subjects:
${JSON.stringify(subjectSummary)}

Open topics (subset):
${JSON.stringify(topicList)}

Return JSON:
{
  "subjectWeights": [{ "subjectId": number, "weight": number, "reason": "short reason" }],
  "topicWeights": [{ "topicId": number, "weight": number }],   // only topics that deserve a non-1.0 weight
  "insights": ["3-6 short, specific observations grounded in the data"],
  "strategy": "2-4 sentence overall study strategy for this period"
}`,
  });

  const subjectIds = new Set(subjects.map((s) => s.id));
  const topicIds = new Set(topicList.map((t) => t.topicId));
  const subjectWeights = result.subjectWeights.filter((w) => subjectIds.has(w.subjectId)).map((w) => ({ ...w, weight: clampWeight(w.weight) }));
  const topicWeights = result.topicWeights.filter((w) => topicIds.has(w.topicId)).map((w) => ({ ...w, weight: clampWeight(w.weight) }));

  return {
    subjectWeights: new Map(subjectWeights.map((w) => [w.subjectId, w.weight])),
    topicWeights: new Map(topicWeights.map((w) => [w.topicId, w.weight])),
    stored: {
      subjectWeights: subjectWeights.map((w) => ({ ...w, subjectName: subjects.find((s) => s.id === w.subjectId)?.name })),
      topicWeights,
      insights: result.insights,
      strategy: result.strategy,
    },
  };
}

// ───────────────────────────── busy time & conflicts ─────────────────────────────

/** Active (approved or manual) study sessions overlapping [start, end). Breaks are ignored. */
export async function findConflicts(userId, start, end, { excludeId, planId } = {}) {
  return prisma.studySession.findMany({
    where: {
      userId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      type: { not: 'BREAK' },
      status: { in: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'] },
      startTime: { lt: end },
      endTime: { gt: start },
      OR: [...ACTIVE_SCOPE, ...(planId ? [{ planId }] : [])],
    },
    select: { id: true, title: true, startTime: true, endTime: true },
  });
}

async function getBusy(userId, { from, includeApproved }) {
  const sessions = await prisma.studySession.findMany({
    where: {
      userId,
      endTime: { gt: from },
      status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
      type: { not: 'BREAK' },
      OR: includeApproved ? ACTIVE_SCOPE : [{ planId: null }],
    },
    select: { startTime: true, endTime: true, type: true, durationMinutes: true },
  });
  return sessions.map((s) => ({ start: s.startTime, end: s.endTime, type: s.type }));
}

// ───────────────────────────── generate / approve ─────────────────────────────

export async function generatePlan(userId, input) {
  const prefs = await getPreferences(userId);
  const timeZone = prefs.timeZone || 'UTC';
  const { startDate, endDate, subjectIds, useAI, replaceActivePlan, includeRevision, includePractice, includeBreaks } = input;

  const data = await gatherPlanningData(userId, subjectIds);
  if (data.subjects.length === 0) {
    throw ApiError.unprocessable('Add at least one subject with chapters before generating a study plan.');
  }

  let ai = null;
  let aiError = null;
  if (useAI) {
    try {
      ai = await analyzeWithAI(userId, { ...data, prefs, startDate, endDate });
    } catch (err) {
      // The plan is still generated with the rule-based priorities; the student is told why.
      aiError = err.message;
    }
  }

  const items = buildWorkItems({ ...data, ai, timeZone });
  if (items.length === 0) {
    throw ApiError.unprocessable('Everything in the selected subjects is already completed — add chapters or topics, or mark some for revision.');
  }

  const busy = await getBusy(userId, { from: new Date(), includeApproved: !replaceActivePlan });
  const result = buildSchedule({
    startDate,
    endDate,
    timeZone,
    preferences: prefs,
    items,
    exams: data.exams,
    busy,
    options: { includeRevision, includePractice, includeBreaks },
  });

  if (result.sessions.length === 0) {
    throw ApiError.unprocessable(result.warnings[0] ?? 'No sessions could be scheduled in this period.');
  }

  const subjectNames = Object.fromEntries(data.subjects.map((s) => [s.id, { name: s.name, color: s.color }]));
  const title =
    input.title ||
    `Study plan · ${DateTime.fromISO(startDate).toFormat('d LLL')} – ${DateTime.fromISO(endDate).toFormat('d LLL yyyy')}`;

  const plan = await prisma.$transaction(async (tx) => {
    // Regenerating replaces any previous unapproved draft.
    await tx.studyPlan.deleteMany({ where: { userId, status: 'DRAFT' } });
    const created = await tx.studyPlan.create({
      data: {
        userId,
        title,
        startDate: DateTime.fromISO(startDate, { zone: timeZone }).startOf('day').toJSDate(),
        endDate: DateTime.fromISO(endDate, { zone: timeZone }).endOf('day').toJSDate(),
        status: 'DRAFT',
        settings: { ...input, preferences: pickPrefs(prefs), timeZone },
        aiUsed: Boolean(ai),
        aiInsights: ai?.stored ?? null,
        summary: {
          ...result.summary,
          subjects: subjectNames,
          warnings: result.warnings,
          unscheduledMinutes: result.unscheduledMinutes,
          itemsPlanned: items.length,
          aiError,
        },
      },
    });
    await tx.studySession.createMany({
      data: result.sessions.map((s) => ({ ...s, userId, planId: created.id, status: 'SCHEDULED' })),
    });
    return created;
  }, { timeout: 20_000 });

  return getPlan(userId, plan.id);
}

function pickPrefs(p) {
  const { studyWindowStart, studyWindowEnd, dailyStudyHours, studyDays, sessionDuration, breakDuration, preferredStudyTime } = p;
  return { studyWindowStart, studyWindowEnd, dailyStudyHours, studyDays, sessionDuration, breakDuration, preferredStudyTime };
}

export async function getPlan(userId, planId) {
  const plan = await prisma.studyPlan.findFirst({
    where: { id: planId, userId },
    include: { sessions: { orderBy: { startTime: 'asc' }, include: sessionInclude } },
  });
  if (!plan) throw ApiError.notFound('Study plan');
  return plan;
}

export async function approvePlan(userId, planId) {
  const plan = await prisma.studyPlan.findFirst({ where: { id: planId, userId } });
  if (!plan) throw ApiError.notFound('Study plan');
  if (plan.status !== 'DRAFT') throw ApiError.conflict('Only a draft plan can be approved');

  const now = new Date();
  const replace = plan.settings?.replaceActivePlan !== false;

  await prisma.$transaction(async (tx) => {
    // Sessions whose time has already passed are dropped from the draft.
    await tx.studySession.deleteMany({ where: { planId, startTime: { lt: now } } });

    if (replace) {
      const active = await tx.studyPlan.findMany({ where: { userId, status: 'APPROVED' }, select: { id: true } });
      const ids = active.map((p) => p.id);
      if (ids.length) {
        // The student explicitly chose to replace the active plan: remove its future, not-yet-started sessions.
        await tx.studySession.deleteMany({ where: { planId: { in: ids }, status: 'SCHEDULED', startTime: { gte: now } } });
        await tx.studyPlan.updateMany({ where: { id: { in: ids } }, data: { status: 'ARCHIVED' } });
      }
    }

    // The calendar may have changed since the draft was generated.
    const draftSessions = await tx.studySession.findMany({
      where: { planId, type: { not: 'BREAK' } },
      select: { id: true, startTime: true, endTime: true },
      orderBy: { startTime: 'asc' },
    });
    if (draftSessions.length === 0) {
      throw ApiError.unprocessable('All sessions in this draft are in the past. Please regenerate the plan.');
    }
    const others = await tx.studySession.findMany({
      where: {
        userId,
        OR: [{ planId: null }, { plan: { status: 'APPROVED' } }],
        type: { not: 'BREAK' },
        status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
        startTime: { lt: draftSessions.at(-1).endTime },
        endTime: { gt: draftSessions[0].startTime },
      },
      select: { id: true, startTime: true, endTime: true },
    });
    for (const s of draftSessions) {
      const clash = others.find((o) => o.startTime < s.endTime && s.startTime < o.endTime);
      if (clash) {
        throw ApiError.conflict('Your calendar changed since this plan was generated, so some sessions now overlap. Please regenerate the plan.', {
          sessionId: s.id,
          conflictsWith: clash.id,
        });
      }
    }

    await tx.studyPlan.update({ where: { id: planId }, data: { status: 'APPROVED', approvedAt: now } });
  }, { timeout: 20_000 });

  await notify(userId, {
    type: 'TIMETABLE_UPDATE',
    title: 'New study plan activated',
    message: `"${plan.title}" is now your active timetable.`,
    link: '/planner',
  });
  return getPlan(userId, planId);
}

// ───────────────────────────── missed sessions & rescheduling ─────────────────────────────

/** Mark past, never-started sessions of active plans as MISSED. Returns the affected sessions. */
export async function markMissedSessions(userId) {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000);
  const missed = await prisma.studySession.findMany({
    where: {
      ...(userId ? { userId } : {}),
      status: 'SCHEDULED',
      type: { not: 'BREAK' },
      endTime: { lt: cutoff },
      OR: ACTIVE_SCOPE,
    },
    select: { id: true, userId: true, title: true, startTime: true },
  });
  if (missed.length) {
    await prisma.studySession.updateMany({ where: { id: { in: missed.map((m) => m.id) } }, data: { status: 'MISSED' } });
  }
  return missed;
}

async function subjectDeadlines(userId, timeZone) {
  const exams = await prisma.exam.findMany({
    where: { userId, examDate: { gte: new Date() }, subjectId: { not: null } },
    orderBy: { examDate: 'asc' },
  });
  const map = new Map();
  for (const e of exams) {
    if (!map.has(e.subjectId)) map.set(e.subjectId, { exam: e, deadline: DateTime.fromJSDate(e.examDate, { zone: timeZone }).startOf('day').toJSDate() });
  }
  return map;
}

/** Suggest new slots for missed/incomplete sessions. Nothing is changed until confirmed. */
export async function proposeReschedule(userId, { sessionIds } = {}) {
  await markMissedSessions(userId);
  const prefs = await getPreferences(userId);
  const timeZone = prefs.timeZone || 'UTC';

  const targets = await prisma.studySession.findMany({
    where: {
      userId,
      status: { in: ['MISSED', 'INCOMPLETE'] },
      type: { not: 'BREAK' },
      rescheduledTo: { none: {} },
      ...(sessionIds?.length ? { id: { in: sessionIds } } : { startTime: { gte: new Date(Date.now() - 30 * 86_400_000) } }),
    },
    include: sessionInclude,
    orderBy: { startTime: 'asc' },
  });
  if (sessionIds?.length && targets.length !== new Set(sessionIds).size) {
    throw ApiError.unprocessable('Only missed or incomplete sessions that have not been rescheduled yet can be rescheduled.');
  }
  if (targets.length === 0) return { proposals: [], message: 'You have no missed or incomplete sessions to reschedule.' };

  const deadlines = await subjectDeadlines(userId, timeZone);
  const busy = await getBusy(userId, { from: new Date(), includeApproved: true });
  const slots = findRescheduleSlots({
    sessions: targets.map((t) => ({
      id: t.id,
      durationMinutes: t.durationMinutes,
      subjectId: t.subjectId,
      priorityScore: t.priorityScore,
      deadline: t.subjectId ? deadlines.get(t.subjectId)?.deadline ?? null : null,
    })),
    busy,
    preferences: prefs,
    timeZone,
  });

  const byId = new Map(targets.map((t) => [t.id, t]));
  return {
    proposals: slots.map((p) => {
      const s = byId.get(p.sessionId);
      const exam = s.subjectId ? deadlines.get(s.subjectId)?.exam : null;
      return {
        ...p,
        session: {
          id: s.id,
          title: s.title,
          type: s.type,
          status: s.status,
          subject: s.subject,
          topic: s.topic,
          originalStart: s.startTime,
          originalEnd: s.endTime,
          durationMinutes: s.durationMinutes,
        },
        exam: exam ? { id: exam.id, title: exam.title, examDate: exam.examDate } : null,
      };
    }),
  };
}

/** Apply student-confirmed reschedule proposals (re-validated server-side). */
export async function confirmReschedule(userId, proposals) {
  const now = new Date();
  const created = [];

  await prisma.$transaction(async (tx) => {
    const accepted = [];
    for (const p of proposals) {
      const original = await tx.studySession.findFirst({
        where: { id: p.sessionId, userId },
        include: { rescheduledTo: { select: { id: true } }, plan: { select: { status: true } } },
      });
      if (!original) throw ApiError.notFound('Study session');
      if (!['MISSED', 'INCOMPLETE'].includes(original.status) || original.rescheduledTo.length) {
        throw ApiError.conflict(`"${original.title}" has already been rescheduled or is not missed.`);
      }
      const start = new Date(p.startTime);
      const end = new Date(p.endTime);
      if (start <= now) throw ApiError.unprocessable('New session times must be in the future');
      if (end <= start) throw ApiError.unprocessable('End time must be after start time');

      const clash = await tx.studySession.findFirst({
        where: {
          userId,
          type: { not: 'BREAK' },
          status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
          startTime: { lt: end },
          endTime: { gt: start },
          OR: ACTIVE_SCOPE,
        },
      });
      if (clash || accepted.some((a) => a.start < end && start < a.end)) {
        throw ApiError.conflict(`The new time for "${original.title}" overlaps another session. Refresh the suggestions and try again.`);
      }
      accepted.push({ start, end });

      const session = await tx.studySession.create({
        data: {
          userId,
          planId: original.plan?.status === 'APPROVED' ? original.planId : null,
          subjectId: original.subjectId,
          chapterId: original.chapterId,
          topicId: original.topicId,
          type: original.type,
          title: original.title,
          startTime: start,
          endTime: end,
          durationMinutes: Math.round((end - start) / 60000),
          priorityScore: original.priorityScore,
          rescheduledFromId: original.id,
          notes: original.notes,
        },
      });
      created.push(session);
    }
  });

  if (created.length) {
    await notify(userId, {
      type: 'TIMETABLE_UPDATE',
      title: 'Sessions rescheduled',
      message: `${created.length} session${created.length > 1 ? 's were' : ' was'} moved to new time slots you confirmed.`,
      link: '/calendar',
    });
  }
  return prisma.studySession.findMany({ where: { id: { in: created.map((c) => c.id) } }, include: sessionInclude });
}

export { formatMinutes };
