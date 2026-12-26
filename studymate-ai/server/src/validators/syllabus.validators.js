import { z } from 'zod';
import { dateInput, difficulty, hexColor, idSchema, optionalText, priority, progressStatus } from './common.js';

export const subjectCreate = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(120),
  description: optionalText(2000),
  color: hexColor.optional(),
  difficulty: difficulty.optional(),
  priority: priority.optional(),
  targetDate: dateInput.nullable().optional(),
});
export const subjectUpdate = subjectCreate.partial();

export const chapterCreate = z.object({
  subjectId: idSchema,
  title: z.string().trim().min(1, 'Chapter title is required').max(191),
  description: optionalText(2000),
  orderIndex: z.coerce.number().int().min(0).optional(),
  estimatedHours: z.coerce.number().min(0.25).max(500).optional(),
  difficulty: difficulty.optional(),
  status: progressStatus.optional(),
});
export const chapterUpdate = chapterCreate.omit({ subjectId: true }).partial();
export const chapterQuery = z.object({ subjectId: idSchema.optional() });

const resource = z.object({
  title: z.string().trim().min(1).max(120),
  url: z.url('Enter a valid URL').max(500),
});

export const topicCreate = z.object({
  chapterId: idSchema,
  title: z.string().trim().min(1, 'Topic title is required').max(191),
  notes: optionalText(5000),
  orderIndex: z.coerce.number().int().min(0).optional(),
  difficulty: difficulty.optional(),
  status: progressStatus.optional(),
  mastery: z.coerce.number().int().min(0).max(100).optional(),
  estimatedMinutes: z.coerce.number().int().min(5).max(6000).nullable().optional(),
  resources: z.array(resource).max(20).optional(),
});
export const topicUpdate = topicCreate.omit({ chapterId: true }).partial();
export const topicQuery = z.object({
  chapterId: idSchema.optional(),
  subjectId: idSchema.optional(),
  status: progressStatus.optional(),
});

export const examCreate = z.object({
  title: z.string().trim().min(1, 'Exam name is required').max(191),
  subjectId: idSchema.nullable().optional(),
  examDate: dateInput,
  location: optionalText(191),
  notes: optionalText(2000),
  targetScore: z.coerce.number().min(0).max(100).nullable().optional(),
});
export const examUpdate = examCreate.partial();
export const examQuery = z.object({
  subjectId: idSchema.optional(),
  upcoming: z.enum(['true', 'false']).optional(),
});

// AI syllabus analyzer → import reviewed structure
const importTopic = z.object({
  title: z.string().trim().min(1).max(191),
  difficulty: difficulty.optional(),
  subtopics: z.array(z.string().trim().max(191)).max(30).optional(),
});
const importChapter = z.object({
  title: z.string().trim().min(1).max(191),
  estimatedHours: z.coerce.number().min(0.25).max(500).optional(),
  difficulty: difficulty.optional(),
  topics: z.array(importTopic).max(200).default([]),
});
export const syllabusImport = z.object({
  subjects: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        priority: priority.optional(),
        difficulty: difficulty.optional(),
        chapters: z.array(importChapter).max(200).default([]),
      })
    )
    .min(1, 'Select at least one subject to import')
    .max(30),
});
