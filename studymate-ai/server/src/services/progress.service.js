import { prisma } from '../config/prisma.js';

export const pct = (done, total) => (total > 0 ? Math.round((done / total) * 100) : 0);

/**
 * Derive a chapter's status from its topics. Chapters without topics keep the
 * status the student set manually.
 */
export async function syncChapterStatus(chapterId) {
  const topics = await prisma.topic.findMany({ where: { chapterId }, select: { status: true } });
  if (topics.length === 0) return null;

  let status = 'NOT_STARTED';
  if (topics.every((t) => t.status === 'COMPLETED')) status = 'COMPLETED';
  else if (topics.some((t) => t.status === 'NEEDS_REVISION')) status = 'NEEDS_REVISION';
  else if (topics.some((t) => t.status !== 'NOT_STARTED')) status = 'IN_PROGRESS';

  const chapter = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { status: true, completedAt: true } });
  if (!chapter || chapter.status === status) return status;

  await prisma.chapter.update({
    where: { id: chapterId },
    data: { status, completedAt: status === 'COMPLETED' ? (chapter.completedAt ?? new Date()) : null },
  });
  return status;
}

/** Completion counts for a set of chapters (with topic statuses) belonging to one subject. */
export function computeSubjectProgress(chapters) {
  let totalTopics = 0;
  let completedTopics = 0;
  let revisionTopics = 0;
  let masterySum = 0;
  let completedChapters = 0;

  for (const ch of chapters) {
    const topics = ch.topics ?? [];
    if (ch.status === 'COMPLETED') completedChapters += 1;
    if (topics.length === 0) {
      // A chapter without topics counts as one unit of work.
      totalTopics += 1;
      if (ch.status === 'COMPLETED') completedTopics += 1;
      if (ch.status === 'NEEDS_REVISION') revisionTopics += 1;
      continue;
    }
    for (const t of topics) {
      totalTopics += 1;
      masterySum += t.mastery ?? 0;
      if (t.status === 'COMPLETED') completedTopics += 1;
      if (t.status === 'NEEDS_REVISION') revisionTopics += 1;
    }
  }

  const topicsWithMastery = chapters.reduce((n, ch) => n + (ch.topics?.length ?? 0), 0);
  return {
    totalChapters: chapters.length,
    completedChapters,
    totalTopics,
    completedTopics,
    revisionTopics,
    progress: pct(completedTopics, totalTopics),
    averageMastery: topicsWithMastery ? Math.round(masterySum / topicsWithMastery) : 0,
  };
}

/** Subjects for a user with progress figures and the next upcoming exam. */
export async function getSubjectsWithProgress(userId, { subjectIds } = {}) {
  const now = new Date();
  const subjects = await prisma.subject.findMany({
    where: { userId, ...(subjectIds ? { id: { in: subjectIds } } : {}) },
    orderBy: [{ priority: 'desc' }, { name: 'asc' }],
    include: {
      chapters: {
        select: {
          id: true,
          status: true,
          estimatedHours: true,
          topics: { select: { id: true, status: true, mastery: true } },
        },
      },
      exams: { where: { examDate: { gte: now } }, orderBy: { examDate: 'asc' }, take: 1 },
    },
  });

  return subjects.map(({ chapters, exams, ...s }) => ({
    ...s,
    ...computeSubjectProgress(chapters),
    estimatedHours: chapters.reduce((h, c) => h + (c.estimatedHours ?? 0), 0),
    nextExam: exams[0] ?? null,
  }));
}
