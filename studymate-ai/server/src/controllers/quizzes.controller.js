import { prisma } from '../config/prisma.js';
import { ok, created, noContent, getPagination, paginationMeta } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs } from '../utils/ownership.js';
import * as quizService from '../services/quiz.service.js';

const quizMeta = {
  subject: { select: { id: true, name: true, color: true } },
  chapter: { select: { id: true, title: true } },
  topic: { select: { id: true, title: true } },
  document: { select: { id: true, originalName: true } },
};

async function loadQuiz(userId, id) {
  const quiz = await prisma.quizSet.findFirst({ where: { id, userId }, include: quizMeta });
  if (!quiz) throw ApiError.notFound('Quiz');
  return quiz;
}

export async function generate(req, res) {
  await assertOwnedRefs(req.user.id, req.valid.body);
  const quiz = await quizService.generateQuiz(req.user.id, req.valid.body);
  return created(res, await loadQuiz(req.user.id, quiz.id), `Quiz ready with ${quiz.questionCount} questions`);
}

export async function list(req, res) {
  const pg = getPagination(req.valid.query, { defaultSize: 30 });
  const where = { userId: req.user.id, ...(req.valid.query.subjectId ? { subjectId: req.valid.query.subjectId } : {}) };
  const [items, total] = await Promise.all([
    prisma.quizSet.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: pg.skip,
      take: pg.take,
      include: {
        ...quizMeta,
        attempts: { where: { status: 'SUBMITTED' }, orderBy: { submittedAt: 'desc' }, select: { id: true, percentage: true, submittedAt: true } },
      },
    }),
    prisma.quizSet.count({ where }),
  ]);
  const data = items.map(({ attempts, ...q }) => ({
    ...q,
    attemptCount: attempts.length,
    bestPercentage: attempts.length ? Math.max(...attempts.map((a) => a.percentage)) : null,
    lastAttempt: attempts[0] ?? null,
  }));
  return ok(res, data, { meta: paginationMeta(pg, total) });
}

/** Quiz for taking: correct answers and explanations are never included. */
export async function getOne(req, res) {
  const quiz = await loadQuiz(req.user.id, req.valid.params.id);
  const questions = await prisma.quizQuestion.findMany({
    where: { quizSetId: quiz.id },
    orderBy: { orderIndex: 'asc' },
    select: { id: true, type: true, question: true, options: true, difficulty: true, topicLabel: true, orderIndex: true },
  });
  const inProgress = await prisma.quizAttempt.findFirst({
    where: { quizSetId: quiz.id, userId: req.user.id, status: 'IN_PROGRESS' },
    orderBy: { startedAt: 'desc' },
    select: { id: true, startedAt: true },
  });
  return ok(res, { ...quiz, questions, inProgressAttempt: inProgress });
}

export async function start(req, res) {
  const quiz = await loadQuiz(req.user.id, req.valid.params.id);
  // Resume an unfinished attempt (keeps the original timer) instead of starting a new one.
  const existing = await prisma.quizAttempt.findFirst({ where: { quizSetId: quiz.id, userId: req.user.id, status: 'IN_PROGRESS' }, orderBy: { startedAt: 'desc' } });
  const expired = existing && Date.now() - existing.startedAt.getTime() > (quiz.durationMinutes * 60 + 120) * 1000;
  if (existing && !expired) {
    return ok(res, { attemptId: existing.id, startedAt: existing.startedAt, durationMinutes: quiz.durationMinutes, resumed: true });
  }
  if (existing && expired) await prisma.quizAttempt.delete({ where: { id: existing.id } });
  const attempt = await prisma.quizAttempt.create({ data: { userId: req.user.id, quizSetId: quiz.id, totalQuestions: quiz.questionCount } });
  return created(res, { attemptId: attempt.id, startedAt: attempt.startedAt, durationMinutes: quiz.durationMinutes, resumed: false });
}

export async function submit(req, res) {
  await loadQuiz(req.user.id, req.valid.params.id);
  const { attemptId, revisionFlags } = await quizService.submitAttempt(req.user.id, req.valid.params.id, req.valid.body);
  const results = await buildResults(req.user.id, req.valid.params.id, attemptId);
  return ok(res, { ...results, revisionFlags }, { message: 'Quiz submitted' });
}

async function buildResults(userId, quizId, attemptId) {
  const quiz = await loadQuiz(userId, quizId);
  const attempt = await prisma.quizAttempt.findFirst({
    where: { userId, quizSetId: quizId, status: 'SUBMITTED', ...(attemptId ? { id: attemptId } : {}) },
    orderBy: { submittedAt: 'desc' },
    include: { answers: true },
  });
  if (!attempt) throw ApiError.notFound('Submitted attempt');
  const questions = await prisma.quizQuestion.findMany({ where: { quizSetId: quizId }, orderBy: { orderIndex: 'asc' } });
  const answers = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const { answers: _omit, ...attemptData } = attempt;
  return {
    quiz,
    attempt: { ...attemptData, incorrectCount: attempt.totalQuestions - attempt.correctCount },
    questions: questions.map((q) => {
      const a = answers.get(q.id);
      return { ...q, userAnswer: a?.answer ?? null, isCorrect: a?.isCorrect ?? false, score: a?.score ?? 0, feedback: a?.feedback ?? null };
    }),
  };
}

export async function results(req, res) {
  return ok(res, await buildResults(req.user.id, req.valid.params.id, req.valid.query.attemptId));
}

export async function attempts(req, res) {
  await loadQuiz(req.user.id, req.valid.params.id);
  const items = await prisma.quizAttempt.findMany({
    where: { quizSetId: req.valid.params.id, userId: req.user.id, status: 'SUBMITTED' },
    orderBy: { submittedAt: 'desc' },
    select: { id: true, percentage: true, correctCount: true, totalQuestions: true, timeTakenSeconds: true, submittedAt: true },
  });
  return ok(res, items);
}

export async function analyze(req, res) {
  const analysis = await quizService.analyzeAttempt(req.user.id, req.valid.params.attemptId, { refresh: req.query.refresh === 'true' });
  return ok(res, analysis);
}

export async function remove(req, res) {
  await loadQuiz(req.user.id, req.valid.params.id);
  await prisma.quizSet.delete({ where: { id: req.valid.params.id } });
  return noContent(res);
}
