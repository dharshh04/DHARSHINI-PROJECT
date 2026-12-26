import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStudent, prisma, resetDatabase, seedSyllabus } from './helpers.js';
import { keywordGrade, scoreObjective, validateQuestions } from '../src/services/quiz.service.js';

vi.mock('../src/services/groq.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, generateJson: vi.fn(), isAiConfigured: () => true };
});
const groq = await import('../src/services/groq.service.js');

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

const aiQuestions = [
  { type: 'MCQ', question: 'What is the derivative of x^2?', options: ['2x', 'x', 'x^2', '2'], correctAnswer: 'A', explanation: 'Power rule', difficulty: 'easy', topic: 'Derivatives' },
  { type: 'TRUE_FALSE', question: 'The limit of 1/x as x→∞ is 0.', correctAnswer: 'true', explanation: 'It approaches zero', topic: 'Limits' },
  { type: 'FILL_BLANK', question: 'The derivative of sin x is _____.', correctAnswer: 'cos x', acceptableAnswers: ['cosine x'], explanation: 'Standard result', topic: 'Derivatives' },
  { type: 'SHORT_ANSWER', question: 'Explain what a limit describes.', correctAnswer: 'The value a function approaches as the input approaches a point.', explanation: 'Definition', topic: 'Limits' },
  // invalid ones that must be dropped:
  { type: 'MCQ', question: 'Broken question with three options?', options: ['a', 'b', 'c'], correctAnswer: 'a', explanation: 'x' },
  { type: 'MCQ', question: 'Answer not in options here?', options: ['1', '2', '3', '4'], correctAnswer: '5', explanation: 'x' },
  { type: 'MCQ', question: 'What is the derivative of x^2?', options: ['2x', 'x', 'x^2', '2'], correctAnswer: '2x', explanation: 'duplicate' },
  { type: 'ESSAY', question: 'Write an essay about calculus', correctAnswer: 'n/a', explanation: 'x' },
];

describe('AI question validation', () => {
  it('normalises valid questions and drops invalid ones', () => {
    const { valid, rejected } = validateQuestions(aiQuestions, { types: ['MCQ', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER'] });
    expect(valid).toHaveLength(4);
    expect(valid[0].correctAnswer).toBe('2x'); // letter mapped to option text
    expect(valid[1]).toMatchObject({ correctAnswer: 'True', options: ['True', 'False'] });
    expect(rejected.map((r) => r.reason)).toEqual(['needs 4 distinct options', 'correct answer not among options', 'duplicate', 'unrequested type']);
  });

  it('only keeps requested question types', () => {
    const { valid } = validateQuestions(aiQuestions, { types: ['TRUE_FALSE'] });
    expect(valid.map((q) => q.type)).toEqual(['TRUE_FALSE']);
  });
});

describe('scoring', () => {
  it('scores objective answers leniently but correctly', () => {
    expect(scoreObjective({ type: 'MCQ', correctAnswer: '2x' }, ' 2X ').isCorrect).toBe(true);
    expect(scoreObjective({ type: 'MCQ', correctAnswer: '2x' }, 'x').isCorrect).toBe(false);
    expect(scoreObjective({ type: 'FILL_BLANK', correctAnswer: 'cos x', acceptableAnswers: ['cosine x'] }, 'Cosine X.').isCorrect).toBe(true);
    expect(scoreObjective({ type: 'FILL_BLANK', correctAnswer: '0.50' }, '0.5').isCorrect).toBe(true);
    expect(scoreObjective({ type: 'TRUE_FALSE', correctAnswer: 'True' }, '').score).toBe(0);
  });

  it('falls back to keyword grading for short answers', () => {
    expect(keywordGrade('value function approaches input approaches point', 'the value a function approaches when the input approaches a point').isCorrect).toBe(true);
    expect(keywordGrade('value function approaches input approaches point', 'I do not know').score).toBe(0);
  });
});

describe('quiz API', () => {
  it('generates, hides answers until submission, scores and updates mastery', async () => {
    const { agent } = await createStudent();
    const { subject, chapters } = await seedSyllabus(agent);
    groq.generateJson.mockResolvedValueOnce({ title: 'Calculus basics', questions: aiQuestions });

    const gen = await agent.post('/api/quizzes/generate').send({ subjectId: subject.id, difficulty: 'MIXED', count: 4, durationMinutes: 10, types: ['MCQ', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER'] });
    expect(gen.status).toBe(201);
    expect(gen.body.data.questionCount).toBe(4);

    const quiz = (await agent.get(`/api/quizzes/${gen.body.data.id}`)).body.data;
    const raw = JSON.stringify(quiz.questions);
    expect(raw).not.toContain('correctAnswer');
    expect(raw).not.toContain('explanation');
    expect(raw).not.toContain('acceptableAnswers');
    expect((await agent.get(`/api/quizzes/${quiz.id}/results`)).status).toBe(404);

    const { attemptId } = (await agent.post(`/api/quizzes/${quiz.id}/start`)).body.data;
    expect((await agent.post(`/api/quizzes/${quiz.id}/start`)).body.data).toMatchObject({ attemptId, resumed: true });

    groq.generateJson.mockResolvedValueOnce({ grades: [{ questionId: quiz.questions[3].id, score: 1, feedback: 'Good' }] });
    const byType = Object.fromEntries(quiz.questions.map((q) => [q.type, q.id]));
    const submit = await agent.post(`/api/quizzes/${quiz.id}/submit`).send({
      attemptId,
      answers: [
        { questionId: byType.MCQ, answer: '2x' },
        { questionId: byType.TRUE_FALSE, answer: 'False' },
        { questionId: byType.FILL_BLANK, answer: 'cos x' },
        { questionId: byType.SHORT_ANSWER, answer: 'What the function tends to near a point' },
      ],
    });
    expect(submit.status).toBe(200);
    const { attempt, questions } = submit.body.data;
    expect(attempt).toMatchObject({ correctCount: 3, incorrectCount: 1, percentage: 75 });
    expect(questions[0].correctAnswer).toBeDefined();
    expect(questions[0].explanation).toBeDefined();
    expect(attempt.topicBreakdown.find((t) => t.topic === 'Derivatives').percentage).toBe(100);

    const derivatives = chapters[0].topics.find((t) => t.title === 'Derivatives');
    expect((await prisma.topic.findUnique({ where: { id: derivatives.id } })).mastery).toBe(40);

    expect((await agent.post(`/api/quizzes/${quiz.id}/submit`).send({ attemptId, answers: [] })).status).toBe(409);

    groq.generateJson.mockResolvedValueOnce({ summary: 'Review limits.', weakTopics: [{ topic: 'Limits', reason: 'Wrong T/F' }], recommendations: ['Revise limits at infinity'] });
    const analysis = await agent.post(`/api/quizzes/attempts/${attemptId}/analyze`);
    expect(analysis.body.data).toMatchObject({ source: 'ai', weakTopics: [{ topic: 'Limits' }] });
  });

  it('fails clearly when the AI returns too few valid questions', async () => {
    const { agent } = await createStudent();
    const { subject } = await seedSyllabus(agent);
    groq.generateJson.mockResolvedValue({ questions: [aiQuestions[4]] });
    const res = await agent.post('/api/quizzes/generate').send({ subjectId: subject.id, count: 5, types: ['MCQ'] });
    expect(res.status).toBe(502);
    expect(await prisma.quizSet.count({ where: { subjectId: subject.id } })).toBe(0);
    groq.generateJson.mockReset();
  });

  it('isolates quizzes between students', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    const { subject } = await seedSyllabus(alice.agent);
    groq.generateJson.mockResolvedValueOnce({ questions: aiQuestions.slice(0, 3) });
    const quiz = (await alice.agent.post('/api/quizzes/generate').send({ subjectId: subject.id, count: 3, types: ['MCQ', 'TRUE_FALSE', 'FILL_BLANK'] })).body.data;
    expect((await bob.agent.get(`/api/quizzes/${quiz.id}`)).status).toBe(404);
    expect((await bob.agent.post(`/api/quizzes/${quiz.id}/start`)).status).toBe(404);
    expect((await bob.agent.post('/api/quizzes/generate').send({ subjectId: subject.id, count: 3 })).status).toBe(404);
  });
});
