import { z } from 'zod';
import { idSchema } from './common.js';

export const questionType = z.enum(['MCQ', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER']);

export const generateQuizSchema = z
  .object({
    subjectId: idSchema.optional(),
    chapterId: idSchema.optional(),
    topicId: idSchema.optional(),
    documentId: idSchema.optional(),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD', 'MIXED']).default('MEDIUM'),
    count: z.coerce.number().int().min(3, 'At least 3 questions').max(30, 'At most 30 questions').default(10),
    durationMinutes: z.coerce.number().int().min(1).max(180).default(15),
    types: z.array(questionType).min(1, 'Pick at least one question type').max(4).default(['MCQ']),
  })
  .refine((d) => d.subjectId || d.documentId, { message: 'Choose a subject or a document', path: ['subjectId'] })
  .refine((d) => !d.chapterId || d.subjectId, { message: 'Choose the subject for this chapter', path: ['chapterId'] })
  .refine((d) => !d.topicId || d.subjectId, { message: 'Choose the subject for this topic', path: ['topicId'] })
  .transform((d) => ({ ...d, types: [...new Set(d.types)] }));

export const submitSchema = z.object({
  attemptId: idSchema,
  answers: z
    .array(z.object({ questionId: idSchema, answer: z.union([z.string().max(5000), z.null()]) }))
    .max(100),
});

export const resultsQuery = z.object({ attemptId: idSchema.optional() });

export const quizListQuery = z.object({
  subjectId: idSchema.optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

export const attemptParams = z.object({ attemptId: idSchema });
