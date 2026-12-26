import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';

let counter = 0;

/** Register a fresh student and return a cookie-carrying supertest agent. */
export async function createStudent(overrides = {}) {
  counter += 1;
  const email = overrides.email ?? `student${Date.now()}${counter}@test.local`;
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    fullName: overrides.fullName ?? `Student ${counter}`,
    email,
    password: 'Passw0rd!',
    confirmPassword: 'Passw0rd!',
    educationLevel: 'UNDERGRADUATE',
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.data.user, email, password: 'Passw0rd!' };
}

/** Create a subject → chapter → topics structure for a student. */
export async function seedSyllabus(agent, { subject = 'Mathematics', chapters = [['Calculus', ['Limits', 'Derivatives']]] } = {}) {
  const s = (await agent.post('/api/subjects').send({ name: subject, difficulty: 'HARD', priority: 'HIGH' })).body.data;
  const created = [];
  for (const [title, topics] of chapters) {
    const c = (await agent.post('/api/chapters').send({ subjectId: s.id, title, estimatedHours: 3 })).body.data;
    const ts = [];
    for (const t of topics) ts.push((await agent.post('/api/topics').send({ chapterId: c.id, title: t })).body.data);
    created.push({ chapter: c, topics: ts });
  }
  return { subject: s, chapters: created };
}

export async function resetDatabase() {
  // Deleting users cascades to every user-owned table.
  await prisma.aiUsageLog.deleteMany();
  await prisma.user.deleteMany();
}

export { app, prisma, request };
