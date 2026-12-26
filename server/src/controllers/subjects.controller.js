import { prisma } from '../config/prisma.js';
import { ok, created, noContent } from '../utils/response.js';
import { findOwned } from '../utils/ownership.js';
import { computeSubjectProgress, getSubjectsWithProgress } from '../services/progress.service.js';

// Validated categorical order (CVD-safe adjacent pairs; see documentation/DESIGN.md). Dark-mode steps are mapped on the client.
export const SUBJECT_COLORS = ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'];

export async function list(req, res) {
  const subjects = await getSubjectsWithProgress(req.user.id);
  return ok(res, subjects);
}

export async function getOne(req, res) {
  const subject = await findOwned('subject', req.valid.params.id, req.user.id, {
    label: 'Subject',
    include: {
      chapters: {
        orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        include: { topics: { orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] } },
      },
      exams: { orderBy: { examDate: 'asc' } },
    },
  });
  const stats = computeSubjectProgress(subject.chapters);
  const studyAgg = await prisma.studyLog.aggregate({
    where: { userId: req.user.id, subjectId: subject.id },
    _sum: { minutes: true },
  });
  return ok(res, { ...subject, ...stats, studiedMinutes: studyAgg._sum.minutes ?? 0 });
}

export async function create(req, res) {
  const data = req.valid.body;
  const count = await prisma.subject.count({ where: { userId: req.user.id } });
  const subject = await prisma.subject.create({
    data: { ...data, color: data.color ?? SUBJECT_COLORS[count % SUBJECT_COLORS.length], userId: req.user.id },
  });
  return created(res, subject, 'Subject added');
}

export async function update(req, res) {
  await findOwned('subject', req.valid.params.id, req.user.id, { label: 'Subject' });
  const subject = await prisma.subject.update({ where: { id: req.valid.params.id }, data: req.valid.body });
  return ok(res, subject, { message: 'Subject updated' });
}

export async function remove(req, res) {
  await findOwned('subject', req.valid.params.id, req.user.id, { label: 'Subject' });
  await prisma.subject.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}
