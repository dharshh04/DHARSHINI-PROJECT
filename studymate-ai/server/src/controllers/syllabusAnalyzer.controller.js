import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ok } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertFileSignature } from '../middleware/upload.js';
import { extractFromBuffer } from '../services/document.service.js';
import { generateJson } from '../services/groq.service.js';
import { aiSyllabusSchema, cleanSyllabusText, describeKnown, keepGrounded, mergeUnits, splitIntoParts, syllabusPrompt } from '../services/syllabus.service.js';
import { SUBJECT_COLORS } from './subjects.controller.js';

/** Upload a syllabus, extract its structure with AI and return it for review. Nothing is saved. */
export async function analyze(req, res) {
  if (!req.file) throw ApiError.badRequest('Choose a syllabus file to analyse');
  const ext = assertFileSignature(req.file);
  const { text, pages } = await extractFromBuffer(req.file.buffer, ext);
  if (text.length < 40) throw ApiError.unprocessable('No readable text was found in this file. Scanned PDFs need OCR first.');

  // PDFs come page by page, so repeated page headers and footers can be told apart from content.
  const cleaned = cleanSyllabusText(pages ?? text);
  const parts = splitIntoParts(cleaned, env.AI_MAX_INPUT_CHARS);
  const planned = parts.slice(0, MAX_PARTS);
  const started = Date.now();
  const units = [];
  const subjectInfo = [];
  const suggestions = [];
  let analysed = 0;
  let stopReason = null;

  for (const [i, material] of planned.entries()) {
    const run = () =>
      generateJson({
        userId: req.user.id,
        feature: 'syllabus.analyze',
        schema: aiSyllabusSchema,
        maxTokens: 3000,
        ...syllabusPrompt(material, { part: i + 1, parts: planned.length, known: describeKnown(units) }),
      });
    let result;
    try {
      result = await withRateLimitWait(run, started);
    } catch (err) {
      // The first part has to succeed; after that, return what was found and say what is missing.
      if (i === 0) throw err;
      stopReason = err.code === 'AI_RATE_LIMITED' ? 'rate' : 'error';
      break;
    }
    units.push(...result.units);
    subjectInfo.push(...result.subjects);
    suggestions.push(...result.suggestions);
    analysed += 1;
    if (i + 1 < planned.length && Date.now() - started > ANALYZE_DEADLINE_MS) {
      stopReason = 'time';
      break;
    }
  }

  // Mark what already exists so the review screen can show "new" vs "already in your syllabus".
  const existing = await prisma.subject.findMany({
    where: { userId: req.user.id },
    select: { name: true, chapters: { select: { title: true, topics: { select: { title: true } } } } },
  });
  const key = (s) => s.trim().toLowerCase();
  const subjectMap = new Map(existing.map((s) => [key(s.name), s]));

  if (units.length === 0) {
    throw ApiError.unprocessable('No units or topics were found in this file. Check that it is a syllabus or course outline, or add the subjects manually.');
  }

  // Keep only topics that come from the syllabus text (the model sometimes fills in units the syllabus only names).
  const grounded = keepGrounded(units, cleaned);
  const subjects = mergeUnits(grounded.units, subjectInfo).map((s) => {
    const ex = subjectMap.get(key(s.name));
    const exChapters = new Map((ex?.chapters ?? []).map((c) => [key(c.title), c]));
    return {
      ...s,
      exists: Boolean(ex),
      chapters: s.chapters.map((c) => {
        const exC = exChapters.get(key(c.title));
        const exTopics = new Set((exC?.topics ?? []).map((t) => key(t.title)));
        return { ...c, exists: Boolean(exC), topics: c.topics.map((t) => ({ ...t, exists: exTopics.has(key(t.title)) })) };
      }),
    };
  });

  const complete = analysed === parts.length;
  const coverageNote = complete
    ? null
    : stopReason === 'rate'
      ? `The AI service's rate limit was reached, so only ${analysed} of ${parts.length} parts of this syllabus were read. Check for missing units, or analyse the rest again in a minute.`
      : stopReason === 'error'
        ? `Part ${analysed + 1} of ${parts.length} could not be read by the AI, so later units may be missing. Check for missing units and add them manually or try again.`
        : `This syllabus is long, so only the first ${analysed} of ${parts.length} parts were read. Check for missing units and add them manually.`;

  return ok(res, {
    subjects,
    suggestions: [...new Set(suggestions)].slice(0, 5),
    truncated: !complete,
    coverage: { parts: parts.length, analysed },
    coverageNote,
    removedItems: grounded.removed,
    sourceName: req.file.originalname,
  });
}

/** Longest the analyzer keeps starting new AI requests, well inside the client's 180 s timeout. */
const ANALYZE_DEADLINE_MS = 120_000;
const MAX_PARTS = 4;

const RATE_LIMIT_RETRIES = 3;

/**
 * On the AI provider's per-minute token limit, wait as long as it asks and try again, while
 * there is time left. The limit is a rolling window, so one wait is not always enough.
 */
async function withRateLimitWait(fn, started) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      const wait = err.retryAfterMs;
      if (err.code !== 'AI_RATE_LIMITED' || !wait || attempt >= RATE_LIMIT_RETRIES || Date.now() - started + wait > ANALYZE_DEADLINE_MS) throw err;
      await new Promise((resolve) => setTimeout(resolve, wait + 500));
    }
  }
}

/** Import a reviewed structure. Existing subjects/chapters/topics are never modified or removed. */
export async function importStructure(req, res) {
  const userId = req.user.id;
  const counts = { subjects: 0, chapters: 0, topics: 0, skipped: 0 };
  const key = (s) => s.trim().toLowerCase();

  await prisma.$transaction(
    async (tx) => {
      const subjects = await tx.subject.findMany({ where: { userId }, include: { chapters: { include: { topics: { select: { title: true } } } } } });
      const byName = new Map(subjects.map((s) => [key(s.name), s]));

      for (const s of req.valid.body.subjects) {
        let subject = byName.get(key(s.name));
        if (!subject) {
          subject = await tx.subject.create({
            data: {
              userId,
              name: s.name,
              priority: s.priority ?? 'MEDIUM',
              difficulty: s.difficulty ?? 'MEDIUM',
              color: SUBJECT_COLORS[(subjects.length + counts.subjects) % SUBJECT_COLORS.length],
            },
          });
          subject.chapters = [];
          counts.subjects += 1;
        } else {
          counts.skipped += 1;
        }
        const chapters = new Map(subject.chapters.map((c) => [key(c.title), c]));

        for (const c of s.chapters) {
          let chapter = chapters.get(key(c.title));
          if (!chapter) {
            chapter = await tx.chapter.create({
              data: {
                userId,
                subjectId: subject.id,
                title: c.title,
                estimatedHours: c.estimatedHours ?? 2,
                difficulty: c.difficulty ?? 'MEDIUM',
                orderIndex: chapters.size,
              },
            });
            chapter.topics = [];
            chapters.set(key(c.title), chapter);
            counts.chapters += 1;
          }
          const topics = new Set(chapter.topics.map((t) => key(t.title)));
          const fresh = c.topics.filter((t) => !topics.has(key(t.title)));
          counts.skipped += c.topics.length - fresh.length;
          if (fresh.length) {
            await tx.topic.createMany({
              data: fresh.map((t, i) => ({
                userId,
                subjectId: subject.id,
                chapterId: chapter.id,
                title: t.title,
                difficulty: t.difficulty ?? 'MEDIUM',
                orderIndex: topics.size + i,
                notes: t.subtopics?.length ? `Subtopics:\n${t.subtopics.map((x) => `- ${x}`).join('\n')}` : null,
              })),
            });
            counts.topics += fresh.length;
          }
        }
      }
    },
    { timeout: 20_000 }
  );

  return ok(res, counts, {
    message: `Imported ${counts.subjects} subject(s), ${counts.chapters} chapter(s) and ${counts.topics} topic(s). Existing items were left unchanged.`,
  });
}
