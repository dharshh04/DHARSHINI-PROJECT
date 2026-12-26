import { prisma } from '../config/prisma.js';
import { ApiError } from './ApiError.js';

/**
 * Load a record that must belong to the current user. Records owned by another
 * user are reported as "not found" so their existence is never revealed.
 */
export async function findOwned(model, id, userId, { label, ...args } = {}) {
  const record = await prisma[model].findFirst({ where: { id, userId }, ...args });
  if (!record) throw ApiError.notFound(label ?? model.charAt(0).toUpperCase() + model.slice(1));
  return record;
}

/** Verify that optional foreign keys in a payload point at the user's own records. */
export async function assertOwnedRefs(userId, refs) {
  const checks = [
    ['subjectId', 'subject', 'Subject'],
    ['chapterId', 'chapter', 'Chapter'],
    ['topicId', 'topic', 'Topic'],
    ['examId', 'exam', 'Exam'],
    ['documentId', 'document', 'Document'],
    ['sessionId', 'studySession', 'Study session'],
    ['studySessionId', 'studySession', 'Study session'],
  ];
  for (const [key, model, label] of checks) {
    const id = refs[key];
    if (id === undefined || id === null) continue;
    const exists = await prisma[model].findFirst({ where: { id, userId }, select: { id: true } });
    if (!exists) throw ApiError.notFound(label);
  }
}
