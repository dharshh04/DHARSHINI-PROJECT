import { z } from 'zod';

export const idSchema = z.coerce.number().int().positive();
export const idParams = z.object({ id: idSchema });

export const difficulty = z.enum(['EASY', 'MEDIUM', 'HARD']);
export const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const progressStatus = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NEEDS_REVISION']);
export const educationLevel = z.enum([
  'SCHOOL',
  'HIGHER_SECONDARY',
  'UNDERGRADUATE',
  'POSTGRADUATE',
  'DOCTORATE',
  'COMPETITIVE_EXAM',
  'SELF_LEARNER',
  'OTHER',
]);
export const studyTimePreference = z.enum(['EARLY_MORNING', 'MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'FLEXIBLE']);

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #6366F1');
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24-hour) format');

/** Accepts ISO date or datetime strings and returns a Date. */
export const dateInput = z
  .union([z.string().min(1), z.date()])
  .transform((v, ctx) => {
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'Invalid date' });
      return z.NEVER;
    }
    return d;
  });

/** Optional text that turns "" into null so clearing a field works. */
export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

export const optionalId = z
  .union([idSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const paginationQuery = z.object({
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});
