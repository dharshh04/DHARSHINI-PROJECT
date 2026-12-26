import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { findOwned } from '../utils/ownership.js';

export async function list(req, res) {
  const { subjectId } = req.valid.query;
  const chapters = await prisma.chapter.findMany({
    where: { userId: req.user.id, ...(subjectId ? { subjectId } : {}) },
    orderBy: [{ subjectId: 'asc' }, { orderIndex: 'asc' }, { id: 'asc' }],
    include: {
      subject: { select: { id: true, name: true, color: true } },
      _count: { select: { topics: true } },
    },
  });
  return ok(res, chapters);
}

export async function create(req, res) {
  const { subjectId, ...data } = req.valid.body;
  await findOwned('subject', subjectId, req.user.id, { label: 'Subject' });
  const orderIndex =
    data.orderIndex ?? (await prisma.chapter.count({ where: { subjectId, userId: req.user.id } }));
  const chapter = await prisma.chapter.create({
    data: {
      ...data,
      orderIndex,
      subjectId,
      userId: req.user.id,
      completedAt: data.status === 'COMPLETED' ? new Date() : null,
    },
  });
  return created(res, chapter, 'Chapter added');
}

export async function update(req, res) {
  const existing = await findOwned('chapter', req.valid.params.id, req.user.id, { label: 'Chapter' });
  const data = { ...req.valid.body };
  if (data.status && data.status !== existing.status) {
    data.completedAt = data.status === 'COMPLETED' ? new Date() : null;
  }
  const chapter = await prisma.chapter.update({ where: { id: existing.id }, data });
  return ok(res, chapter, { message: 'Chapter updated' });
}

export async function remove(req, res) {
  await findOwned('chapter', req.valid.params.id, req.user.id, { label: 'Chapter' });
  await prisma.chapter.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}
