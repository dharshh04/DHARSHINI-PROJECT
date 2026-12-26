import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStudent, prisma, resetDatabase, seedSyllabus } from './helpers.js';
import { sm2 } from '../src/services/sm2.js';
import { runNotificationChecks } from '../src/jobs/notifications.job.js';

vi.mock('../src/services/groq.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, chatCompletion: vi.fn(), generateJson: vi.fn(), isAiConfigured: () => false };
});
const groq = await import('../src/services/groq.service.js');

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

const DAY = 86_400_000;

describe('SM-2 spaced repetition', () => {
  const fresh = { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 };
  const now = new Date('2030-01-01T10:00:00Z');

  it('grows intervals for successful recall', () => {
    const a = sm2(fresh, 'GOOD', now);
    expect(a).toMatchObject({ intervalDays: 1, repetitions: 1 });
    const b = sm2(a, 'GOOD', now);
    expect(b.intervalDays).toBe(6);
    const c = sm2(b, 'GOOD', now);
    expect(c.intervalDays).toBe(Math.round(6 * b.easeFactor));
    expect(c.dueDate.getTime() - now.getTime()).toBe(c.intervalDays * DAY);
  });

  it('resets on AGAIN and lowers ease; EASY adds a bonus; ease never drops below 1.3', () => {
    const lapse = sm2({ easeFactor: 2.5, intervalDays: 20, repetitions: 4, lapses: 0 }, 'AGAIN', now);
    expect(lapse).toMatchObject({ intervalDays: 0, repetitions: 0, lapses: 1 });
    expect(lapse.easeFactor).toBeLessThan(2.5);
    expect(lapse.dueDate.getTime() - now.getTime()).toBe(10 * 60 * 1000);

    const good = sm2({ easeFactor: 2.5, intervalDays: 6, repetitions: 2, lapses: 0 }, 'GOOD', now);
    const easy = sm2({ easeFactor: 2.5, intervalDays: 6, repetitions: 2, lapses: 0 }, 'EASY', now);
    expect(easy.intervalDays).toBeGreaterThan(good.intervalDays);

    let card = fresh;
    for (let i = 0; i < 10; i += 1) card = sm2(card, 'AGAIN', now);
    expect(card.easeFactor).toBe(1.3);
  });
});

describe('revision API', () => {
  it('creates cards, lists due cards, records reviews and stats', async () => {
    const { agent } = await createStudent();
    const created = await agent.post('/api/revision/cards').send({ cards: [{ front: 'Q1', back: 'A1' }, { front: 'Q2', back: 'A2' }] });
    expect(created.body.data.created).toBe(2);
    const due = (await agent.get('/api/revision/due')).body;
    expect(due.meta.total).toBe(2);

    const review = await agent.post('/api/revision/review').send({ cardId: due.data[0].id, rating: 'GOOD' });
    expect(review.body.data.intervalDays).toBe(1);
    expect((await agent.get('/api/revision/due')).body.meta.total).toBe(1);

    const stats = (await agent.get('/api/revision/stats')).body.data;
    expect(stats).toMatchObject({ total: 2, dueToday: 1, reviewsLast30Days: 1, retentionRate: 100 });
    expect((await agent.get('/api/revision/history')).body.data[0].rating).toBe('GOOD');
  });

  it('records topic revision and updates mastery/status', async () => {
    const { agent } = await createStudent();
    const { chapters } = await seedSyllabus(agent);
    const topic = chapters[0].topics[0];
    await agent.put(`/api/topics/${topic.id}`).send({ status: 'NEEDS_REVISION', mastery: 40 });
    expect((await agent.get('/api/revision/topics')).body.data[0].id).toBe(topic.id);
    const res = await agent.post(`/api/revision/topics/${topic.id}/review`).send({ rating: 'EASY' });
    expect(res.body.data).toMatchObject({ status: 'COMPLETED', mastery: 50 });
  });
});

describe('focus center', () => {
  it('starts and completes a focus session, logging study time linked to a task', async () => {
    const { agent } = await createStudent();
    const { subject } = await seedSyllabus(agent);
    const start = new Date(Date.now() + 3600000);
    const task = (await agent.post('/api/sessions').send({ title: 'Task', subjectId: subject.id, startTime: start.toISOString(), endTime: new Date(start.getTime() + 25 * 60000).toISOString() })).body.data;

    const focus = await agent.post('/api/focus/start').send({ type: 'FOCUS', plannedMinutes: 25, studySessionId: task.id });
    expect(focus.status).toBe(201);
    expect((await agent.get('/api/focus/current')).body.data.id).toBe(focus.body.data.id);
    // Simulate 25 minutes elapsed.
    await prisma.focusSession.update({ where: { id: focus.body.data.id }, data: { startedAt: new Date(Date.now() - 25 * 60000) } });

    const done = await agent.post('/api/focus/complete').send({ focusSessionId: focus.body.data.id, completed: true, completeStudySession: true });
    expect(done.body.data).toMatchObject({ status: 'COMPLETED', actualMinutes: 25 });
    const logs = await prisma.studyLog.findMany({ where: { sessionId: task.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ source: 'FOCUS', minutes: 25, subjectId: subject.id });
    expect((await prisma.studySession.findUnique({ where: { id: task.id } })).status).toBe('COMPLETED');

    const stats = (await agent.get('/api/focus/stats')).body.data;
    expect(stats.today).toMatchObject({ minutes: 25, sessions: 1 });
    expect((await agent.post('/api/focus/complete').send({ focusSessionId: focus.body.data.id })).status).toBe(409);
  });

  it('cannot claim more focus time than actually elapsed', async () => {
    const { agent } = await createStudent();
    const focus = (await agent.post('/api/focus/start').send({ plannedMinutes: 50 })).body.data;
    const done = await agent.post('/api/focus/complete').send({ focusSessionId: focus.id, actualMinutes: 50 });
    expect(done.body.data.actualMinutes).toBeLessThanOrEqual(1);
  });
});

describe('goals', () => {
  it('auto-tracks metric goals from real activity and supports custom goals', async () => {
    const { agent, user } = await createStudent();
    const startDate = new Date(Date.now() - DAY).toISOString();
    const deadline = new Date(Date.now() + 6 * DAY).toISOString();
    const goal = (await agent.post('/api/goals').send({ title: 'Study 2 hours', type: 'WEEKLY', metric: 'STUDY_HOURS', targetValue: 2, startDate, deadline })).body.data;
    expect(goal).toMatchObject({ value: 0, progress: 0, status: 'ACTIVE' });

    await prisma.studyLog.create({ data: { userId: user.id, source: 'MANUAL', minutes: 90, loggedAt: new Date() } });
    let list = (await agent.get('/api/goals')).body.data;
    expect(list[0]).toMatchObject({ value: 1.5, progress: 75 });

    await prisma.studyLog.create({ data: { userId: user.id, source: 'MANUAL', minutes: 30, loggedAt: new Date() } });
    list = (await agent.get('/api/goals')).body.data;
    expect(list[0].status).toBe('COMPLETED');

    const custom = (await agent.post('/api/goals').send({ title: 'Read 5 papers', type: 'LEARNING', metric: 'CUSTOM', targetValue: 5, startDate, deadline })).body.data;
    const updated = (await agent.put(`/api/goals/${custom.id}`).send({ currentValue: 2 })).body.data;
    expect(updated.progress).toBe(40);
    expect((await agent.post('/api/goals').send({ title: 'Bad', type: 'DAILY', targetValue: 1, startDate: deadline, deadline: startDate })).status).toBe(400);
  });

  it('suggests goals from recent data when AI is unavailable', async () => {
    const { agent } = await createStudent();
    const res = await agent.post('/api/goals/suggest');
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('rules');
    expect(res.body.data.suggestions.length).toBeGreaterThan(1);
  });
});

describe('analytics', () => {
  it('computes overview, streak, study hours and weak topics from stored data', async () => {
    const { agent, user } = await createStudent();
    const { subject, chapters } = await seedSyllabus(agent);
    await agent.put('/api/users/preferences').send({ timeZone: 'UTC' });
    const now = new Date();
    for (const daysAgo of [0, 1, 2, 4]) {
      await prisma.studyLog.create({ data: { userId: user.id, subjectId: subject.id, source: 'MANUAL', minutes: 60, loggedAt: new Date(now.getTime() - daysAgo * DAY) } });
    }
    await agent.put(`/api/topics/${chapters[0].topics[0].id}`).send({ status: 'COMPLETED' });

    const overview = (await agent.get('/api/analytics/overview')).body.data;
    expect(overview).toMatchObject({ totalStudyMinutes: 240, overallCompletion: 50, subjectCount: 1 });
    expect(overview.streak).toMatchObject({ current: 3, longest: 3, studiedToday: true });

    const hours = (await agent.get('/api/analytics/study-hours?range=7d')).body.data;
    expect(hours.series).toHaveLength(7);
    expect(hours.totalActualMinutes).toBe(240);
    expect((await agent.get('/api/analytics/study-hours?range=bad')).status).toBe(400);

    const subjects = (await agent.get('/api/analytics/subjects')).body.data;
    expect(subjects[0]).toMatchObject({ studiedMinutes: 240, timeShare: 100, progress: 50 });

    await agent.put(`/api/topics/${chapters[0].topics[1].id}`).send({ status: 'NEEDS_REVISION', mastery: 20 });
    const weak = (await agent.get('/api/analytics/weak-topics')).body.data;
    expect(weak.topics[0].title).toBe('Derivatives');
    expect(weak.topics[0].reasons).toContain('marked as needing revision');

    const readiness = (await agent.get('/api/analytics/readiness')).body.data;
    expect(readiness.disclaimer).toMatch(/estimate/);
    expect(readiness.subjects[0].score).toBeGreaterThan(0);

    const consistency = (await agent.get('/api/analytics/consistency?weeks=2')).body.data;
    expect(consistency.activeDays).toBe(4);
  });

  it('returns rule-based recommendations from real data when AI is unavailable', async () => {
    const { agent } = await createStudent();
    const empty = (await agent.post('/api/ai/recommend')).body.data;
    expect(empty.source).toBe('rules');
    expect(empty.recommendations[0].title).toBe('Add your subjects');
  });
});

describe('notifications', () => {
  it('creates deduplicated reminders and supports read/unread/delete', async () => {
    const { agent, user } = await createStudent();
    const { subject } = await seedSyllabus(agent);
    await prisma.exam.create({ data: { userId: user.id, subjectId: subject.id, title: 'Final', examDate: new Date(Date.now() + 2 * DAY) } });
    const past = new Date(Date.now() - 3 * 3600000);
    await prisma.studySession.create({ data: { userId: user.id, title: 'Old', startTime: past, endTime: new Date(past.getTime() + 3600000), durationMinutes: 60 } });

    await runNotificationChecks();
    await runNotificationChecks(); // second run must not duplicate
    const list = (await agent.get('/api/notifications')).body;
    const types = list.data.map((n) => n.type).sort();
    expect(types).toEqual(['MISSED_SESSION', 'UPCOMING_EXAM']);
    expect(list.meta.unreadCount).toBe(2);

    await agent.put(`/api/notifications/${list.data[0].id}/read`);
    expect((await agent.get('/api/notifications/unread-count')).body.data.count).toBe(1);
    await agent.put('/api/notifications/read-all');
    expect((await agent.get('/api/notifications?unread=true')).body.data).toHaveLength(0);
    expect((await agent.delete(`/api/notifications/${list.data[1].id}`)).status).toBe(204);

    // Disabled types are not created.
    await agent.put('/api/users/preferences').send({ notificationPrefs: { UPCOMING_EXAM: false } });
    await prisma.notification.deleteMany({ where: { userId: user.id } });
    await runNotificationChecks();
    expect(await prisma.notification.count({ where: { userId: user.id, type: 'UPCOMING_EXAM' } })).toBe(0);
  });

  it('prevents access to other students\' notifications', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    const n = await prisma.notification.create({ data: { userId: alice.user.id, type: 'SYSTEM', title: 'Hi', message: 'x' } });
    expect((await bob.agent.put(`/api/notifications/${n.id}/read`)).status).toBe(404);
    expect((await bob.agent.delete(`/api/notifications/${n.id}`)).status).toBe(404);
  });
});

describe('AI assistant', () => {
  it('reports a clear error when AI is not configured and keeps the message for retry', async () => {
    const { agent } = await createStudent();
    const { ApiError } = await import('../src/utils/ApiError.js');
    groq.chatCompletion.mockRejectedValueOnce(ApiError.aiUnavailable());
    const res = await agent.post('/api/ai/chat').send({ message: 'Explain limits', mode: 'BEGINNER' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    const convId = res.body.error.details.conversationId;

    groq.chatCompletion.mockResolvedValueOnce({ content: 'A limit is…', usage: {} });
    const retry = await agent.post(`/api/ai/conversations/${convId}/regenerate`);
    expect(retry.status).toBe(200);
    const conv = (await agent.get(`/api/ai/conversations/${convId}`)).body.data;
    expect(conv.messages.map((m) => m.role)).toEqual(['USER', 'ASSISTANT']);
    expect(conv.mode).toBe('BEGINNER');
  });

  it('keeps conversation history, sends mode-specific prompts and isolates conversations', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    groq.chatCompletion.mockResolvedValueOnce({ content: 'First answer', usage: {} });
    const first = (await alice.agent.post('/api/ai/chat').send({ message: 'What is recursion?', mode: 'CODING' })).body.data;
    groq.chatCompletion.mockResolvedValueOnce({ content: 'Follow-up answer', usage: {} });
    await alice.agent.post('/api/ai/chat').send({ conversationId: first.conversation.id, message: 'Show an example' });

    const sent = groq.chatCompletion.mock.calls.at(-1)[0].messages;
    expect(sent[0].content).toMatch(/Coding assistant mode/);
    expect(sent.slice(1).map((m) => m.content)).toEqual(['What is recursion?', 'First answer', 'Show an example']);

    expect((await alice.agent.get('/api/ai/conversations')).body.data).toHaveLength(1);
    expect((await bob.agent.get(`/api/ai/conversations/${first.conversation.id}`)).status).toBe(404);
    expect((await bob.agent.post('/api/ai/chat').send({ conversationId: first.conversation.id, message: 'hijack' })).status).toBe(404);

    expect((await alice.agent.delete(`/api/ai/conversations/${first.conversation.id}/messages`)).status).toBe(204);
    expect((await alice.agent.get(`/api/ai/conversations/${first.conversation.id}`)).body.data.messages).toHaveLength(0);
  });
});

describe('global search', () => {
  it('searches only the current student\'s records', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    await seedSyllabus(alice.agent, { subject: 'Quantum Physics', chapters: [['Wave functions', ['Quantum tunnelling']]] });
    const res = (await alice.agent.get('/api/search?q=quantum')).body.data;
    expect(res.map((r) => r.type).sort()).toEqual(['subject', 'topic']);
    expect((await bob.agent.get('/api/search?q=quantum')).body.data).toHaveLength(0);
    expect((await alice.agent.get('/api/search?q=q')).status).toBe(400);
  });
});
