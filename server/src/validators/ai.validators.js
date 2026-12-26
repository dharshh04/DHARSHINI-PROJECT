import { z } from 'zod';
import { difficulty, idSchema } from './common.js';

export const chatMode = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXAM_PREP', 'PRACTICE', 'CODING', 'REVISION']);

export const chatSchema = z.object({
  conversationId: idSchema.optional(),
  message: z.string().trim().min(1, 'Type a message').max(6000, 'Message is too long (max 6000 characters)'),
  mode: chatMode.optional(),
  subjectId: idSchema.nullable().optional(),
  topicId: idSchema.nullable().optional(),
  difficulty: difficulty.nullable().optional(),
});

export const conversationUpdate = z.object({
  title: z.string().trim().min(1).max(191).optional(),
  mode: chatMode.optional(),
  subjectId: idSchema.nullable().optional(),
  topicId: idSchema.nullable().optional(),
  difficulty: difficulty.nullable().optional(),
});

export const conversationQuery = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

export const explainSchema = z
  .object({
    topicId: idSchema.optional(),
    concept: z.string().trim().min(2).max(300).optional(),
    mode: chatMode.default('INTERMEDIATE'),
  })
  .refine((d) => d.topicId || d.concept, { message: 'Provide a topic or a concept to explain', path: ['concept'] });

export const noteTypeEnum = z.enum([
  'SHORT_SUMMARY',
  'DETAILED_SUMMARY',
  'CHAPTER_SUMMARY',
  'EXAM_NOTES',
  'BEGINNER_EXPLANATION',
  'KEY_POINTS',
  'KEY_DEFINITIONS',
  'IMPORTANT_QUESTIONS',
  'FLASHCARDS',
]);

export const summarizeSchema = z.object({ documentId: idSchema, type: noteTypeEnum, regenerate: z.boolean().optional() });

export const recommendQuery = z.object({ refresh: z.enum(['true', 'false']).optional() });
