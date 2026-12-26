import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { fitToBudget, normalizeAnswer, tokenize } from '../utils/text.js';
import { generateJson, isAiConfigured } from './groq.service.js';
import { syncChapterStatus } from './progress.service.js';

// ───────────────────────────── validation of AI questions ─────────────────────────────

const rawQuestion = z.object({
  type: z.string(),
  question: z.string(),
  options: z.array(z.union([z.string(), z.number(), z.boolean()])).optional().nullable(),
  correctAnswer: z.union([z.string(), z.number(), z.boolean()]),
  acceptableAnswers: z.array(z.union([z.string(), z.number()])).optional().nullable(),
  explanation: z.string().optional().default(''),
  difficulty: z.string().optional().default('MEDIUM'),
  topic: z.string().optional().nullable(),
});
export const aiQuizSchema = z.object({ title: z.string().optional(), questions: z.array(z.unknown()).min(1) });

const TYPE_ALIASES = {
  MCQ: 'MCQ',
  MULTIPLE_CHOICE: 'MCQ',
  TRUE_FALSE: 'TRUE_FALSE',
  TRUEFALSE: 'TRUE_FALSE',
  BOOLEAN: 'TRUE_FALSE',
  FILL_BLANK: 'FILL_BLANK',
  FILL_IN_THE_BLANK: 'FILL_BLANK',
  FILL_IN_THE_BLANKS: 'FILL_BLANK',
  SHORT_ANSWER: 'SHORT_ANSWER',
  SHORT: 'SHORT_ANSWER',
};

/**
 * Validate and normalise AI-generated questions. Invalid questions are dropped (with a reason).
 * @returns {{ valid: Array, rejected: Array<{ index, reason }> }}
 */
export function validateQuestions(rawList, { types }) {
  const valid = [];
  const rejected = [];
  const seen = new Set();

  rawList.forEach((raw, index) => {
    const parsed = rawQuestion.safeParse(raw);
    if (!parsed.success) return rejected.push({ index, reason: 'malformed' });
    const q = parsed.data;
    const type = TYPE_ALIASES[String(q.type).toUpperCase().replace(/[\s-]+/g, '_')];
    const question = q.question.trim();
    const explanation = q.explanation.trim();
    const difficulty = ['EASY', 'MEDIUM', 'HARD'].includes(String(q.difficulty).toUpperCase()) ? String(q.difficulty).toUpperCase() : 'MEDIUM';
    const reject = (reason) => rejected.push({ index, reason });

    if (!type || !types.includes(type)) return reject('unrequested type');
    if (question.length < 8 || question.length > 1200) return reject('question length');
    if (!explanation) return reject('missing explanation');
    const dedupeKey = normalizeAnswer(question);
    if (seen.has(dedupeKey)) return reject('duplicate');

    let options = null;
    let correctAnswer = String(q.correctAnswer).trim();
    let acceptableAnswers = null;

    if (type === 'MCQ') {
      options = (q.options ?? []).map((o) => String(o).trim().replace(/^[A-D][).:]\s+/i, ''));
      if (options.length !== 4 || options.some((o) => !o) || new Set(options.map((o) => o.toLowerCase())).size !== 4) return reject('needs 4 distinct options');
      // Accept "B", "b)", "Option B" or the option text itself.
      const letter = /^(?:option\s*)?([A-D])[).:]?$/i.exec(correctAnswer);
      if (letter) correctAnswer = options['ABCD'.indexOf(letter[1].toUpperCase())];
      const match = options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
      if (!match) return reject('correct answer not among options');
      correctAnswer = match;
    } else if (type === 'TRUE_FALSE') {
      const v = correctAnswer.toLowerCase();
      if (!['true', 'false'].includes(v)) return reject('true/false answer');
      correctAnswer = v === 'true' ? 'True' : 'False';
      options = ['True', 'False'];
    } else if (type === 'FILL_BLANK') {
      if (!correctAnswer || correctAnswer.length > 80) return reject('blank answer length');
      acceptableAnswers = (q.acceptableAnswers ?? []).map(String).filter((a) => a.trim() && a.length <= 80).slice(0, 5);
    } else if (type === 'SHORT_ANSWER') {
      if (correctAnswer.length < 3 || correctAnswer.length > 1500) return reject('model answer length');
    }

    seen.add(dedupeKey);
    valid.push({
      type,
      // Make sure fill-in-the-blank questions visibly contain a blank.
      question: type === 'FILL_BLANK' && !/_{3,}/.test(question) ? `${question} _____` : question,
      options,
      correctAnswer,
      acceptableAnswers,
      explanation,
      difficulty,
      topicLabel: q.topic ? String(q.topic).trim().slice(0, 191) : null,
    });
  });
  return { valid, rejected };
}

// ───────────────────────────── generation ─────────────────────────────

async function buildContext(userId, { subjectId, chapterId, topicId, documentId }) {
  const parts = [];
  let subject = null;
  let topics = [];

  if (subjectId) {
    subject = await prisma.subject.findFirst({
      where: { id: subjectId, userId },
      include: {
        chapters: {
          where: chapterId ? { id: chapterId } : undefined,
          orderBy: { orderIndex: 'asc' },
          include: { topics: { where: topicId ? { id: topicId } : undefined, orderBy: { orderIndex: 'asc' } } },
        },
      },
    });
    if (!subject) throw ApiError.notFound('Subject');
    if (chapterId && subject.chapters.length === 0) throw ApiError.notFound('Chapter');
    topics = subject.chapters.flatMap((c) => c.topics);
    if (topicId && topics.length === 0) throw ApiError.notFound('Topic');

    parts.push(`Subject: ${subject.name}`);
    for (const c of subject.chapters) {
      parts.push(`Chapter: ${c.title}`);
      for (const t of c.topics) parts.push(`  - Topic: ${t.title}${t.notes ? ` (notes: ${t.notes.slice(0, 300)})` : ''}`);
    }
  }

  let document = null;
  if (documentId) {
    document = await prisma.document.findFirst({ where: { id: documentId, userId }, select: { id: true, originalName: true, status: true, extractedText: true } });
    if (!document) throw ApiError.notFound('Document');
    if (document.status !== 'READY') throw ApiError.unprocessable('This document has no extracted text to build a quiz from');
    const budget = Math.max(2000, env.AI_MAX_INPUT_CHARS - parts.join('\n').length);
    parts.push(`Study material from "${document.originalName}":\n---\n${fitToBudget(document.extractedText, budget).text}\n---`);
  }

  if (!subject && !document) throw ApiError.badRequest('Choose a subject or a document to generate questions from');
  return { context: parts.join('\n'), subject, topics, document };
}

const TYPE_DESCRIPTIONS = {
  MCQ: '"MCQ" (exactly 4 options, correctAnswer = the exact text of the correct option)',
  TRUE_FALSE: '"TRUE_FALSE" (correctAnswer "True" or "False")',
  FILL_BLANK: '"FILL_BLANK" (question contains "_____", correctAnswer is 1–4 words, acceptableAnswers lists valid alternatives)',
  SHORT_ANSWER: '"SHORT_ANSWER" (correctAnswer is a model answer of 1–3 sentences)',
};

async function requestQuestions(userId, { context, count, difficulty, types }) {
  const result = await generateJson({
    userId,
    feature: 'quiz.generate',
    temperature: 0.5,
    maxTokens: Math.min(4000, 400 + count * 220),
    schema: aiQuizSchema,
    system:
      'You are an expert examiner who writes accurate, unambiguous assessment questions. Every question must be answerable from standard knowledge of the given syllabus (or from the provided study material when present). ' +
      'Each question must have exactly one correct answer and a clear explanation of why it is correct. Never include the answer in the question text.',
    prompt: `${context}

Write ${count} questions. Difficulty: ${difficulty === 'MIXED' ? 'a mix of EASY, MEDIUM and HARD' : difficulty}.
Allowed types (spread across them): ${types.map((t) => TYPE_DESCRIPTIONS[t]).join('; ')}.

Return JSON:
{ "title": "short quiz title",
  "questions": [{ "type": "...", "question": "...", "options": ["..."], "correctAnswer": "...", "acceptableAnswers": ["..."],
                  "explanation": "why the answer is correct", "difficulty": "EASY|MEDIUM|HARD", "topic": "exact topic name from the syllabus" }] }`,
  });
  return result;
}

export async function generateQuiz(userId, input) {
  const { subjectId, chapterId, topicId, documentId, difficulty, count, durationMinutes, types } = input;
  const ctx = await buildContext(userId, { subjectId, chapterId, topicId, documentId });

  let title;
  let questions = [];
  for (let attempt = 0; attempt < 2 && questions.length < count; attempt += 1) {
    const need = count - questions.length;
    const result = await requestQuestions(userId, { context: ctx.context, count: need, difficulty, types });
    title = title ?? result.title;
    const { valid } = validateQuestions(result.questions, { types });
    const known = new Set(questions.map((q) => normalizeAnswer(q.question)));
    questions.push(...valid.filter((q) => !known.has(normalizeAnswer(q.question))));
  }
  questions = questions.slice(0, count);
  if (questions.length < Math.min(3, count)) {
    throw ApiError.aiFailed('The AI did not produce enough valid questions. Please try again or adjust the settings.');
  }

  // Link questions to the student's topics when the label matches.
  const topicByName = new Map(ctx.topics.map((t) => [t.title.toLowerCase(), t]));
  const linkTopic = (label) => {
    if (topicId) return topicId;
    if (!label) return null;
    const l = label.toLowerCase();
    return topicByName.get(l)?.id ?? ctx.topics.find((t) => l.includes(t.title.toLowerCase()) || t.title.toLowerCase().includes(l))?.id ?? null;
  };

  const scope = ctx.topics.length === 1 ? ctx.topics[0].title : ctx.subject?.name ?? ctx.document?.originalName;
  const quiz = await prisma.quizSet.create({
    data: {
      userId,
      subjectId: subjectId ?? null,
      chapterId: chapterId ?? null,
      topicId: topicId ?? null,
      documentId: documentId ?? null,
      title: (title?.trim() || `${scope} quiz`).slice(0, 191),
      difficulty,
      questionCount: questions.length,
      durationMinutes,
      questionTypes: types,
      questions: {
        create: questions.map((q, i) => ({
          ...q,
          options: q.options ?? undefined,
          acceptableAnswers: q.acceptableAnswers?.length ? q.acceptableAnswers : undefined,
          topicId: linkTopic(q.topicLabel),
          topicLabel: q.topicLabel ?? (ctx.topics.length === 1 ? ctx.topics[0].title : null),
          orderIndex: i,
        })),
      },
    },
  });
  return quiz;
}

// ───────────────────────────── scoring ─────────────────────────────

/** Deterministic scoring for objective questions. Returns { isCorrect, score } or null for short answers. */
export function scoreObjective(question, answer) {
  const given = answer == null ? '' : String(answer).trim();
  if (!given) return { isCorrect: false, score: 0 };
  switch (question.type) {
    case 'MCQ':
    case 'TRUE_FALSE': {
      const correct = given.toLowerCase() === String(question.correctAnswer).trim().toLowerCase();
      return { isCorrect: correct, score: correct ? 1 : 0 };
    }
    case 'FILL_BLANK': {
      const accepted = [question.correctAnswer, ...(question.acceptableAnswers ?? [])].map(normalizeAnswer);
      const g = normalizeAnswer(given);
      const numeric = (s) => (s !== '' && !Number.isNaN(Number(s)) ? Number(s) : null);
      const correct = accepted.includes(g) || accepted.some((a) => numeric(a) !== null && numeric(a) === numeric(g));
      return { isCorrect: correct, score: correct ? 1 : 0 };
    }
    default:
      return null;
  }
}

/** Keyword-overlap grading used when the AI grader is unavailable. */
export function keywordGrade(modelAnswer, answer) {
  const expected = [...new Set(tokenize(modelAnswer))];
  const given = new Set(tokenize(answer ?? ''));
  if (!expected.length || !given.size) return { score: 0, isCorrect: false };
  const hit = expected.filter((t) => given.has(t)).length / expected.length;
  const score = Math.min(1, Math.round(hit * 1.4 * 100) / 100); // full credit at ~70% keyword coverage
  return { score, isCorrect: score >= 0.6 };
}

const gradeSchema = z.object({
  grades: z.array(z.object({ questionId: z.coerce.number().int(), score: z.coerce.number().min(0).max(1), feedback: z.string().max(600).default('') })),
});

async function gradeShortAnswers(userId, items) {
  if (!items.length) return new Map();
  if (isAiConfigured()) {
    try {
      const { grades } = await generateJson({
        userId,
        feature: 'quiz.grade',
        schema: gradeSchema,
        temperature: 0,
        maxTokens: 1500,
        system:
          'You grade short written answers fairly against a model answer. Award credit for correct meaning even if wording differs; ignore spelling and grammar. ' +
          'score is 0 (wrong/blank), 0.5 (partially correct) or 1 (fully correct). Feedback: one or two sentences addressed to the student.',
        prompt: JSON.stringify(items.map((i) => ({ questionId: i.questionId, question: i.question, modelAnswer: i.modelAnswer, studentAnswer: i.answer ?? '' }))),
      });
      const map = new Map(grades.map((g) => [g.questionId, { score: g.score, isCorrect: g.score >= 0.6, feedback: g.feedback, grader: 'ai' }]));
      if (items.every((i) => map.has(i.questionId))) return map;
    } catch {
      /* fall back to keyword grading */
    }
  }
  return new Map(
    items.map((i) => [i.questionId, { ...keywordGrade(i.modelAnswer, i.answer), feedback: 'Graded automatically by keyword match — compare with the model answer.', grader: 'keyword' }])
  );
}

export async function submitAttempt(userId, quizId, { attemptId, answers }) {
  const attempt = await prisma.quizAttempt.findFirst({ where: { id: attemptId, userId, quizSetId: quizId } });
  if (!attempt) throw ApiError.notFound('Quiz attempt');
  if (attempt.status === 'SUBMITTED') throw ApiError.conflict('This attempt has already been submitted');

  const quiz = await prisma.quizSet.findUnique({ where: { id: quizId }, include: { questions: { orderBy: { orderIndex: 'asc' } } } });
  const answerMap = new Map(answers.map((a) => [a.questionId, a.answer]));
  const unknown = answers.filter((a) => !quiz.questions.some((q) => q.id === a.questionId));
  if (unknown.length) throw ApiError.badRequest('Some answers refer to questions that are not in this quiz');

  const results = new Map();
  const shortItems = [];
  for (const q of quiz.questions) {
    const answer = answerMap.get(q.id) ?? null;
    const objective = scoreObjective(q, answer);
    if (objective) results.set(q.id, { ...objective, answer, feedback: null });
    else if (!answer || !String(answer).trim()) results.set(q.id, { isCorrect: false, score: 0, answer, feedback: null });
    else shortItems.push({ questionId: q.id, question: q.question, modelAnswer: q.correctAnswer, answer: String(answer) });
  }
  const graded = await gradeShortAnswers(userId, shortItems);
  for (const item of shortItems) results.set(item.questionId, { ...graded.get(item.questionId), answer: item.answer });

  // Totals and topic breakdown
  const now = new Date();
  const total = quiz.questions.length;
  const score = [...results.values()].reduce((s, r) => s + r.score, 0);
  const correctCount = [...results.values()].filter((r) => r.isCorrect).length;
  const byTopic = new Map();
  for (const q of quiz.questions) {
    const label = q.topicLabel || 'General';
    const t = byTopic.get(label) ?? { topic: label, topicId: q.topicId, total: 0, correct: 0, score: 0 };
    const r = results.get(q.id);
    t.total += 1;
    t.correct += r.isCorrect ? 1 : 0;
    t.score += r.score;
    byTopic.set(label, t);
  }
  const topicBreakdown = [...byTopic.values()].map((t) => ({ ...t, percentage: Math.round((t.score / t.total) * 100) }));

  const maxSeconds = quiz.durationMinutes * 60;
  const timeTakenSeconds = Math.min(Math.round((now - attempt.startedAt) / 1000), maxSeconds + 120);

  await prisma.$transaction([
    prisma.quizAnswer.createMany({
      data: quiz.questions.map((q) => {
        const r = results.get(q.id);
        return { attemptId: attempt.id, questionId: q.id, answer: r.answer == null ? null : String(r.answer).slice(0, 5000), isCorrect: r.isCorrect, score: r.score, feedback: r.feedback ?? null };
      }),
    }),
    prisma.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'SUBMITTED',
        submittedAt: now,
        timeTakenSeconds,
        correctCount,
        score: Math.round(score * 100) / 100,
        percentage: Math.round((score / total) * 1000) / 10,
        topicBreakdown,
      },
    }),
  ]);

  const revisionFlags = await updateMastery(userId, topicBreakdown);
  return { attemptId: attempt.id, revisionFlags };
}

/** Blend quiz results into topic mastery; completed topics scoring under 50% are flagged for revision. */
async function updateMastery(userId, breakdown) {
  const flagged = [];
  for (const t of breakdown) {
    if (!t.topicId) continue;
    const topic = await prisma.topic.findFirst({ where: { id: t.topicId, userId } });
    if (!topic) continue;
    const mastery = Math.round(topic.mastery * 0.6 + t.percentage * 0.4);
    const needsRevision = topic.status === 'COMPLETED' && t.percentage < 50;
    await prisma.topic.update({
      where: { id: topic.id },
      data: { mastery, lastStudiedAt: new Date(), ...(needsRevision ? { status: 'NEEDS_REVISION', completedAt: null } : {}) },
    });
    if (needsRevision) {
      flagged.push(topic.title);
      await syncChapterStatus(topic.chapterId);
    }
  }
  return flagged;
}

// ───────────────────────────── analysis of mistakes ─────────────────────────────

const analysisSchema = z.object({
  summary: z.string().max(1200),
  weakTopics: z.array(z.object({ topic: z.string().max(191), reason: z.string().max(400) })).max(10).default([]),
  recommendations: z.array(z.string().max(400)).max(8).default([]),
});

export async function analyzeAttempt(userId, attemptId, { refresh = false } = {}) {
  const attempt = await prisma.quizAttempt.findFirst({
    where: { id: attemptId, userId, status: 'SUBMITTED' },
    include: { quizSet: { select: { title: true, subject: { select: { name: true } } } }, answers: { include: { question: true } } },
  });
  if (!attempt) throw ApiError.notFound('Quiz attempt');
  if (attempt.aiAnalysis && !refresh) return attempt.aiAnalysis;

  const wrong = attempt.answers.filter((a) => !a.isCorrect);
  if (wrong.length === 0) {
    const analysis = { summary: 'Perfect score — every answer was correct. Move on to harder questions or a new topic.', weakTopics: [], recommendations: ['Try the same topic at a higher difficulty to keep stretching yourself.'], source: 'rules' };
    await prisma.quizAttempt.update({ where: { id: attempt.id }, data: { aiAnalysis: analysis } });
    return analysis;
  }

  const result = await generateJson({
    userId,
    feature: 'quiz.analyze',
    schema: analysisSchema,
    maxTokens: 1500,
    system:
      'You are a supportive tutor analysing a student\'s quiz mistakes. Base the analysis strictly on the questions and answers given. Identify misconceptions, the topics to revise, and concrete next steps. Be encouraging and specific.',
    prompt: JSON.stringify({
      quiz: attempt.quizSet.title,
      subject: attempt.quizSet.subject?.name ?? null,
      scorePercent: attempt.percentage,
      topicBreakdown: attempt.topicBreakdown,
      mistakes: wrong.slice(0, 15).map((a) => ({
        topic: a.question.topicLabel,
        question: a.question.question,
        studentAnswer: a.answer ?? '(blank)',
        correctAnswer: a.question.correctAnswer,
      })),
      format: '{ "summary": string, "weakTopics": [{ "topic": string, "reason": string }], "recommendations": [string] }',
    }),
  });
  const analysis = { ...result, source: 'ai' };
  await prisma.quizAttempt.update({ where: { id: attempt.id }, data: { aiAnalysis: analysis } });
  return analysis;
}
