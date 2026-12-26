import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app, createStudent, prisma, request, resetDatabase } from './helpers.js';
import * as email from '../src/services/email.service.js';

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('registration', () => {
  it('creates an account with hashed password and default preferences', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Asha Kumar',
      email: 'Asha@Example.com',
      password: 'Secur3pass',
      confirmPassword: 'Secur3pass',
      educationLevel: 'UNDERGRADUATE',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('asha@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.user.onboardingCompleted).toBe(false);
    expect(res.headers['set-cookie'][0]).toMatch(/sm_token=.+HttpOnly/i);

    const stored = await prisma.user.findUnique({ where: { email: 'asha@example.com' } });
    expect(stored.passwordHash).not.toBe('Secur3pass');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await prisma.userPreference.count({ where: { userId: stored.id } })).toBe(1);
  });

  it('rejects duplicate emails, weak passwords and mismatched confirmation', async () => {
    const base = { fullName: 'Asha', email: 'asha@example.com', password: 'Secur3pass', confirmPassword: 'Secur3pass', educationLevel: 'SCHOOL' };
    expect((await request(app).post('/api/auth/register').send(base)).status).toBe(409);
    const weak = await request(app).post('/api/auth/register').send({ ...base, email: 'n@x.com', password: 'short', confirmPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    const mismatch = await request(app).post('/api/auth/register').send({ ...base, email: 'm@x.com', confirmPassword: 'Different1' });
    expect(mismatch.body.error.details[0].path).toBe('confirmPassword');
  });
});

describe('login / session', () => {
  it('signs in with valid credentials and rejects invalid ones with a generic error', async () => {
    const { email } = await createStudent();
    const good = await request(app).post('/api/auth/login').send({ email, password: 'Passw0rd!', remember: true });
    expect(good.status).toBe(200);
    expect(good.headers['set-cookie'][0]).toMatch(/Max-Age=/);

    const badPass = await request(app).post('/api/auth/login').send({ email, password: 'wrong-pass1' });
    const noUser = await request(app).post('/api/auth/login').send({ email: 'nobody@x.com', password: 'wrong-pass1' });
    expect(badPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(badPass.body.error.message).toBe(noUser.body.error.message);
  });

  it('protects routes and supports logout', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/subjects')).status).toBe(401);
    expect((await request(app).get('/api/subjects').set('Authorization', 'Bearer not-a-token')).body.error.code).toBe('INVALID_TOKEN');

    const { agent } = await createStudent();
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    await agent.post('/api/auth/logout');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('reports expired sessions distinctly', async () => {
    const jwt = await import('jsonwebtoken');
    const { user } = await createStudent();
    const token = jwt.default.sign({ sub: String(user.id), tv: 0 }, process.env.JWT_SECRET, { expiresIn: -10, issuer: 'studymate-ai' });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });
});

describe('password reset', () => {
  it('sends a reset link, resets the password once, and revokes old sessions', async () => {
    const spy = vi.spyOn(email, 'sendEmail');
    const { agent, email: address } = await createStudent();

    const res = await request(app).post('/api/auth/forgot-password').send({ email: address });
    expect(res.status).toBe(200);
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'ghost@x.com' });
    expect(unknown.body.message).toBe(res.body.message); // no account enumeration

    const sent = spy.mock.calls.find(([m]) => m.to === address)[0];
    const token = /token=([a-f0-9]+)/.exec(sent.text)[1];

    const reset = await request(app).post('/api/auth/reset-password').send({ token, password: 'NewPassw0rd', confirmPassword: 'NewPassw0rd' });
    expect(reset.status).toBe(200);
    expect((await agent.get('/api/auth/me')).body.error.code).toBe('TOKEN_REVOKED');
    expect((await request(app).post('/api/auth/login').send({ email: address, password: 'NewPassw0rd' })).status).toBe(200);

    const reuse = await request(app).post('/api/auth/reset-password').send({ token, password: 'Another1pass', confirmPassword: 'Another1pass' });
    expect(reuse.status).toBe(400);
    spy.mockRestore();
  });
});

describe('onboarding & settings', () => {
  it('completes onboarding with profile, preferences, subjects, chapters and exams', async () => {
    const { agent } = await createStudent();
    const exam = new Date(Date.now() + 20 * 86400000).toISOString();
    const res = await agent.post('/api/users/onboarding').send({
      profile: { fullName: 'Ravi', educationLevel: 'HIGHER_SECONDARY', institution: 'City School', academicYear: '2026', course: 'Grade 12' },
      preferences: { preferredStudyTime: 'MORNING', dailyStudyHours: 4, studyDays: [1, 2, 3, 4, 5], sessionDuration: 45, breakDuration: 10, dailyGoalMinutes: 180, weeklyGoalHours: 20 },
      subjects: [{ name: 'Physics', difficulty: 'HARD', priority: 'HIGH', chapters: [{ title: 'Optics', estimatedHours: 5 }] }],
      exams: [{ title: 'Board Physics', subjectName: 'Physics', examDate: exam }],
    });
    expect(res.status).toBe(200);
    const u = res.body.data.user;
    expect(u.onboardingCompleted).toBe(true);
    expect(u.preferences.studyWindowStart).toBe('08:00');
    expect(u.preferences.studyDays).toEqual([1, 2, 3, 4, 5]);
    const exams = (await agent.get('/api/exams')).body.data;
    expect(exams[0].subject.name).toBe('Physics');
  });

  it('changes password (keeping this device signed in) and deletes the account', async () => {
    const { agent, email: address } = await createStudent();
    const wrong = await agent.put('/api/users/password').send({ currentPassword: 'nope', newPassword: 'Fresh1pass', confirmPassword: 'Fresh1pass' });
    expect(wrong.status).toBe(400);
    const changed = await agent.put('/api/users/password').send({ currentPassword: 'Passw0rd!', newPassword: 'Fresh1pass', confirmPassword: 'Fresh1pass' });
    expect(changed.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(200);

    const del = await agent.delete('/api/users/account').send({ password: 'Fresh1pass', confirmation: 'DELETE' });
    expect(del.status).toBe(200);
    expect(await prisma.user.count({ where: { email: address } })).toBe(0);
  });

  it('saves preferences: merges notification toggles, validates the study window and stores the theme', async () => {
    const { agent } = await createStudent();
    const off = await agent.put('/api/users/preferences').send({ notificationPrefs: { PENDING_TASK: false } });
    expect(off.status).toBe(200);
    const prefs = off.body.data.user.preferences.notificationPrefs;
    expect(prefs.PENDING_TASK).toBe(false);
    expect(prefs.UPCOMING_EXAM).toBe(true); // other toggles are kept

    const tooShort = await agent.put('/api/users/preferences').send({ studyWindowStart: '20:00', studyWindowEnd: '20:10' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.details[0].path).toBe('studyWindowEnd');

    const theme = await agent.put('/api/users/preferences').send({ theme: 'DARK', studyDays: [6, 1, 1, 3] });
    expect(theme.body.data.user.preferences.theme).toBe('DARK');
    expect(theme.body.data.user.preferences.studyDays).toEqual([1, 3, 6]);
    expect((await agent.get('/api/auth/me')).body.data.user.preferences.theme).toBe('DARK');
  });

  it('health check reports service status without exposing configuration values', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['ai', 'database', 'email', 'status']);
    expect(['configured', 'not-configured']).toContain(res.body.data.email);
    expect(JSON.stringify(res.body)).not.toMatch(/key|secret|password|smtp/i);
  });
});
