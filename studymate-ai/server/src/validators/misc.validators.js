import { z } from 'zod';
import { dateInput, idSchema, optionalText } from './common.js';

// ── Focus ──
export const focusStart = z.object({
  type: z.enum(['FOCUS', 'SHORT_BREAK', 'LONG_BREAK']).default('FOCUS'),
  plannedMinutes: z.coerce.number().int().min(1).max(180),
  studySessionId: idSchema.nullable().optional(),
  subjectId: idSchema.nullable().optional(),
  label: optionalText(191),
});
export const focusComplete = z.object({
  focusSessionId: idSchema,
  completed: z.boolean().default(true),
  actualMinutes: z.coerce.number().int().min(0).max(240).optional(),
  completeStudySession: z.boolean().optional(),
});
export const focusHistoryQuery = z.object({
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

// ── Goals ──
const goalType = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'SEMESTER', 'EXAM', 'LEARNING']);
const goalMetric = z.enum(['STUDY_HOURS', 'SESSIONS_COMPLETED', 'TOPICS_COMPLETED', 'QUIZ_SCORE', 'FOCUS_SESSIONS', 'CUSTOM']);

const goalFields = {
  title: z.string().trim().min(1, 'Title is required').max(191),
  description: optionalText(2000),
  type: goalType,
  metric: goalMetric.default('CUSTOM'),
  targetValue: z.coerce.number().positive('Target must be greater than 0').max(100000),
  currentValue: z.coerce.number().min(0).max(100000).optional(),
  unit: optionalText(30),
  startDate: dateInput,
  deadline: dateInput,
  subjectId: idSchema.nullable().optional(),
  examId: idSchema.nullable().optional(),
};
const deadlineAfterStart = (d) => !d.startDate || !d.deadline || d.deadline >= d.startDate;
const quizTarget = (d) => d.metric !== 'QUIZ_SCORE' || !d.targetValue || d.targetValue <= 100;

export const goalCreate = z
  .object(goalFields)
  .refine(deadlineAfterStart, { message: 'Deadline must be after the start date', path: ['deadline'] })
  .refine(quizTarget, { message: 'Quiz score targets are percentages (max 100)', path: ['targetValue'] });
export const goalUpdate = z
  .object({ ...goalFields, type: goalType.optional(), title: goalFields.title.optional(), targetValue: goalFields.targetValue.optional(), startDate: dateInput.optional(), deadline: dateInput.optional(), status: z.enum(['ACTIVE', 'COMPLETED', 'ARCHIVED']).optional() })
  .partial()
  .refine(deadlineAfterStart, { message: 'Deadline must be after the start date', path: ['deadline'] })
  .refine(quizTarget, { message: 'Quiz score targets are percentages (max 100)', path: ['targetValue'] });
export const goalQuery = z.object({
  status: z.enum(['ACTIVE', 'COMPLETED', 'EXPIRED', 'ARCHIVED']).optional(),
  type: goalType.optional(),
});

// ── Notifications ──
export const notificationQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  type: z.string().max(40).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

// ── Search ──
export const searchQuery = z.object({ q: z.string().trim().min(2, 'Type at least 2 characters').max(100) });
