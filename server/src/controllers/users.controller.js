import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ok } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { clearAuthCookie, setAuthCookie, signToken } from '../utils/jwt.js';
import * as authService from '../services/auth.service.js';
import { STUDY_WINDOWS, defaultPreferences, getUserWithPreferences } from '../services/user.service.js';
import { SUBJECT_COLORS } from './subjects.controller.js';

export async function getProfile(req, res) {
  return ok(res, { user: await getUserWithPreferences(req.user.id) });
}

export async function updateProfile(req, res) {
  await prisma.user.update({ where: { id: req.user.id }, data: req.valid.body });
  return ok(res, { user: await getUserWithPreferences(req.user.id) }, { message: 'Profile updated' });
}

/** Choosing a preferred study time fills in its default window unless one is given. */
function withWindow(prefs) {
  const next = { ...prefs };
  if (next.preferredStudyTime && !next.studyWindowStart && !next.studyWindowEnd) {
    [next.studyWindowStart, next.studyWindowEnd] = STUDY_WINDOWS[next.preferredStudyTime];
  }
  return next;
}

export async function updatePreferences(req, res) {
  const data = withWindow(req.valid.body);
  if (data.notificationPrefs) {
    // Merge per-type toggles so updating one type keeps the others.
    const current = await prisma.userPreference.findUnique({ where: { userId: req.user.id }, select: { notificationPrefs: true } });
    data.notificationPrefs = { ...(current?.notificationPrefs ?? defaultPreferences().notificationPrefs), ...data.notificationPrefs };
  }
  await prisma.userPreference.upsert({
    where: { userId: req.user.id },
    update: data,
    create: { ...defaultPreferences(), ...data, userId: req.user.id },
  });
  return ok(res, { user: await getUserWithPreferences(req.user.id) }, { message: 'Preferences saved' });
}

export async function changePassword(req, res) {
  const user = await authService.changePassword(req.user.id, req.valid.body);
  // tokenVersion was incremented: issue a fresh token so this device stays signed in.
  setAuthCookie(res, signToken(user));
  return ok(res, null, { message: 'Password changed. Other devices have been signed out.' });
}

export async function deleteAccount(req, res) {
  if (!(await authService.verifyPassword(req.user.id, req.valid.body.password))) {
    throw ApiError.badRequest('Password is incorrect');
  }
  await prisma.user.delete({ where: { id: req.user.id } });
  await fs.rm(path.resolve(env.UPLOAD_DIR, String(req.user.id)), { recursive: true, force: true });
  clearAuthCookie(res);
  return ok(res, null, { message: 'Your account and all associated data have been deleted.' });
}

export async function completeOnboarding(req, res) {
  const userId = req.user.id;
  const { profile, preferences, subjects, exams } = req.valid.body;
  const prefs = withWindow(preferences);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { ...profile, onboardingCompleted: true } });
    await tx.userPreference.upsert({
      where: { userId },
      update: prefs,
      create: { ...defaultPreferences(), ...prefs, userId },
    });

    const existing = await tx.subject.findMany({ where: { userId }, select: { id: true, name: true } });
    const byName = new Map(existing.map((s) => [s.name.toLowerCase(), s.id]));

    for (const [i, s] of subjects.entries()) {
      let subjectId = byName.get(s.name.toLowerCase());
      if (!subjectId) {
        const subject = await tx.subject.create({
          data: {
            userId,
            name: s.name,
            difficulty: s.difficulty,
            priority: s.priority,
            color: s.color ?? SUBJECT_COLORS[(existing.length + i) % SUBJECT_COLORS.length],
          },
        });
        subjectId = subject.id;
        byName.set(s.name.toLowerCase(), subjectId);
      }
      if (s.chapters.length) {
        const offset = await tx.chapter.count({ where: { subjectId } });
        await tx.chapter.createMany({
          data: s.chapters.map((c, idx) => ({
            userId,
            subjectId,
            title: c.title,
            estimatedHours: c.estimatedHours ?? 2,
            difficulty: s.difficulty,
            orderIndex: offset + idx,
          })),
        });
      }
    }

    if (exams.length) {
      await tx.exam.createMany({
        data: exams.map((e) => ({
          userId,
          title: e.title,
          examDate: e.examDate,
          subjectId: e.subjectName ? byName.get(e.subjectName.toLowerCase()) ?? null : null,
        })),
      });
    }
  });

  return ok(res, { user: await getUserWithPreferences(userId) }, { message: 'Onboarding complete' });
}
