/**
 * Background reminders (runs every 5 minutes with node-cron).
 * Every reminder carries a dedupe key so it is created at most once.
 * For multi-instance deployments move this to a BullMQ/Redis queue (see documentation).
 */
import cron from 'node-cron';
import { DateTime } from 'luxon';
import { prisma } from '../config/prisma.js';
import { notify } from '../services/notification.service.js';
import { markMissedSessions } from '../services/planner.service.js';

const ACTIVE_SCOPE = [{ planId: null }, { plan: { status: 'APPROVED' } }];

export async function runNotificationChecks(now = new Date()) {
  const counts = { missed: 0, reminders: 0, exams: 0, revision: 0, goals: 0, pending: 0 };

  // 1. Missed sessions
  const missed = await markMissedSessions();
  for (const s of missed) {
    const n = await notify(s.userId, {
      type: 'MISSED_SESSION',
      title: 'You missed a study session',
      message: `"${s.title}" was not started. Open the planner to reschedule it into a free slot.`,
      link: '/planner?tab=reschedule',
      dedupeKey: `missed:${s.id}`,
    });
    if (n) counts.missed += 1;
  }

  // 2. Sessions starting within 30 minutes
  const soon = await prisma.studySession.findMany({
    where: { status: 'SCHEDULED', type: { not: 'BREAK' }, startTime: { gt: now, lte: new Date(now.getTime() + 30 * 60000) }, OR: ACTIVE_SCOPE },
    select: { id: true, userId: true, title: true, startTime: true, subject: { select: { name: true } } },
  });
  for (const s of soon) {
    const mins = Math.max(1, Math.round((s.startTime - now) / 60000));
    const n = await notify(s.userId, {
      type: 'STUDY_REMINDER',
      title: `Study session in ${mins} min`,
      message: `${s.subject?.name ? `${s.subject.name}: ` : ''}${s.title}`,
      link: '/dashboard',
      dedupeKey: `reminder:${s.id}`,
    });
    if (n) counts.reminders += 1;
  }

  // 3. Upcoming exams (7, 3 and 1 day before)
  const exams = await prisma.exam.findMany({
    where: { examDate: { gt: now, lte: new Date(now.getTime() + 7 * 86_400_000) } },
    select: { id: true, userId: true, title: true, examDate: true },
  });
  for (const e of exams) {
    const days = Math.ceil((e.examDate - now) / 86_400_000);
    const bucket = days <= 1 ? 1 : days <= 3 ? 3 : 7;
    const n = await notify(e.userId, {
      type: 'UPCOMING_EXAM',
      title: bucket === 1 ? `${e.title} is tomorrow` : `${e.title} in ${days} days`,
      message: 'Check your revision sessions and exam readiness estimate.',
      link: '/analytics?tab=readiness',
      dedupeKey: `exam:${e.id}:${bucket}`,
    });
    if (n) counts.exams += 1;
  }

  // Per-user daily checks (revision due, goals, pending tasks) in each user's time zone
  const users = await prisma.user.findMany({ select: { id: true, preferences: { select: { timeZone: true } } } });
  for (const u of users) {
    const local = DateTime.fromJSDate(now).setZone(u.preferences?.timeZone || 'UTC');
    const today = local.toISODate();

    // 4. Revision due (after 8am local)
    if (local.hour >= 8) {
      const due = await prisma.revisionCard.count({ where: { userId: u.id, dueDate: { lte: local.endOf('day').toJSDate() } } });
      if (due > 0) {
        const n = await notify(u.id, {
          type: 'REVISION_REMINDER',
          title: `${due} flashcard${due > 1 ? 's' : ''} due for revision`,
          message: 'A short spaced-repetition review keeps what you have learned fresh.',
          link: '/revision',
          dedupeKey: `revision:${today}`,
        });
        if (n) counts.revision += 1;
      }
    }

    // 5. Goal deadlines within 48 hours
    const goals = await prisma.studyGoal.findMany({
      where: { userId: u.id, status: 'ACTIVE', deadline: { gt: now, lte: new Date(now.getTime() + 48 * 3_600_000) } },
      select: { id: true, title: true, deadline: true },
    });
    for (const g of goals) {
      const n = await notify(u.id, {
        type: 'GOAL_DEADLINE',
        title: 'Goal deadline approaching',
        message: `"${g.title}" is due ${DateTime.fromJSDate(g.deadline).setZone(local.zone).toRelative()}.`,
        link: '/goals',
        dedupeKey: `goal:${g.id}:deadline`,
      });
      if (n) counts.goals += 1;
    }

    // 6. Pending tasks summary (once per day, after 6pm local)
    if (local.hour >= 18) {
      const pending = await prisma.studySession.count({
        where: { userId: u.id, status: 'SCHEDULED', type: { not: 'BREAK' }, startTime: { gte: local.startOf('day').toJSDate(), lte: local.endOf('day').toJSDate() }, OR: ACTIVE_SCOPE },
      });
      if (pending > 0) {
        const n = await notify(u.id, {
          type: 'PENDING_TASK',
          title: `${pending} study session${pending > 1 ? 's' : ''} left today`,
          message: 'You still have sessions planned for today. Start one now or reschedule what you cannot finish.',
          link: '/dashboard',
          dedupeKey: `pending:${today}`,
        });
        if (n) counts.pending += 1;
      }
    }
  }
  return counts;
}

let task = null;
let running = false;

export const notificationsJob = {
  start() {
    task = cron.schedule('*/5 * * * *', async () => {
      if (running) return;
      running = true;
      try {
        await runNotificationChecks();
      } catch (err) {
        console.error('[jobs] notification checks failed:', err.message);
      } finally {
        running = false;
      }
    });
    // Run once shortly after boot.
    setTimeout(() => runNotificationChecks().catch((e) => console.error('[jobs]', e.message)), 5000).unref();
  },
  stop() {
    task?.stop();
  },
};
