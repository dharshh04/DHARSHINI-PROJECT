import { z } from 'zod';
import { idSchema } from './common.js';

const card = z.object({
  front: z.string().trim().min(1, 'Front is required').max(2000),
  back: z.string().trim().min(1, 'Back is required').max(4000),
  subjectId: idSchema.nullable().optional(),
  topicId: idSchema.nullable().optional(),
  documentId: idSchema.nullable().optional(),
  source: z.enum(['MANUAL', 'AI_TOPIC', 'AI_DOCUMENT', 'QUIZ']).optional(),
});

/** Accepts a single card or { cards: [...] } for bulk saves (e.g. AI-generated decks). */
export const cardCreate = z.union([card, z.object({ cards: z.array(card).min(1).max(100) })]);
export const cardUpdate = card.omit({ source: true }).partial();

export const reviewSchema = z.object({ cardId: idSchema, rating: z.enum(['AGAIN', 'HARD', 'GOOD', 'EASY']) });
export const topicReviewSchema = z.object({ rating: z.enum(['AGAIN', 'HARD', 'GOOD', 'EASY']) });

export const cardQuery = z.object({
  subjectId: idSchema.optional(),
  topicId: idSchema.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

export const dueQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).optional(), subjectId: idSchema.optional() });

export const generateCardsSchema = z
  .object({ topicId: idSchema.optional(), subjectId: idSchema.optional(), count: z.coerce.number().int().min(3).max(30).default(10) })
  .refine((d) => d.topicId || d.subjectId, { message: 'Choose a subject or topic', path: ['topicId'] });
