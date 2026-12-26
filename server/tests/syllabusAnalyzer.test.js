import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStudent, prisma, resetDatabase, seedSyllabus } from './helpers.js';
import { makePdf } from './fixtures.js';
import { env } from '../src/config/env.js';

// Only the HTTP call to Groq is faked, so the real request building, JSON parsing,
// schema validation and retry in groq.service.js all run.
const saved = { groqConfigured: env.groqConfigured, GROQ_API_KEY: env.GROQ_API_KEY, AI_MAX_INPUT_CHARS: env.AI_MAX_INPUT_CHARS };
const fetchMock = vi.spyOn(globalThis, 'fetch');
const groqReply = (content) =>
  new Response(JSON.stringify({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }], usage: { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200 } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
const groqError = (status, error, headers = {}) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const rateLimited = (headers, hint = '') =>
  groqError(429, { message: `Rate limit reached for model in organization on tokens per minute (TPM). ${hint}`.trim(), code: 'rate_limit_exceeded' }, headers);
const sentBody = (call) => JSON.parse(fetchMock.mock.calls[call][1].body);

beforeAll(async () => {
  await resetDatabase();
  Object.assign(env, { groqConfigured: true, GROQ_API_KEY: 'test-key' });
});
afterEach(() => {
  fetchMock.mockReset();
  env.AI_MAX_INPUT_CHARS = saved.AI_MAX_INPUT_CHARS;
});
afterAll(async () => {
  Object.assign(env, saved);
  fetchMock.mockRestore();
  await prisma.$disconnect();
});

const SYLLABUS = `B.Tech Artificial Intelligence, Semester 4 syllabus
Mathematics
Unit 1 Calculus: limits, derivatives, integrals and definite integrals
Computer Networks
Unit 1 Network models: the OSI model and the TCP/IP model`;

// The reply format the prompt asks for: one flat row per unit. Values are deliberately messy
// (lower-case levels, hours as a string, an empty subtopic) to exercise the schema's clean-up.
const AI_REPLY = {
  subjects: [
    { name: 'Mathematics', priority: 'high', difficulty: 'hard' },
    { name: 'Computer Networks', priority: 'HIGH', difficulty: 'MEDIUM' },
  ],
  units: [
    { subject: 'Mathematics', chapter: 'calculus', hours: '6', difficulty: 'medium', topics: ['Limits', { title: 'Integrals', subtopics: ['Definite integrals', ''] }, ''] },
    { subject: 'Computer Networks', chapter: 'Network models', hours: 4, difficulty: 'EASY', topics: ['OSI model', 'TCP/IP model'] },
  ],
  suggestions: ['Start with Calculus: it appears first and has the most topics.'],
};

const analyze = (agent, buffer, name, type) => agent.post('/api/syllabus/analyze').attach('file', buffer, { filename: name, contentType: type });
const analyzeText = (agent, text) => analyze(agent, Buffer.from(text), 'syllabus.txt', 'text/plain');

describe('AI syllabus analyzer', () => {
  it('extracts a PDF syllabus, validates the AI structure and marks what already exists, without saving', async () => {
    const { agent, user } = await createStudent();
    await seedSyllabus(agent); // Mathematics > Calculus > Limits, Derivatives
    fetchMock.mockResolvedValueOnce(groqReply(AI_REPLY));

    const res = await analyze(agent, await makePdf(SYLLABUS), 'semester4.pdf', 'application/pdf');
    expect(res.status).toBe(200);
    const [maths, networks] = res.body.data.subjects;
    expect(maths).toMatchObject({ name: 'Mathematics', exists: true, priority: 'HIGH', difficulty: 'HARD' });
    expect(maths.chapters[0]).toMatchObject({ title: 'calculus', exists: true, estimatedHours: 6, difficulty: 'MEDIUM' });
    expect(maths.chapters[0].topics).toEqual([
      { title: 'Limits', difficulty: 'MEDIUM', subtopics: [], exists: true },
      { title: 'Integrals', difficulty: 'MEDIUM', subtopics: ['Definite integrals'], exists: false },
    ]);
    expect(networks).toMatchObject({ name: 'Computer Networks', exists: false });
    expect(networks.chapters[0].topics.map((t) => t.title)).toEqual(['OSI model', 'TCP/IP model']);
    expect(res.body.data).toMatchObject({
      truncated: false,
      coverage: { parts: 1, analysed: 1 },
      coverageNote: null,
      removedItems: 0,
      sourceName: 'semester4.pdf',
      suggestions: AI_REPLY.suggestions,
    });

    // The text extracted from the PDF is what the model received, as a JSON-mode request.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = sentBody(0);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages.at(-1).content).toContain('Computer Networks');
    // Nothing is saved until the student imports.
    expect(await prisma.subject.count({ where: { userId: user.id } })).toBe(1);
  });

  it('removes topics that are not in the syllabus and merges a unit listed twice', async () => {
    const { agent } = await createStudent();
    const text = `${SYLLABUS}
Units, hours and marks: Unit 2 Linear Algebra - 8 hours - 20 marks
UNIT 2: LINEAR ALGEBRA
Matrices, determinants`;
    fetchMock.mockResolvedValueOnce(
      groqReply({
        subjects: [{ name: 'Mathematics', priority: 'HIGH', difficulty: 'HARD' }],
        units: [
          // Only named in the table, but the model filled in topics of its own.
          { subject: 'Mathematics', chapter: 'Unit 2 Linear Algebra', hours: 8, difficulty: 'MEDIUM', topics: ['Eigenvalues', 'Vector Spaces'] },
          // The same unit again from its details, in capitals, with one real topic reworded.
          { subject: 'MATHEMATICS', chapter: 'UNIT 2: LINEAR ALGEBRA', hours: 6, difficulty: 'MEDIUM', topics: [{ title: 'Determinants of matrices', subtopics: ['Cramer rule'] }] },
        ],
      })
    );

    const res = await analyzeText(agent, text);
    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(1);
    const [chapter] = res.body.data.subjects[0].chapters;
    expect(chapter).toMatchObject({ title: 'Unit 2 Linear Algebra', estimatedHours: 8 });
    expect(chapter.topics).toEqual([{ title: 'Determinants of matrices', difficulty: 'MEDIUM', subtopics: [], exists: false }]);
    expect(res.body.data.removedItems).toBe(3); // Eigenvalues, Vector Spaces, Cramer rule
  });

  it('retries once with the validation error when the first reply does not match the schema', async () => {
    const { agent } = await createStudent();
    fetchMock.mockResolvedValueOnce(groqReply({ subjects: [] })).mockResolvedValueOnce(groqReply(AI_REPLY));

    const res = await analyzeText(agent, SYLLABUS);
    expect(res.status).toBe(200);
    expect(res.body.data.subjects).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBody(1).messages.at(-1).content).toMatch(/previous reply was invalid \(units:/);
  });

  it('retries when JSON mode rejects the generated output, feeding the broken reply back', async () => {
    const { agent } = await createStudent();
    const broken = '{"subjects": [{"name": "Mathematics"}], "units": [{"subject": "Mathematics", "chapter": "Calculus", "topics": ["Limits"}]';
    fetchMock
      .mockResolvedValueOnce(groqError(400, { message: 'Failed to validate JSON', code: 'json_validate_failed', failed_generation: broken }))
      .mockResolvedValueOnce(groqReply(AI_REPLY));

    const res = await analyzeText(agent, SYLLABUS);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = sentBody(1).messages;
    expect(retry.at(-2)).toEqual({ role: 'assistant', content: broken });
    expect(retry.at(-1).content).toMatch(/not valid JSON/);
  });

  it('reports a clear AI error when no reply is usable, and never calls the AI for unreadable files', async () => {
    const { agent } = await createStudent();
    fetchMock.mockResolvedValueOnce(groqReply('Sorry, I cannot help with that.')).mockResolvedValueOnce(groqReply({ subjects: [] }));
    const res = await analyzeText(agent, SYLLABUS);
    expect(res.status).toBe(502);
    expect(res.body.error).toMatchObject({ code: 'AI_REQUEST_FAILED', message: expect.stringMatching(/unexpected format/) });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    const empty = await analyze(agent, Buffer.from('Unit 1'), 'empty.txt', 'text/plain');
    expect(empty.status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so when the file has no units, instead of returning an empty review', async () => {
    const { agent } = await createStudent();
    fetchMock.mockResolvedValueOnce(groqReply({ subjects: [], units: [], suggestions: [] }));
    const res = await analyzeText(agent, 'Dear students, the library will be closed on Friday for maintenance. Please return books early.');
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/No units or topics were found/);
  });

  describe('long syllabi read in parts', () => {
    const LONG = `Mathematics
Unit 1 Calculus: limits, derivatives and integrals
Unit 2 Probability: random variables and distributions
Computer Networks
Unit 1 Network models: the OSI model and the TCP/IP model
Unit 2 Routing: distance vector and link state routing`;
    const PART_1 = {
      subjects: [{ name: 'Mathematics', priority: 'HIGH', difficulty: 'HARD' }],
      units: [
        { subject: 'Mathematics', chapter: 'Unit 1 Calculus', hours: 6, difficulty: 'MEDIUM', topics: ['Limits', 'Derivatives', 'Integrals'] },
        { subject: 'Mathematics', chapter: 'Unit 2 Probability', hours: 5, difficulty: 'MEDIUM', topics: ['Random variables'] },
      ],
      suggestions: ['Revise calculus first.'],
    };
    const PART_2 = {
      subjects: [{ name: 'MATHEMATICS', priority: 'LOW', difficulty: 'EASY' }, { name: 'Computer Networks', priority: 'MEDIUM', difficulty: 'MEDIUM' }],
      units: [
        // Unit 2 runs on into this part: it joins the chapter from part 1.
        { subject: 'MATHEMATICS', chapter: 'UNIT 2: PROBABILITY', hours: 5, difficulty: 'MEDIUM', topics: ['Distributions'] },
        { subject: 'Computer Networks', chapter: 'Unit 1 Network models', hours: 4, difficulty: 'EASY', topics: ['OSI model', 'TCP/IP model'] },
        { subject: 'Computer Networks', chapter: 'Unit 2 Routing', hours: 4, difficulty: 'MEDIUM', topics: ['Distance vector routing', 'Link state routing'] },
      ],
      suggestions: ['Revise calculus first.', 'Practise routing tables.'],
    };
    const splitInTwo = () => {
      env.AI_MAX_INPUT_CHARS = Math.ceil(LONG.length / 2) + 30;
    };

    it('analyses every part, tells later parts what was found and merges the results', async () => {
      const { agent } = await createStudent();
      splitInTwo();
      fetchMock.mockResolvedValueOnce(groqReply(PART_1)).mockResolvedValueOnce(groqReply(PART_2));

      const res = await analyzeText(agent, LONG);
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const second = sentBody(1).messages.at(-1).content;
      expect(second).toContain('part 2 of 2');
      expect(second).toMatch(/Earlier parts contained: "Mathematics" \(units: "Unit 1 Calculus", "Unit 2 Probability"\)/);
      expect(second).toContain('Routing');
      expect(second).not.toContain('Unit 1 Calculus: limits');

      const { subjects, coverage, truncated, suggestions } = res.body.data;
      expect({ coverage, truncated }).toEqual({ coverage: { parts: 2, analysed: 2 }, truncated: false });
      expect(suggestions).toEqual(['Revise calculus first.', 'Practise routing tables.']);
      expect(subjects.map((s) => [s.name, s.priority])).toEqual([['Mathematics', 'HIGH'], ['Computer Networks', 'MEDIUM']]);
      expect(subjects[0].chapters.map((c) => [c.title, c.topics.map((t) => t.title)])).toEqual([
        ['Unit 1 Calculus', ['Limits', 'Derivatives', 'Integrals']],
        ['Unit 2 Probability', ['Random variables', 'Distributions']],
      ]);
      expect(subjects[1].chapters).toHaveLength(2);
    });

    it('waits for the rate limit when the AI service says how long, as often as needed, then carries on', async () => {
      const { agent } = await createStudent();
      splitInTwo();
      // The limit is a rolling window: after the first wait the service can ask for a second one.
      fetchMock
        .mockResolvedValueOnce(groqReply(PART_1))
        .mockResolvedValueOnce(rateLimited({ 'retry-after': '0.05' }))
        // Without a Retry-After header the wait comes from the message.
        .mockResolvedValueOnce(rateLimited({}, 'Please try again in 0.05s.'))
        .mockResolvedValueOnce(groqReply(PART_2));

      const res = await analyzeText(agent, LONG);
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(res.body.data).toMatchObject({ truncated: false, coverage: { parts: 2, analysed: 2 }, coverageNote: null });
    });

    it('returns the parts it could read, with a note, when a later part fails', async () => {
      const { agent } = await createStudent();
      splitInTwo();
      fetchMock.mockResolvedValueOnce(groqReply(PART_1)).mockResolvedValueOnce(rateLimited());

      const res = await analyzeText(agent, LONG);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ truncated: true, coverage: { parts: 2, analysed: 1 } });
      expect(res.body.data.coverageNote).toMatch(/rate limit was reached, so only 1 of 2 parts/);
      expect(res.body.data.subjects.map((s) => s.name)).toEqual(['Mathematics']);
    });

    it('fails with the AI error when even the first part cannot be read', async () => {
      const { agent } = await createStudent();
      splitInTwo();
      fetchMock.mockResolvedValueOnce(rateLimited());

      const res = await analyzeText(agent, LONG);
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('AI_RATE_LIMITED');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('imports a reviewed structure, adding only what is new and never changing existing items', async () => {
    const { agent, user } = await createStudent();
    const { subject } = await seedSyllabus(agent); // Mathematics (HARD, HIGH) > Calculus > Limits, Derivatives
    const reviewed = {
      subjects: [
        { name: 'mathematics', priority: 'LOW', difficulty: 'EASY', chapters: [{ title: 'Calculus', topics: [{ title: 'limits' }, { title: 'Integrals', difficulty: 'HARD', subtopics: ['Definite integrals'] }] }] },
        { name: 'Computer Networks', priority: 'HIGH', chapters: [{ title: 'Network models', estimatedHours: 4, topics: [{ title: 'OSI model' }, { title: 'TCP/IP model' }] }] },
      ],
    };

    const res = await agent.post('/api/syllabus/import').send(reviewed);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ subjects: 1, chapters: 1, topics: 3, skipped: 2 });

    const maths = await prisma.subject.findUnique({ where: { id: subject.id }, include: { chapters: { include: { topics: { orderBy: { orderIndex: 'asc' } } } } } });
    expect(maths).toMatchObject({ name: 'Mathematics', priority: 'HIGH', difficulty: 'HARD' });
    expect(maths.chapters[0].topics.map((t) => t.title)).toEqual(['Limits', 'Derivatives', 'Integrals']);
    expect(maths.chapters[0].topics[2].notes).toBe('Subtopics:\n- Definite integrals');
    expect(await prisma.topic.count({ where: { userId: user.id } })).toBe(5);

    // Importing the same structure again adds nothing.
    const again = await agent.post('/api/syllabus/import').send(reviewed);
    expect(again.body.data).toMatchObject({ subjects: 0, chapters: 0, topics: 0 });
    expect(await prisma.topic.count({ where: { userId: user.id } })).toBe(5);
  });
});
