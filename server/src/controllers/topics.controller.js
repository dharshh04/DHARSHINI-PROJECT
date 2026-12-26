import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { findOwned } from '../utils/ownership.js';
import { syncChapterStatus } from '../services/progress.service.js';

export async function list(req, res) {
  const { chapterId, subjectId, status } = req.valid.query;
  const topics = await prisma.topic.findMany({
    where: {
      userId: req.user.id,
      ...(chapterId ? { chapterId } : {}),
      ...(subjectId ? { subjectId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: [{ subjectId: 'asc' }, { chapterId: 'asc' }, { orderIndex: 'asc' }, { id: 'asc' }],
    include: {
      chapter: { select: { id: true, title: true } },
      subject: { select: { id: true, name: true, color: true } },
    },
  });
  return ok(res, topics);
}

export async function create(req, res) {
  const { chapterId, ...data } = req.valid.body;
  const chapter = await findOwned('chapter', chapterId, req.user.id, { label: 'Chapter' });
  const orderIndex = data.orderIndex ?? (await prisma.topic.count({ where: { chapterId } }));
  const topic = await prisma.topic.create({
    data: {
      ...data,
      orderIndex,
      chapterId,
      subjectId: chapter.subjectId,
      userId: req.user.id,
      completedAt: data.status === 'COMPLETED' ? new Date() : null,
    },
  });
  await syncChapterStatus(chapterId);
  return created(res, topic, 'Topic added');
}

export async function update(req, res) {
  const existing = await findOwned('topic', req.valid.params.id, req.user.id, { label: 'Topic' });
  const data = { ...req.valid.body };
  if (data.status && data.status !== existing.status) {
    data.completedAt = data.status === 'COMPLETED' ? new Date() : null;
    if (data.status !== 'NOT_STARTED') data.lastStudiedAt = new Date();
  }
  const topic = await prisma.topic.update({ where: { id: existing.id }, data });
  if (data.status) await syncChapterStatus(existing.chapterId);
  return ok(res, topic, { message: 'Topic updated' });
}

export async function remove(req, res) {
  const existing = await findOwned('topic', req.valid.params.id, req.user.id, { label: 'Topic' });
  await prisma.topic.delete({ where: { id: existing.id } });
  await syncChapterStatus(existing.chapterId);
  return noContent(res);
}
