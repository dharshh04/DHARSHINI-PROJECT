import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudent, prisma, resetDatabase, seedSyllabus } from './helpers.js';

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('subject / chapter / topic CRUD', () => {
  it('creates, reads, updates and deletes the whole hierarchy', async () => {
    const { agent } = await createStudent();
    const s = await agent.post('/api/subjects').send({ name: 'Chemistry', difficulty: 'MEDIUM', priority: 'LOW', color: '#10B981' });
    expect(s.status).toBe(201);
    expect((await agent.post('/api/subjects').send({ name: 'Chemistry' })).status).toBe(409);

    const c = await agent.post('/api/chapters').send({ subjectId: s.body.data.id, title: 'Organic', estimatedHours: 6 });
    expect(c.status).toBe(201);
    const t1 = await agent.post('/api/topics').send({ chapterId: c.body.data.id, title: 'Alkanes', difficulty: 'EASY', resources: [{ title: 'Video', url: 'https://example.com/v' }] });
    const t2 = await agent.post('/api/topics').send({ chapterId: c.body.data.id, title: 'Alkenes' });
    expect(t1.status).toBe(201);
    expect(t1.body.data.subjectId).toBe(s.body.data.id);

    // Status propagation: one completed topic → chapter in progress; all → completed.
    await agent.put(`/api/topics/${t1.body.data.id}`).send({ status: 'COMPLETED', mastery: 80 });
    let detail = (await agent.get(`/api/subjects/${s.body.data.id}`)).body.data;
    expect(detail.chapters[0].status).toBe('IN_PROGRESS');
    expect(detail.progress).toBe(50);
    await agent.put(`/api/topics/${t2.body.data.id}`).send({ status: 'COMPLETED' });
    detail = (await agent.get(`/api/subjects/${s.body.data.id}`)).body.data;
    expect(detail.chapters[0].status).toBe('COMPLETED');
    expect(detail.progress).toBe(100);

    const list = (await agent.get('/api/subjects')).body.data;
    expect(list[0]).toMatchObject({ name: 'Chemistry', totalTopics: 2, completedTopics: 2, progress: 100 });

    expect((await agent.put(`/api/subjects/${s.body.data.id}`).send({ name: 'Organic Chemistry' })).body.data.name).toBe('Organic Chemistry');
    expect((await agent.put(`/api/chapters/${c.body.data.id}`).send({ title: 'Hydrocarbons' })).status).toBe(200);
    expect((await agent.delete(`/api/topics/${t2.body.data.id}`)).status).toBe(204);
    expect((await agent.delete(`/api/subjects/${s.body.data.id}`)).status).toBe(204);
    expect(await prisma.topic.count({ where: { chapterId: c.body.data.id } })).toBe(0);
  });

  it('validates input', async () => {
    const { agent } = await createStudent();
    expect((await agent.post('/api/subjects').send({ name: '', color: 'red' })).status).toBe(400);
    expect((await agent.post('/api/chapters').send({ subjectId: 999999, title: 'X' })).status).toBe(404);
    expect((await agent.post('/api/topics').send({ chapterId: 'abc', title: 'X' })).status).toBe(400);
    expect((await agent.get('/api/subjects/not-a-number')).status).toBe(400);
  });

  it('computes exam countdown and preparation progress', async () => {
    const { agent } = await createStudent();
    const { subject, chapters } = await seedSyllabus(agent);
    await agent.put(`/api/topics/${chapters[0].topics[0].id}`).send({ status: 'COMPLETED' });
    const examDate = new Date(Date.now() + 5 * 86400000 + 3600000).toISOString();
    await agent.post('/api/exams').send({ title: 'Midterm', subjectId: subject.id, examDate });
    const exams = (await agent.get('/api/exams?upcoming=true')).body.data;
    expect(exams[0]).toMatchObject({ title: 'Midterm', daysRemaining: 6, preparation: 50 });
  });
});

describe('data isolation between students', () => {
  it('prevents one student from reading or changing another student\'s data', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    const { subject, chapters } = await seedSyllabus(alice.agent);
    const topicId = chapters[0].topics[0].id;

    expect((await bob.agent.get('/api/subjects')).body.data).toHaveLength(0);
    expect((await bob.agent.get(`/api/subjects/${subject.id}`)).status).toBe(404);
    expect((await bob.agent.put(`/api/subjects/${subject.id}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await bob.agent.delete(`/api/subjects/${subject.id}`)).status).toBe(404);
    expect((await bob.agent.put(`/api/topics/${topicId}`).send({ status: 'COMPLETED' })).status).toBe(404);
    expect((await bob.agent.post('/api/chapters').send({ subjectId: subject.id, title: 'Injected' })).status).toBe(404);
    expect((await bob.agent.post('/api/topics').send({ chapterId: chapters[0].chapter.id, title: 'Injected' })).status).toBe(404);
    expect((await bob.agent.post('/api/exams').send({ title: 'X', subjectId: subject.id, examDate: new Date().toISOString() })).status).toBe(404);
    expect((await bob.agent.get(`/api/topics?subjectId=${subject.id}`)).body.data).toHaveLength(0);

    const intact = await prisma.subject.findUnique({ where: { id: subject.id }, include: { chapters: true } });
    expect(intact.name).toBe('Mathematics');
    expect(intact.chapters).toHaveLength(1);
  });
});
