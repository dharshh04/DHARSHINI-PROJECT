import { prisma } from '../config/prisma.js';
import { ok } from '../utils/response.js';

/** Global search across the student's own records. */
export async function search(req, res) {
  const { q } = req.valid.query;
  const userId = req.user.id;
  const contains = { contains: q };
  const take = 5;

  const [subjects, chapters, topics, documents, quizzes, goals, exams] = await Promise.all([
    prisma.subject.findMany({ where: { userId, name: contains }, take, select: { id: true, name: true, color: true } }),
    prisma.chapter.findMany({ where: { userId, title: contains }, take, select: { id: true, title: true, subjectId: true, subject: { select: { name: true } } } }),
    prisma.topic.findMany({ where: { userId, title: contains }, take, select: { id: true, title: true, subjectId: true, subject: { select: { name: true } } } }),
    prisma.document.findMany({ where: { userId, originalName: contains }, take, select: { id: true, originalName: true } }),
    prisma.quizSet.findMany({ where: { userId, title: contains }, take, select: { id: true, title: true } }),
    prisma.studyGoal.findMany({ where: { userId, title: contains }, take, select: { id: true, title: true } }),
    prisma.exam.findMany({ where: { userId, title: contains }, take, select: { id: true, title: true, examDate: true } }),
  ]);

  const results = [
    ...subjects.map((s) => ({ type: 'subject', id: s.id, title: s.name, subtitle: 'Subject', link: `/subjects/${s.id}`, color: s.color })),
    ...chapters.map((c) => ({ type: 'chapter', id: c.id, title: c.title, subtitle: `Chapter · ${c.subject.name}`, link: `/subjects/${c.subjectId}` })),
    ...topics.map((t) => ({ type: 'topic', id: t.id, title: t.title, subtitle: `Topic · ${t.subject.name}`, link: `/subjects/${t.subjectId}?topic=${t.id}` })),
    ...documents.map((d) => ({ type: 'document', id: d.id, title: d.originalName, subtitle: 'Document', link: `/notes/${d.id}` })),
    ...quizzes.map((z) => ({ type: 'quiz', id: z.id, title: z.title, subtitle: 'Quiz', link: `/quizzes/${z.id}` })),
    ...goals.map((g) => ({ type: 'goal', id: g.id, title: g.title, subtitle: 'Goal', link: '/goals' })),
    ...exams.map((e) => ({ type: 'exam', id: e.id, title: e.title, subtitle: `Exam · ${e.examDate.toISOString().slice(0, 10)}`, link: '/syllabus?tab=exams' })),
  ];
  return ok(res, results);
}
