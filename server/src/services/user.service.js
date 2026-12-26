import { prisma } from '../config/prisma.js';

export const NOTIFICATION_TYPES = [
  'STUDY_REMINDER',
  'UPCOMING_EXAM',
  'PENDING_TASK',
  'REVISION_REMINDER',
  'GOAL_DEADLINE',
  'MISSED_SESSION',
  'TIMETABLE_UPDATE',
];

/** Default study window for each preferred study time. */
export const STUDY_WINDOWS = {
  EARLY_MORNING: ['05:00', '08:00'],
  MORNING: ['08:00', '12:00'],
  AFTERNOON: ['13:00', '17:00'],
  EVENING: ['17:00', '21:00'],
  NIGHT: ['20:00', '23:30'],
  FLEXIBLE: ['09:00', '21:00'],
};

export function defaultPreferences(overrides = {}) {
  return {
    studyDays: [1, 2, 3, 4, 5, 6],
    notificationPrefs: Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t, true])),
    ...overrides,
  };
}

const PUBLIC_USER_SELECT = {
  id: true,
  fullName: true,
  email: true,
  educationLevel: true,
  institution: true,
  academicYear: true,
  course: true,
  onboardingCompleted: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
};

export function toPublicUser(user) {
  if (!user) return null;
  // eslint-disable-next-line no-unused-vars
  const { passwordHash, tokenVersion, resetTokenHash, resetTokenExpiresAt, ...rest } = user;
  return rest;
}

export async function getUserWithPreferences(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...PUBLIC_USER_SELECT, preferences: true },
  });
  if (user && !user.preferences) {
    // Self-heal accounts created before preferences existed.
    user.preferences = await prisma.userPreference.create({ data: { userId, ...defaultPreferences() } });
  }
  return user;
}

export async function getPreferences(userId) {
  const prefs = await prisma.userPreference.findUnique({ where: { userId } });
  return prefs ?? prisma.userPreference.create({ data: { userId, ...defaultPreferences() } });
}
