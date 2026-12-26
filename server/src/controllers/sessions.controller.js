import { DateTime } from 'luxon';
import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs } from '../utils/ownership.js';
import { findConflicts, markMissedSessions, sessionInclude } from '../services/planner.service.js';
import { syncChapterStatus } from '../services/progress.service.js';
import { getPreferences } from '../services/user.service.js';

async function loadSession(userId, id) {
  const session = await prisma.studySession.findFirst({ where: { id, userId }, include: { plan: { select: { status: true } } } });
  if (!session) throw ApiError.notFound('Study session');
  return session;
}

/** Draft sessions are previews: they cannot be started or completed until the plan is approved. */
function assertActive(session) {
  if (session.plan && session.plan.status !== 'APPROVED') {
    throw ApiError.unprocessable('Approve this study plan before tracking its sessions.');
  }
}

async function assertFree(userId, start, end, { excludeId, planId } = {}) {
  const conflicts = await findConflicts(userId, start, end, { excludeId, planId });
  if (conflicts.length) {
    throw ApiError.conflict(`This time overlaps "${conflicts[0].title}". Choose a different time.`, {
      conflicts: conflicts.map((c) => ({ id: c.id, title: c.title, startTime: c.startTime, endTime: c.endTime })),
    });
  }
}

/** Remove break placeholders that a moved session now covers. */
async function dropCoveredBreaks(userId, start, end, planId) {
  await prisma.studySession.deleteMany({
    where: { userId, type: 'BREAK', planId: planId ?? null, startTime: { lt: end }, endTime: { gt: start } },
  });
}

export async function list(req, res) {
  const { from, to, planId, status, type, limit } = req.valid.query;
  await markMissedSessions(req.user.id);
  if (planId) {
    const plan = await prisma.studyPlan.findFirst({ where: { id: planId, userId: req.user.id }, select: { id: true } });
    if (!plan) throw ApiError.notFound('Study plan');
  }
  const sessions = await prisma.studySession.findMany({
    where: {
      userId: req.user.id,
      ...(planId ? { planId } : { OR: [{ planId: null }, { plan: { status: { in: ['APPROVED', 'ARCHIVED'] } } }] }),
      ...(from || to ? { startTime: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
    },
    orderBy: { startTime: 'asc' },
    take: limit ?? 500,
    include: sessionInclude,
  });
  return ok(res, sessions);
}

export async function today(req, res) {
  await markMissedSessions(req.user.id);
  const prefs = await getPreferences(req.user.id);
  const now = DateTime.now().setZone(prefs.timeZone || 'UTC');
  const sessions = await prisma.studySession.findMany({
    where: {
      userId: req.user.id,
      OR: [{ planId: null }, { plan: { status: 'APPROVED' } }],
      startTime: { gte: now.startOf('day').toJSDate(), lte: now.endOf('day').toJSDate() },
    },
    orderBy: { startTime: 'asc' },
    include: sessionInclude,
  });
  return ok(res, sessions);
}

export async function getOne(req, res) {
  const session = await prisma.studySession.findFirst({
    where: { id: req.valid.params.id, userId: req.user.id },
    include: {
      ...sessionInclude,
      plan: { select: { id: true, title: true, status: true } },
      rescheduledFrom: { select: { id: true, startTime: true, status: true } },
      rescheduledTo: { select: { id: true, startTime: true, status: true } },
      focusSessions: { select: { id: true, actualMinutes: true, status: true, startedAt: true } },
    },
  });
  if (!session) throw ApiError.notFound('Study session');
  return ok(res, session);
}

export async function create(req, res) {
  const data = req.valid.body;
  await assertOwnedRefs(req.user.id, data);
  if (data.type !== 'BREAK') await assertFree(req.user.id, data.startTime, data.endTime);
  const session = await prisma.studySession.create({
    data: {
      ...data,
      userId: req.user.id,
      durationMinutes: Math.round((data.endTime - data.startTime) / 60000),
    },
    include: sessionInclude,
  });
  await dropCoveredBreaks(req.user.id, data.startTime, data.endTime, null);
  return created(res, session, 'Study session added');
}

export async function update(req, res) {
  const existing = await loadSession(req.user.id, req.valid.params.id);
  const data = { ...req.valid.body };
  await assertOwnedRefs(req.user.id, data);

  const startTime = data.startTime ?? existing.startTime;
  const endTime = data.endTime ?? existing.endTime;
  if (endTime <= startTime) throw ApiError.badRequest('End time must be after start time');
  const timeChanged = Boolean(data.startTime || data.endTime);

  if (timeChanged && (data.type ?? existing.type) !== 'BREAK') {
    await assertFree(req.user.id, startTime, endTime, { excludeId: existing.id, planId: existing.planId });
  }
  if (timeChanged) {
    data.durationMinutes = Math.round((endTime - startTime) / 60000);
    // Moving a missed session into the future makes it schedulable again.
    if (['MISSED', 'INCOMPLETE'].includes(existing.status) && startTime > new Date()) data.status = 'SCHEDULED';
  }

  const session = await prisma.studySession.update({ where: { id: existing.id }, data, include: sessionInclude });
  if (timeChanged && session.type !== 'BREAK') {
    await prisma.studySession.deleteMany({
      where: { userId: req.user.id, type: 'BREAK', planId: existing.planId, id: { not: existing.id }, startTime: { lt: endTime }, endTime: { gt: startTime } },
    });
  }
  return ok(res, session, { message: 'Session updated' });
}

export async function remove(req, res) {
  await loadSession(req.user.id, req.valid.params.id);
  await prisma.studySession.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}

export async function start(req, res) {
  const session = await loadSession(req.user.id, req.valid.params.id);
  assertActive(session);
  if (session.type === 'BREAK') throw ApiError.unprocessable('Breaks cannot be started as study sessions');
  if (session.status === 'COMPLETED') throw ApiError.conflict('This session is already completed');

  const updated = await prisma.studySession.update({
    where: { id: session.id },
    data: { status: 'IN_PROGRESS', startedAt: session.startedAt ?? new Date() },
    include: sessionInclude,
  });
  if (session.topicId) {
    await prisma.topic.updateMany({ where: { id: session.topicId, userId: req.user.id, status: 'NOT_STARTED' }, data: { status: 'IN_PROGRESS' } });
    await syncChapterStatus(session.chapterId ?? (await prisma.topic.findUnique({ where: { id: session.topicId } }))?.chapterId);
  }
  return ok(res, updated, { message: 'Session started' });
}

/** Minutes already logged for this session through focus timers (avoids double counting). */
async function focusMinutes(sessionId) {
  const agg = await prisma.studyLog.aggregate({ where: { sessionId, source: 'FOCUS' }, _sum: { minutes: true } });
  return agg._sum.minutes ?? 0;
}

export async function complete(req, res) {
  const session = await loadSession(req.user.id, req.valid.params.id);
  assertActive(session);
  if (session.type === 'BREAK') throw ApiError.unprocessable('Breaks cannot be completed');
  if (session.status === 'COMPLETED') throw ApiError.conflict('This session is already completed');

  const { actualMinutes, markTopicCompleted, notes } = req.valid.body;
  const now = new Date();
  const elapsed = session.startedAt ? Math.round((now - session.startedAt) / 60000) : null;
  const minutes = actualMinutes ?? (elapsed && elapsed > 0 ? Math.min(elapsed, session.durationMinutes * 2) : session.durationMinutes);
  const toLog = Math.max(0, minutes - (await focusMinutes(session.id)));

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.studySession.update({
      where: { id: session.id },
      data: { status: 'COMPLETED', completedAt: now, actualMinutes: minutes, ...(notes ? { notes } : {}) },
      include: sessionInclude,
    });
    if (toLog > 0) {
      await tx.studyLog.create({
        data: { userId: req.user.id, sessionId: session.id, subjectId: session.subjectId, topicId: session.topicId, source: 'SESSION', minutes: toLog, loggedAt: now },
      });
    }
    if (session.topicId) {
      const topic = await tx.topic.findFirst({ where: { id: session.topicId, userId: req.user.id } });
      if (topic) {
        const status = markTopicCompleted ? 'COMPLETED' : topic.status === 'NOT_STARTED' ? 'IN_PROGRESS' : topic.status;
        await tx.topic.update({
          where: { id: topic.id },
          data: { status, lastStudiedAt: now, ...(status === 'COMPLETED' && topic.status !== 'COMPLETED' ? { completedAt: now } : {}) },
        });
      }
    }
    return s;
  });

  if (session.topicId) {
    const topic = await prisma.topic.findUnique({ where: { id: session.topicId }, select: { chapterId: true } });
    if (topic) await syncChapterStatus(topic.chapterId);
  }
  return ok(res, updated, { message: 'Session completed — great work!' });
}

export async function incomplete(req, res) {
  const session = await loadSession(req.user.id, req.valid.params.id);
  assertActive(session);
  if (session.type === 'BREAK') throw ApiError.unprocessable('Breaks cannot be marked incomplete');
  if (session.status === 'COMPLETED') throw ApiError.conflict('This session is already completed');

  const { actualMinutes = 0, notes } = req.valid.body;
  const toLog = Math.max(0, actualMinutes - (await focusMinutes(session.id)));
  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.studySession.update({
      where: { id: session.id },
      data: { status: 'INCOMPLETE', actualMinutes: actualMinutes || null, ...(notes ? { notes } : {}) },
      include: sessionInclude,
    });
    if (toLog > 0) {
      await tx.studyLog.create({
        data: { userId: req.user.id, sessionId: session.id, subjectId: session.subjectId, topicId: session.topicId, source: 'SESSION', minutes: toLog, loggedAt: new Date() },
      });
    }
    return s;
  });
  return ok(res, updated, { message: 'Marked as incomplete. You can reschedule it from the planner.' });
}
