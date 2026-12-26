/**
 * Analytics computed from the student's real data (study logs, sessions, quizzes,
 * revision reviews, topics). Nothing here is estimated by AI.
 */
import { DateTime } from 'luxon';
import { prisma } from '../config/prisma.js';
import { getPreferences } from './user.service.js';
import { computeSubjectProgress, getSubjectsWithProgress, pct } from './progress.service.js';

const ACTIVE_SCOPE = [{ planId: null }, { plan: { status: { in: ['APPROVED', 'ARCHIVED'] } } }];

async function zoneFor(userId) {
  const prefs = await getPreferences(userId);
  return { zone: prefs.timeZone || 'UTC', prefs };
}

/** Daily minutes map (ISO date → minutes) from study logs since `from`. */
async function dailyMinutes(userId, from, zone) {
  const logs = await prisma.studyLog.findMany({ where: { userId, loggedAt: { gte: from } }, select: { minutes: true, loggedAt: true } });
  const map = new Map();
  for (const l of logs) {
    const d = DateTime.fromJSDate(l.loggedAt, { zone }).toISODate();
    map.set(d, (map.get(d) ?? 0) + l.minutes);
  }
  return map;
}

/** Current and longest streak of consecutive days with study activity. */
export async function getStreak(userId, zone) {
  const logs = await prisma.studyLog.findMany({ where: { userId }, select: { loggedAt: true }, orderBy: { loggedAt: 'desc' }, take: 5000 });
  const days = [...new Set(logs.map((l) => DateTime.fromJSDate(l.loggedAt, { zone }).toISODate()))].sort().reverse();
  if (!days.length) return { current: 0, longest: 0, studiedToday: false };

  const today = DateTime.now().setZone(zone).toISODate();
  const yesterday = DateTime.now().setZone(zone).minus({ days: 1 }).toISODate();
  let current = 0;
  if (days[0] === today || days[0] === yesterday) {
    let expected = DateTime.fromISO(days[0]);
    for (const d of days) {
      if (d !== expected.toISODate()) break;
      current += 1;
      expected = expected.minus({ days: 1 });
    }
  }
  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    run = DateTime.fromISO(days[i - 1]).diff(DateTime.fromISO(days[i]), 'days').days === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return { current, longest: Math.max(longest, current), studiedToday: days[0] === today };
}

export async function getOverview(userId) {
  const { zone, prefs } = await zoneFor(userId);
  const now = DateTime.now().setZone(zone);
  const weekStart = now.startOf('week');
  const todayStart = now.startOf('day');

  const [allTime, week, today, completed, missed, pendingToday, overdue, subjects, quizAgg, dueCards, streak] = await Promise.all([
    prisma.studyLog.aggregate({ where: { userId }, _sum: { minutes: true } }),
    prisma.studyLog.aggregate({ where: { userId, loggedAt: { gte: weekStart.toJSDate() } }, _sum: { minutes: true } }),
    prisma.studyLog.aggregate({ where: { userId, loggedAt: { gte: todayStart.toJSDate() } }, _sum: { minutes: true } }),
    prisma.studySession.count({ where: { userId, status: 'COMPLETED', type: { not: 'BREAK' } } }),
    prisma.studySession.count({ where: { userId, status: { in: ['MISSED', 'INCOMPLETE'] }, type: { not: 'BREAK' }, rescheduledTo: { none: {} } } }),
    prisma.studySession.count({
      where: { userId, status: { in: ['SCHEDULED', 'IN_PROGRESS'] }, type: { not: 'BREAK' }, startTime: { gte: todayStart.toJSDate(), lte: now.endOf('day').toJSDate() }, OR: ACTIVE_SCOPE },
    }),
    prisma.studySession.count({ where: { userId, status: { in: ['MISSED', 'INCOMPLETE'] }, type: { not: 'BREAK' }, rescheduledTo: { none: {} }, startTime: { gte: now.minus({ days: 14 }).toJSDate() } } }),
    getSubjectsWithProgress(userId),
    prisma.quizAttempt.aggregate({ where: { userId, status: 'SUBMITTED' }, _avg: { percentage: true }, _count: true }),
    prisma.revisionCard.count({ where: { userId, dueDate: { lte: now.endOf('day').toJSDate() } } }),
    getStreak(userId, zone),
  ]);

  const totalTopics = subjects.reduce((n, s) => n + s.totalTopics, 0);
  const completedTopics = subjects.reduce((n, s) => n + s.completedTopics, 0);

  return {
    totalStudyMinutes: allTime._sum.minutes ?? 0,
    weekStudyMinutes: week._sum.minutes ?? 0,
    todayStudyMinutes: today._sum.minutes ?? 0,
    dailyGoalMinutes: prefs.dailyGoalMinutes,
    weeklyGoalMinutes: Math.round(prefs.weeklyGoalHours * 60),
    completedSessions: completed,
    missedSessions: missed,
    pendingTasks: pendingToday + overdue,
    pendingToday,
    overdueSessions: overdue,
    streak,
    overallCompletion: pct(completedTopics, totalTopics),
    totalTopics,
    completedTopics,
    subjectCount: subjects.length,
    averageQuizScore: quizAgg._count ? Math.round(quizAgg._avg.percentage) : null,
    quizAttempts: quizAgg._count,
    dueRevisionCards: dueCards,
  };
}

/**
 * Planned vs actual study minutes grouped by day / week / month.
 * range: 7d | 30d | 12w | 12m
 */
export async function getStudyHours(userId, range = '7d') {
  const { zone } = await zoneFor(userId);
  const now = DateTime.now().setZone(zone);
  const unit = range === '12w' ? 'week' : range === '12m' ? 'month' : 'day';
  const count = { '7d': 7, '30d': 30, '12w': 12, '12m': 12 }[range] ?? 7;
  const start = now.startOf(unit).minus({ [`${unit}s`]: count - 1 });

  const [logs, sessions] = await Promise.all([
    prisma.studyLog.findMany({ where: { userId, loggedAt: { gte: start.toJSDate() } }, select: { minutes: true, loggedAt: true } }),
    prisma.studySession.findMany({
      where: { userId, type: { not: 'BREAK' }, startTime: { gte: start.toJSDate(), lte: now.endOf(unit).toJSDate() }, OR: ACTIVE_SCOPE, rescheduledTo: { none: {} } },
      select: { durationMinutes: true, startTime: true, status: true },
    }),
  ]);

  const buckets = [];
  for (let i = 0; i < count; i += 1) {
    const s = start.plus({ [`${unit}s`]: i });
    buckets.push({
      key: s.toISODate(),
      label: unit === 'day' ? (count <= 7 ? s.toFormat('ccc') : s.toFormat('d LLL')) : unit === 'week' ? `Wk ${s.toFormat('d LLL')}` : s.toFormat('LLL yy'),
      date: s.toISODate(),
      actualMinutes: 0,
      plannedMinutes: 0,
      completedSessions: 0,
      missedSessions: 0,
    });
  }
  const index = (d) => {
    const key = DateTime.fromJSDate(d, { zone }).startOf(unit).toISODate();
    return buckets.find((b) => b.key === key);
  };
  for (const l of logs) {
    const b = index(l.loggedAt);
    if (b) b.actualMinutes += l.minutes;
  }
  for (const s of sessions) {
    const b = index(s.startTime);
    if (!b) continue;
    b.plannedMinutes += s.durationMinutes;
    if (s.status === 'COMPLETED') b.completedSessions += 1;
    if (s.status === 'MISSED' || s.status === 'INCOMPLETE') b.missedSessions += 1;
  }
  const totalActual = buckets.reduce((m, b) => m + b.actualMinutes, 0);
  return {
    range,
    unit,
    series: buckets,
    totalActualMinutes: totalActual,
    totalPlannedMinutes: buckets.reduce((m, b) => m + b.plannedMinutes, 0),
    averagePerBucket: Math.round(totalActual / buckets.length),
  };
}

/** Day-by-day minutes for the last `weeks` weeks (consistency heatmap). */
export async function getConsistency(userId, weeks = 12) {
  const { zone, prefs } = await zoneFor(userId);
  const now = DateTime.now().setZone(zone);
  const start = now.startOf('week').minus({ weeks: weeks - 1 });
  const map = await dailyMinutes(userId, start.toJSDate(), zone);
  const days = [];
  for (let d = start; d <= now.endOf('day'); d = d.plus({ days: 1 })) {
    const minutes = map.get(d.toISODate()) ?? 0;
    days.push({ date: d.toISODate(), weekday: d.weekday, minutes, goalMet: minutes >= prefs.dailyGoalMinutes });
  }
  const active = days.filter((d) => d.minutes > 0).length;
  return { days, activeDays: active, totalDays: days.length, consistency: pct(active, days.length), dailyGoalMinutes: prefs.dailyGoalMinutes };
}

export async function getSubjectAnalytics(userId) {
  const subjects = await getSubjectsWithProgress(userId);
  const [minutes, attempts, sessions] = await Promise.all([
    prisma.studyLog.groupBy({ by: ['subjectId'], where: { userId }, _sum: { minutes: true } }),
    prisma.quizAttempt.findMany({ where: { userId, status: 'SUBMITTED' }, select: { percentage: true, quizSet: { select: { subjectId: true } } } }),
    prisma.studySession.groupBy({ by: ['subjectId', 'status'], where: { userId, type: { not: 'BREAK' } }, _count: true }),
  ]);
  const minutesBy = new Map(minutes.map((m) => [m.subjectId, m._sum.minutes ?? 0]));
  const quizBy = new Map();
  for (const a of attempts) {
    const id = a.quizSet.subjectId;
    if (!id) continue;
    const q = quizBy.get(id) ?? { sum: 0, n: 0 };
    q.sum += a.percentage;
    q.n += 1;
    quizBy.set(id, q);
  }
  const totalMinutes = [...minutesBy.values()].reduce((a, b) => a + b, 0);

  return subjects.map((s) => {
    const q = quizBy.get(s.id);
    const sess = sessions.filter((x) => x.subjectId === s.id);
    const count = (status) => sess.filter((x) => x.status === status).reduce((n, x) => n + x._count, 0);
    return {
      id: s.id,
      name: s.name,
      color: s.color,
      difficulty: s.difficulty,
      priority: s.priority,
      progress: s.progress,
      totalTopics: s.totalTopics,
      completedTopics: s.completedTopics,
      revisionTopics: s.revisionTopics,
      averageMastery: s.averageMastery,
      studiedMinutes: minutesBy.get(s.id) ?? 0,
      timeShare: pct(minutesBy.get(s.id) ?? 0, totalMinutes),
      averageQuizScore: q ? Math.round(q.sum / q.n) : null,
      quizAttempts: q?.n ?? 0,
      completedSessions: count('COMPLETED'),
      missedSessions: count('MISSED') + count('INCOMPLETE'),
      nextExam: s.nextExam,
    };
  });
}

export async function getPerformance(userId) {
  const { zone } = await zoneFor(userId);
  const since = DateTime.now().setZone(zone).minus({ days: 30 }).toJSDate();
  const [attempts, answers, reviews, dueCards, goals] = await Promise.all([
    prisma.quizAttempt.findMany({
      where: { userId, status: 'SUBMITTED' },
      orderBy: { submittedAt: 'asc' },
      take: 50,
      select: { id: true, percentage: true, submittedAt: true, quizSet: { select: { id: true, title: true, subject: { select: { name: true, color: true } } } } },
    }),
    prisma.quizAnswer.findMany({
      where: { attempt: { userId, status: 'SUBMITTED' } },
      select: { isCorrect: true, score: true, question: { select: { topicLabel: true, topicId: true, quizSet: { select: { subject: { select: { name: true } } } } } } },
      take: 3000,
      orderBy: { id: 'desc' },
    }),
    prisma.revisionReview.count({ where: { userId, reviewedAt: { gte: since } } }),
    prisma.revisionCard.count({ where: { userId, dueDate: { lte: new Date() } } }),
    prisma.studyGoal.groupBy({ by: ['status'], where: { userId }, _count: true }),
  ]);

  const topicMap = new Map();
  for (const a of answers) {
    const label = a.question.topicLabel ?? 'General';
    const t = topicMap.get(label) ?? { topic: label, topicId: a.question.topicId, subject: a.question.quizSet.subject?.name ?? null, total: 0, score: 0 };
    t.total += 1;
    t.score += a.score;
    topicMap.set(label, t);
  }
  const goalCount = (s) => goals.find((g) => g.status === s)?._count ?? 0;
  const goalsTotal = goals.reduce((n, g) => n + g._count, 0);

  return {
    quizHistory: attempts.map((a) => ({
      attemptId: a.id,
      quizId: a.quizSet.id,
      title: a.quizSet.title,
      subject: a.quizSet.subject?.name ?? null,
      color: a.quizSet.subject?.color ?? null,
      percentage: a.percentage,
      date: a.submittedAt,
    })),
    topicPerformance: [...topicMap.values()]
      .map((t) => ({ ...t, percentage: Math.round((t.score / t.total) * 100) }))
      .sort((a, b) => a.percentage - b.percentage),
    revision: { reviewsLast30Days: reviews, overdueCards: dueCards },
    goals: {
      total: goalsTotal,
      completed: goalCount('COMPLETED'),
      active: goalCount('ACTIVE'),
      expired: goalCount('EXPIRED'),
      achievementRate: goalsTotal ? pct(goalCount('COMPLETED'), goalCount('COMPLETED') + goalCount('EXPIRED')) : null,
    },
  };
}

/**
 * Weakness score (0–100, higher = weaker) per topic, combining quiz accuracy, mastery,
 * revision status, flashcard lapses and time since last study. Only topics with some
 * evidence are scored; each result lists the reasons behind it.
 */
export async function getWeakTopics(userId, limit = 10) {
  const [topics, answers, cards] = await Promise.all([
    prisma.topic.findMany({
      where: { userId },
      select: { id: true, title: true, status: true, mastery: true, lastStudiedAt: true, difficulty: true, subject: { select: { id: true, name: true, color: true } }, chapter: { select: { title: true } } },
    }),
    prisma.quizAnswer.findMany({ where: { attempt: { userId, status: 'SUBMITTED' }, question: { topicId: { not: null } } }, select: { score: true, isCorrect: true, question: { select: { topicId: true } } } }),
    prisma.revisionCard.groupBy({ by: ['topicId'], where: { userId, topicId: { not: null } }, _sum: { lapses: true }, _count: true }),
  ]);

  const quiz = new Map();
  for (const a of answers) {
    const q = quiz.get(a.question.topicId) ?? { total: 0, score: 0, wrong: 0 };
    q.total += 1;
    q.score += a.score;
    q.wrong += a.isCorrect ? 0 : 1;
    quiz.set(a.question.topicId, q);
  }
  const lapses = new Map(cards.map((c) => [c.topicId, { lapses: c._sum.lapses ?? 0, cards: c._count }]));
  const now = Date.now();

  const scored = [];
  for (const t of topics) {
    const q = quiz.get(t.id);
    const l = lapses.get(t.id);
    const studied = t.status !== 'NOT_STARTED' || q;
    if (!studied) continue;

    const reasons = [];
    let score = 0;
    let weight = 0;
    if (q) {
      const acc = q.score / q.total;
      score += (1 - acc) * 40;
      weight += 40;
      if (acc < 0.6) reasons.push(`${Math.round(acc * 100)}% quiz accuracy over ${q.total} question${q.total > 1 ? 's' : ''}`);
      if (q.wrong >= 3) reasons.push(`${q.wrong} incorrect answers (repeated mistakes)`);
    }
    score += (1 - t.mastery / 100) * 25;
    weight += 25;
    if (t.mastery < 50) reasons.push(`mastery ${t.mastery}%`);
    if (t.status === 'NEEDS_REVISION') {
      score += 15;
      reasons.push('marked as needing revision');
    }
    weight += 15;
    if (l) {
      const lapseRate = Math.min(1, l.lapses / Math.max(1, l.cards * 2));
      score += lapseRate * 10;
      if (l.lapses >= 2) reasons.push(`${l.lapses} forgotten flashcards`);
    }
    weight += 10;
    const daysSince = t.lastStudiedAt ? (now - t.lastStudiedAt.getTime()) / 86_400_000 : 30;
    score += Math.min(1, daysSince / 21) * 10;
    weight += 10;
    if (daysSince > 14) reasons.push(t.lastStudiedAt ? `not studied for ${Math.round(daysSince)} days` : 'no recorded study time');

    const weakness = Math.round((score / weight) * 100);
    if (reasons.length) scored.push({ topicId: t.id, title: t.title, chapter: t.chapter.title, subject: t.subject, status: t.status, mastery: t.mastery, quizAccuracy: q ? Math.round((q.score / q.total) * 100) : null, weakness, reasons });
  }
  scored.sort((a, b) => b.weakness - a.weakness);

  // Subject-level roll-up
  const bySubject = new Map();
  for (const t of scored) {
    const s = bySubject.get(t.subject.id) ?? { ...t.subject, weakTopics: 0, totalWeakness: 0 };
    s.weakTopics += 1;
    s.totalWeakness += t.weakness;
    bySubject.set(t.subject.id, s);
  }
  return {
    topics: scored.slice(0, limit),
    subjects: [...bySubject.values()].map((s) => ({ ...s, averageWeakness: Math.round(s.totalWeakness / s.weakTopics) })).sort((a, b) => b.averageWeakness - a.averageWeakness),
  };
}

/**
 * Exam readiness ESTIMATE per subject/upcoming exam:
 *   35% syllabus completion + 25% average topic mastery + 25% quiz/mock performance + 15% revision coverage.
 * Components without data are excluded and the remaining weights are re-normalised.
 */
export async function getReadiness(userId) {
  const [exams, subjects, attempts, reviewedTopics] = await Promise.all([
    prisma.exam.findMany({ where: { userId, examDate: { gte: new Date() } }, orderBy: { examDate: 'asc' }, include: { subject: { select: { id: true, name: true, color: true } } } }),
    prisma.subject.findMany({ where: { userId }, include: { chapters: { select: { status: true, topics: { select: { id: true, status: true, mastery: true, lastStudiedAt: true } } } } } }),
    prisma.quizAttempt.findMany({ where: { userId, status: 'SUBMITTED' }, orderBy: { submittedAt: 'desc' }, take: 100, select: { percentage: true, quizSet: { select: { subjectId: true } } } }),
    prisma.revisionCard.groupBy({ by: ['subjectId'], where: { userId, lastReviewedAt: { not: null } }, _count: true }),
  ]);
  const totalCards = await prisma.revisionCard.groupBy({ by: ['subjectId'], where: { userId }, _count: true });

  const forSubject = (subject) => {
    const progress = computeSubjectProgress(subject.chapters);
    const topics = subject.chapters.flatMap((c) => c.topics);
    const recent = attempts.filter((a) => a.quizSet.subjectId === subject.id).slice(0, 5);
    const reviewed = reviewedTopics.find((r) => r.subjectId === subject.id)?._count ?? 0;
    const cards = totalCards.find((r) => r.subjectId === subject.id)?._count ?? 0;
    const revisedTopics = topics.filter((t) => t.lastStudiedAt && Date.now() - t.lastStudiedAt.getTime() < 14 * 86_400_000).length;

    const components = [
      { key: 'syllabus', label: 'Syllabus completion', weight: 35, value: progress.progress, available: progress.totalTopics > 0 },
      { key: 'mastery', label: 'Topic mastery', weight: 25, value: progress.averageMastery, available: topics.length > 0 },
      { key: 'quiz', label: 'Quiz & mock test performance', weight: 25, value: recent.length ? Math.round(recent.reduce((s, a) => s + a.percentage, 0) / recent.length) : 0, available: recent.length > 0 },
      {
        key: 'revision',
        label: 'Revision coverage',
        weight: 15,
        value: cards ? pct(reviewed, cards) : pct(revisedTopics, topics.length),
        available: cards > 0 || topics.length > 0,
      },
    ];
    const avail = components.filter((c) => c.available);
    const totalWeight = avail.reduce((w, c) => w + c.weight, 0);
    const score = totalWeight ? Math.round(avail.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight) : 0;
    return {
      score,
      level: score >= 80 ? 'Well prepared' : score >= 60 ? 'On track' : score >= 40 ? 'Needs work' : 'At risk',
      components,
      basedOn: { quizAttempts: recent.length, topics: topics.length },
    };
  };

  const subjectReadiness = subjects.map((s) => ({ subject: { id: s.id, name: s.name, color: s.color }, ...forSubject(s) }));
  return {
    disclaimer: 'This readiness score is an estimate based on your recorded progress. It is not a prediction or guarantee of your exam result.',
    exams: exams.map((e) => ({
      exam: { id: e.id, title: e.title, examDate: e.examDate },
      subject: e.subject,
      daysRemaining: Math.ceil((e.examDate.getTime() - Date.now()) / 86_400_000),
      ...(e.subjectId ? subjectReadiness.find((r) => r.subject.id === e.subjectId) : { score: null, components: [] }),
    })),
    subjects: subjectReadiness,
  };
}
