import { z } from 'zod';
import { DateTime } from 'luxon';
import { dateInput, idSchema, optionalText } from './common.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const generateSchema = z
  .object({
    title: z.string().trim().max(191).optional(),
    startDate: isoDate,
    endDate: isoDate,
    subjectIds: z.array(idSchema).max(50).optional(),
    useAI: z.boolean().default(true),
    replaceActivePlan: z.boolean().default(true),
    includeRevision: z.boolean().default(true),
    includePractice: z.boolean().default(true),
    includeBreaks: z.boolean().default(true),
  })
  .superRefine((d, ctx) => {
    const start = DateTime.fromISO(d.startDate);
    const end = DateTime.fromISO(d.endDate);
    if (!start.isValid || !end.isValid) return ctx.addIssue({ code: 'custom', message: 'Invalid date', path: ['startDate'] });
    if (end < start) ctx.addIssue({ code: 'custom', message: 'End date must be on or after the start date', path: ['endDate'] });
    if (end.diff(start, 'days').days > 120) ctx.addIssue({ code: 'custom', message: 'Plans can cover at most 120 days', path: ['endDate'] });
    if (start < DateTime.now().minus({ days: 1 }).startOf('day')) {
      ctx.addIssue({ code: 'custom', message: 'Start date cannot be in the past', path: ['startDate'] });
    }
  });

export const approveSchema = z.object({ planId: idSchema });

export const rescheduleSchema = z.object({ sessionIds: z.array(idSchema).max(100).optional() });

export const confirmRescheduleSchema = z.object({
  proposals: z
    .array(z.object({ sessionId: idSchema, startTime: dateInput, endTime: dateInput }))
    .min(1, 'Select at least one suggestion')
    .max(100),
});

const sessionType = z.enum(['LEARNING', 'REVISION', 'PRACTICE', 'BREAK']);

const sessionFields = {
  title: z.string().trim().min(1).max(191),
  type: sessionType.default('LEARNING'),
  subjectId: idSchema.nullable().optional(),
  chapterId: idSchema.nullable().optional(),
  topicId: idSchema.nullable().optional(),
  startTime: dateInput,
  endTime: dateInput,
  notes: optionalText(2000),
};

const timesValid = (d) => !d.startTime || !d.endTime || d.endTime > d.startTime;
const durationValid = (d) => !d.startTime || !d.endTime || (d.endTime - d.startTime) / 60000 <= 480;

export const sessionCreate = z
  .object(sessionFields)
  .refine(timesValid, { message: 'End time must be after start time', path: ['endTime'] })
  .refine(durationValid, { message: 'A session can be at most 8 hours long', path: ['endTime'] });

export const sessionUpdate = z
  .object({ ...sessionFields, type: sessionType.optional(), title: sessionFields.title.optional(), startTime: dateInput.optional(), endTime: dateInput.optional() })
  .refine(timesValid, { message: 'End time must be after start time', path: ['endTime'] })
  .refine(durationValid, { message: 'A session can be at most 8 hours long', path: ['endTime'] });

export const sessionQuery = z.object({
  from: dateInput.optional(),
  to: dateInput.optional(),
  planId: idSchema.optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'INCOMPLETE', 'MISSED']).optional(),
  type: sessionType.optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export const completeSchema = z.object({
  actualMinutes: z.coerce.number().int().min(1).max(600).optional(),
  markTopicCompleted: z.boolean().optional(),
  notes: optionalText(2000),
});

export const incompleteSchema = z.object({
  actualMinutes: z.coerce.number().int().min(0).max(600).optional(),
  notes: optionalText(2000),
});
