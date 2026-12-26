import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { assertOwnedRefs, findOwned } from '../utils/ownership.js';
import { computeSubjectProgress } from '../services/progress.service.js';

const DAY = 86_400_000;

/** Attach countdown and preparation progress (subject syllabus completion). */
async function withPreparation(userId, exams) {
  const subjectIds = [...new Set(exams.map((e) => e.subjectId).filter(Boolean))];
  const chapters = subjectIds.length
    ? await prisma.chapter.findMany({
        where: { userId, subjectId: { in: subjectIds } },
        select: { subjectId: true, status: true, topics: { select: { status: true, mastery: true } } },
      })
    : [];
  const bySubject = new Map(subjectIds.map((id) => [id, computeSubjectProgress(chapters.filter((c) => c.subjectId === id))]));
  const now = Date.now();
  return exams.map((e) => ({
    ...e,
    daysRemaining: Math.ceil((new Date(e.examDate).getTime() - now) / DAY),
    preparation: e.subjectId ? bySubject.get(e.subjectId)?.progress ?? 0 : null,
  }));
}

export async function list(req, res) {
  const { subjectId, upcoming } = req.valid.query;
  const exams = await prisma.exam.findMany({
    where: {
      userId: req.user.id,
      ...(subjectId ? { subjectId } : {}),
      ...(upcoming === 'true' ? { examDate: { gte: new Date() } } : {}),
    },
    orderBy: { examDate: 'asc' },
    include: { subject: { select: { id: true, name: true, color: true } } },
  });
  return ok(res, await withPreparation(req.user.id, exams));
}

export async function create(req, res) {
  await assertOwnedRefs(req.user.id, req.valid.body);
  const exam = await prisma.exam.create({ data: { ...req.valid.body, userId: req.user.id } });
  return created(res, exam, 'Exam added');
}

export async function update(req, res) {
  await findOwned('exam', req.valid.params.id, req.user.id, { label: 'Exam' });
  await assertOwnedRefs(req.user.id, req.valid.body);
  const exam = await prisma.exam.update({ where: { id: req.valid.params.id }, data: req.valid.body });
  return ok(res, exam, { message: 'Exam updated' });
}

export async function remove(req, res) {
  await findOwned('exam', req.valid.params.id, req.user.id, { label: 'Exam' });
  await prisma.exam.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}
