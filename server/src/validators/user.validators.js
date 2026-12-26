import { z } from 'zod';
import { dateInput, difficulty, educationLevel, hexColor, optionalText, password, priority, studyTimePreference, timeOfDay } from './common.js';

const timeZone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone');

const NOTIFICATION_KEYS = ['STUDY_REMINDER', 'UPCOMING_EXAM', 'PENDING_TASK', 'REVISION_REMINDER', 'GOAL_DEADLINE', 'MISSED_SESSION', 'TIMETABLE_UPDATE'];

export const profileUpdate = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  educationLevel: educationLevel.optional(),
  institution: optionalText(191),
  academicYear: optionalText(50),
  course: optionalText(120),
});

const minutesOfDay = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const preferencesBase = z.object({
  preferredStudyTime: studyTimePreference.optional(),
  studyWindowStart: timeOfDay.optional(),
  studyWindowEnd: timeOfDay.optional(),
  dailyStudyHours: z.coerce.number().min(0.5).max(16).optional(),
  studyDays: z.array(z.number().int().min(1).max(7)).min(1, 'Pick at least one study day').max(7).optional(),
  sessionDuration: z.coerce.number().int().min(15).max(180).optional(),
  breakDuration: z.coerce.number().int().min(0).max(60).optional(),
  dailyGoalMinutes: z.coerce.number().int().min(10).max(960).optional(),
  weeklyGoalHours: z.coerce.number().min(1).max(112).optional(),
  examGoals: optionalText(2000),
  focusDuration: z.coerce.number().int().min(5).max(120).optional(),
  shortBreakDuration: z.coerce.number().int().min(1).max(30).optional(),
  longBreakDuration: z.coerce.number().int().min(5).max(60).optional(),
  dailyFocusGoal: z.coerce.number().int().min(1).max(20).optional(),
  language: z.string().min(2).max(10).optional(),
  timeZone: timeZone.optional(),
  theme: z.enum(['LIGHT', 'DARK', 'SYSTEM']).optional(),
  emailNotifications: z.boolean().optional(),
  notificationPrefs: z.partialRecord(z.enum(NOTIFICATION_KEYS), z.boolean()).optional(),
});

export const preferencesUpdate = preferencesBase
  .refine((p) => !p.studyWindowStart || !p.studyWindowEnd || minutesOfDay(p.studyWindowEnd) - minutesOfDay(p.studyWindowStart) >= 30, {
    message: 'Study window must be at least 30 minutes long',
    path: ['studyWindowEnd'],
  })
  .transform((p) => (p.studyDays ? { ...p, studyDays: [...new Set(p.studyDays)].sort() } : p));

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: password,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: 'New password must be different', path: ['newPassword'] });

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm'),
  confirmation: z.literal('DELETE', { error: 'Type DELETE to confirm' }),
});

export const onboardingSchema = z.object({
  profile: profileUpdate.extend({ fullName: z.string().trim().min(2).max(120), educationLevel }),
  preferences: preferencesUpdate,
  subjects: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        difficulty: difficulty.default('MEDIUM'),
        priority: priority.default('MEDIUM'),
        color: hexColor.optional(),
        chapters: z
          .array(z.object({ title: z.string().trim().min(1).max(191), estimatedHours: z.coerce.number().min(0.25).max(500).optional() }))
          .max(100)
          .default([]),
      })
    )
    .max(30)
    .default([]),
  exams: z
    .array(z.object({ title: z.string().trim().min(1).max(191), subjectName: z.string().trim().max(120).optional().nullable(), examDate: dateInput }))
    .max(30)
    .default([]),
});
