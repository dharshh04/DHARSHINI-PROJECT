import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStudent, prisma, resetDatabase, seedSyllabus } from './helpers.js';

vi.mock('../src/services/groq.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, generateJson: vi.fn() };
});
const groq = await import('../src/services/groq.service.js');

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

const isoDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function plannerStudent() {
  const s = await createStudent();
  await s.agent.put('/api/users/preferences').send({ timeZone: 'UTC', studyWindowStart: '06:00', studyWindowEnd: '22:00', dailyStudyHours: 2, sessionDuration: 50, breakDuration: 10, studyDays: [1, 2, 3, 4, 5, 6, 7] });
  const syllabus = await seedSyllabus(s.agent, { chapters: [['Calculus', ['Limits', 'Derivatives', 'Integrals']], ['Algebra', ['Matrices']]] });
  return { ...s, ...syllabus };
}

const overlapping = (sessions) => {
  const sorted = sessions.map((s) => [new Date(s.startTime), new Date(s.endTime)]).sort((a, b) => a[0] - b[0]);
  return sorted.some((s, i) => i > 0 && s[0] < sorted[i - 1][1]);
};

describe('AI study planner', () => {
  it('generates a draft with validated AI weights, approves it and exports a PDF', async () => {
    const { agent, subject, chapters } = await plannerStudent();
    groq.generateJson.mockResolvedValueOnce({
      subjectWeights: [{ subjectId: subject.id, weight: 9, reason: 'Exam soon' }, { subjectId: 999999, weight: 1.4, reason: 'unknown id' }],
      topicWeights: [{ topicId: chapters[0].topics[2].id, weight: 1.3 }],
      insights: ['Integrals need extra time'],
      strategy: 'Front-load calculus.',
    });

    const res = await agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(14), useAI: true });
    expect(res.status).toBe(201);
    const plan = res.body.data;
    expect(plan.status).toBe('DRAFT');
    expect(plan.aiUsed).toBe(true);
    // Out-of-range weight clamped; unknown subject dropped.
    expect(plan.aiInsights.subjectWeights).toEqual([expect.objectContaining({ subjectId: subject.id, weight: 1.5 })]);
    expect(plan.sessions.length).toBeGreaterThan(4);
    expect(overlapping(plan.sessions.filter((s) => s.type !== 'BREAK'))).toBe(false);

    // Draft sessions are not on the calendar and cannot be tracked yet.
    expect((await agent.get('/api/sessions')).body.data).toHaveLength(0);
    const first = plan.sessions.find((s) => s.type === 'LEARNING');
    expect((await agent.post(`/api/sessions/${first.id}/start`)).status).toBe(422);

    const approved = await agent.post('/api/planner/approve').send({ planId: plan.id });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('APPROVED');
    expect((await agent.get('/api/sessions')).body.data.length).toBe(plan.sessions.length);
    expect((await agent.get('/api/notifications/unread-count')).status).not.toBe(500);

    const pdf = await agent.get(`/api/planner/${plan.id}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });

  it('still generates a plan when the AI call fails, and reports why', async () => {
    const { agent } = await plannerStudent();
    groq.generateJson.mockRejectedValueOnce(new Error('AI down'));
    const res = await agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(7), useAI: true });
    expect(res.status).toBe(201);
    expect(res.body.data.aiUsed).toBe(false);
    expect(res.body.data.summary.aiError).toBe('AI down');
  });

  it('regenerating replaces the previous draft', async () => {
    const { agent } = await plannerStudent();
    const a = await agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(5), useAI: false });
    const b = await agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(6), useAI: false });
    expect((await agent.get(`/api/planner/${a.body.data.id}`)).status).toBe(404);
    expect((await agent.get(`/api/planner/${b.body.data.id}`)).status).toBe(200);
  });

  it('rejects overlapping manual sessions and session edits', async () => {
    const { agent, subject } = await plannerStudent();
    const start = new Date(Date.now() + 3 * 86400000);
    start.setUTCHours(10, 0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60000);
    const a = await agent.post('/api/sessions').send({ title: 'Manual', subjectId: subject.id, startTime: start.toISOString(), endTime: end.toISOString() });
    expect(a.status).toBe(201);
    const clash = await agent.post('/api/sessions').send({ title: 'Clash', startTime: new Date(start.getTime() + 30 * 60000).toISOString(), endTime: new Date(end.getTime() + 30 * 60000).toISOString() });
    expect(clash.status).toBe(409);
    const b = await agent.post('/api/sessions').send({ title: 'Later', startTime: end.toISOString(), endTime: new Date(end.getTime() + 30 * 60000).toISOString() });
    expect(b.status).toBe(201);
    expect((await agent.put(`/api/sessions/${b.body.data.id}`).send({ startTime: start.toISOString() })).status).toBe(409);
  });

  it('tracks sessions: start, complete (logs study time and updates the topic)', async () => {
    const { agent, chapters } = await plannerStudent();
    const topic = chapters[0].topics[0];
    const start = new Date(Date.now() + 3600000);
    const s = (
      await agent.post('/api/sessions').send({ title: 'Limits', topicId: topic.id, chapterId: chapters[0].chapter.id, startTime: start.toISOString(), endTime: new Date(start.getTime() + 45 * 60000).toISOString() })
    ).body.data;
    expect((await agent.post(`/api/sessions/${s.id}/start`)).body.data.status).toBe('IN_PROGRESS');
    const done = await agent.post(`/api/sessions/${s.id}/complete`).send({ actualMinutes: 40, markTopicCompleted: true });
    expect(done.status).toBe(200);
    expect(await prisma.studyLog.aggregate({ where: { sessionId: s.id }, _sum: { minutes: true } })).toMatchObject({ _sum: { minutes: 40 } });
    expect((await prisma.topic.findUnique({ where: { id: topic.id } })).status).toBe('COMPLETED');
    expect((await agent.post(`/api/sessions/${s.id}/complete`).send({})).status).toBe(409);
  });

  it('suggests reschedules for missed sessions and applies only confirmed ones', async () => {
    const { agent, user, subject } = await plannerStudent();
    const past = new Date(Date.now() - 2 * 86400000);
    const missed = await prisma.studySession.create({
      data: { userId: user.id, subjectId: subject.id, title: 'Missed calculus', startTime: past, endTime: new Date(past.getTime() + 50 * 60000), durationMinutes: 50 },
    });

    const res = await agent.post('/api/planner/reschedule').send({});
    expect(res.status).toBe(200);
    const proposal = res.body.data.proposals.find((p) => p.sessionId === missed.id);
    expect(proposal.startTime).toBeTruthy();
    expect((await prisma.studySession.findUnique({ where: { id: missed.id } })).status).toBe('MISSED');
    // Nothing new is created before confirmation.
    expect(await prisma.studySession.count({ where: { rescheduledFromId: missed.id } })).toBe(0);

    const confirm = await agent.post('/api/planner/reschedule/confirm').send({ proposals: [{ sessionId: missed.id, startTime: proposal.startTime, endTime: proposal.endTime }] });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data[0].rescheduledFromId).toBe(missed.id);
    const again = await agent.post('/api/planner/reschedule/confirm').send({ proposals: [{ sessionId: missed.id, startTime: proposal.startTime, endTime: proposal.endTime }] });
    expect(again.status).toBe(409);
  });

  it('refuses to plan with no syllabus and isolates plans between students', async () => {
    const empty = await createStudent();
    expect((await empty.agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(3), useAI: false })).status).toBe(422);

    const { agent } = await plannerStudent();
    const plan = (await agent.post('/api/planner/generate').send({ startDate: isoDay(1), endDate: isoDay(3), useAI: false })).body.data;
    expect((await empty.agent.get(`/api/planner/${plan.id}`)).status).toBe(404);
    expect((await empty.agent.post('/api/planner/approve').send({ planId: plan.id })).status).toBe(404);
    expect((await empty.agent.put(`/api/sessions/${plan.sessions[0].id}`).send({ title: 'x' })).status).toBe(404);
  });
});
