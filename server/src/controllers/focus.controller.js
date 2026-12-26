import { DateTime } from 'luxon';
import { prisma } from '../config/prisma.js';
import { ok, created, getPagination, paginationMeta } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs } from '../utils/ownership.js';
import { getPreferences } from '../services/user.service.js';
import { syncChapterStatus } from '../services/progress.service.js';

const include = {
  subject: { select: { id: true, name: true, color: true } },
  studySession: { select: { id: true, title: true, status: true, topicId: true } },
};

const elapsedMinutes = (f, now = new Date()) => Math.max(0, Math.floor((now - f.startedAt) / 60000));

async function finish(focus, { completed, actualMinutes }, userId) {
  const now = new Date();
  const minutes = Math.min(actualMinutes ?? elapsedMinutes(focus, now), Math.max(elapsedMinutes(focus, now) + 1, 1), focus.plannedMinutes + 60);
  return prisma.$transaction(async (tx) => {
    const updated = await tx.focusSession.update({
      where: { id: focus.id },
      data: { status: completed ? 'COMPLETED' : 'CANCELLED', actualMinutes: minutes, endedAt: now },
      include,
    });
    // Focus time counts as study time (breaks do not).
    if (focus.type === 'FOCUS' && minutes > 0) {
      await tx.studyLog.create({
        data: { userId, source: 'FOCUS', minutes, loggedAt: now, sessionId: focus.studySessionId, subjectId: focus.subjectId, topicId: updated.studySession?.topicId ?? null },
      });
    }
    return updated;
  });
}

export async function start(req, res) {
  const data = req.valid.body;
  await assertOwnedRefs(req.user.id, data);
  let subjectId = data.subjectId ?? null;
  if (data.studySessionId) {
    const s = await prisma.studySession.findFirst({ where: { id: data.studySessionId, userId: req.user.id } });
    if (s.status === 'COMPLETED') throw ApiError.conflict('That study session is already completed');
    subjectId = subjectId ?? s.subjectId;
    if (s.status === 'SCHEDULED' || s.status === 'MISSED') {
      await prisma.studySession.update({ where: { id: s.id }, data: { status: 'IN_PROGRESS', startedAt: s.startedAt ?? new Date() } });
    }
  }
  // Only one timer runs at a time: close any previous one.
  const running = await prisma.focusSession.findMany({ where: { userId: req.user.id, status: 'RUNNING' } });
  for (const r of running) await finish(r, { completed: false }, req.user.id);

  const focus = await prisma.focusSession.create({
    data: { userId: req.user.id, type: data.type, plannedMinutes: data.plannedMinutes, studySessionId: data.studySessionId ?? null, subjectId, label: data.label },
    include,
  });
  return created(res, focus);
}

export async function complete(req, res) {
  const { focusSessionId, completed, actualMinutes, completeStudySession } = req.valid.body;
  const focus = await prisma.focusSession.findFirst({ where: { id: focusSessionId, userId: req.user.id } });
  if (!focus) throw ApiError.notFound('Focus session');
  if (focus.status !== 'RUNNING') throw ApiError.conflict('This focus session has already ended');
  const updated = await finish(focus, { completed, actualMinutes }, req.user.id);

  if (completeStudySession && focus.studySessionId) {
    const session = await prisma.studySession.findUnique({ where: { id: focus.studySessionId } });
    if (session && session.status !== 'COMPLETED') {
      const agg = await prisma.studyLog.aggregate({ where: { sessionId: session.id }, _sum: { minutes: true } });
      await prisma.studySession.update({
        where: { id: session.id },
        data: { status: 'COMPLETED', completedAt: new Date(), actualMinutes: agg._sum.minutes ?? updated.actualMinutes },
      });
      if (session.topicId) {
        await prisma.topic.updateMany({ where: { id: session.topicId, status: 'NOT_STARTED' }, data: { status: 'IN_PROGRESS', lastStudiedAt: new Date() } });
        if (session.chapterId) await syncChapterStatus(session.chapterId);
      }
    }
  }
  return ok(res, updated, { message: completed ? 'Focus session complete' : 'Focus session stopped' });
}

export async function current(req, res) {
  const focus = await prisma.focusSession.findFirst({ where: { userId: req.user.id, status: 'RUNNING' }, orderBy: { startedAt: 'desc' }, include });
  return ok(res, focus);
}

export async function history(req, res) {
  const pg = getPagination(req.valid.query, { defaultSize: 20 });
  const where = { userId: req.user.id, status: { not: 'RUNNING' } };
  const [items, total] = await Promise.all([
    prisma.focusSession.findMany({ where, orderBy: { startedAt: 'desc' }, skip: pg.skip, take: pg.take, include }),
    prisma.focusSession.count({ where }),
  ]);
  return ok(res, items, { meta: paginationMeta(pg, total) });
}

export async function stats(req, res) {
  const prefs = await getPreferences(req.user.id);
  const zone = prefs.timeZone || 'UTC';
  const now = DateTime.now().setZone(zone);
  const since = now.minus({ days: 6 }).startOf('day');
  const all = await prisma.focusSession.findMany({
    where: { userId: req.user.id, status: { not: 'RUNNING' }, type: 'FOCUS' },
    select: { status: true, actualMinutes: true, startedAt: true },
  });

  const today = now.toISODate();
  const daily = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = now.minus({ days: i });
    daily.push({ date: d.toISODate(), label: d.toFormat('ccc'), minutes: 0, sessions: 0 });
  }
  const hours = new Array(24).fill(0);
  let todayMinutes = 0;
  let todaySessions = 0;
  for (const f of all) {
    const local = DateTime.fromJSDate(f.startedAt, { zone });
    const minutes = f.actualMinutes ?? 0;
    if (f.status === 'COMPLETED') hours[local.hour] += minutes;
    if (local >= since) {
      const b = daily.find((x) => x.date === local.toISODate());
      if (b) {
        b.minutes += minutes;
        if (f.status === 'COMPLETED') b.sessions += 1;
      }
    }
    if (local.toISODate() === today) {
      todayMinutes += minutes;
      if (f.status === 'COMPLETED') todaySessions += 1;
    }
  }
  const completed = all.filter((f) => f.status === 'COMPLETED');
  const bestHour = hours.some((h) => h > 0) ? hours.indexOf(Math.max(...hours)) : null;

  return ok(res, {
    today: { minutes: todayMinutes, sessions: todaySessions, goal: prefs.dailyFocusGoal },
    week: { minutes: daily.reduce((m, d) => m + d.minutes, 0), sessions: daily.reduce((n, d) => n + d.sessions, 0) },
    totalMinutes: all.reduce((m, f) => m + (f.actualMinutes ?? 0), 0),
    totalSessions: completed.length,
    completionRate: all.length ? Math.round((completed.length / all.length) * 100) : null,
    averageMinutes: completed.length ? Math.round(completed.reduce((m, f) => m + (f.actualMinutes ?? 0), 0) / completed.length) : null,
    bestHour,
    daily,
    settings: { focusDuration: prefs.focusDuration, shortBreakDuration: prefs.shortBreakDuration, longBreakDuration: prefs.longBreakDuration, dailyFocusGoal: prefs.dailyFocusGoal },
  });
}
