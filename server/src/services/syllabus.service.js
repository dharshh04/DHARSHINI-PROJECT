/**
 * Syllabus analysis helpers: text clean-up, splitting long syllabi into parts that fit one AI
 * request, the AI reply schema and prompt, and merging the parts back into one structure.
 */
import { z } from 'zod';
import { normalizeText } from '../utils/text.js';

const level = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.enum(['EASY', 'MEDIUM', 'HARD', 'LOW', 'HIGH']))
  .catch('MEDIUM');
/** Over-long titles are shortened rather than failing the whole reply. */
const title = (max) => z.string().trim().min(1).transform((s) => s.slice(0, max));

/** Empty strings and nulls in a list are skipped rather than failing the whole reply. */
const withoutBlanks = (schema) => z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => x != null && !(typeof x === 'string' && !x.trim())) : v), schema);

const topicItem = z.union([
  title(191).transform((t) => ({ title: t, subtopics: [] })),
  z.object({
    title: title(191),
    subtopics: withoutBlanks(z.array(z.string().trim().transform((s) => s.slice(0, 191))).max(30)).catch([]).default([]),
  }),
]);

/**
 * The AI returns one flat row per unit instead of a deeply nested tree: models keep the
 * brackets balanced far more reliably, and plain-string topics use fewer tokens.
 */
export const aiSyllabusSchema = z.object({
  subjects: z.array(z.object({ name: title(120), priority: level, difficulty: level })).max(30).catch([]).default([]),
  units: z
    .array(
      z.object({
        subject: title(120),
        chapter: title(191),
        hours: z.coerce.number().min(0.25).max(500).catch(2),
        difficulty: level,
        topics: withoutBlanks(z.array(topicItem).max(200)).default([]),
      })
    )
    // A part can hold no units (only a reading list, say); the controller rejects a syllabus with none at all.
    .max(300),
  suggestions: z.array(z.string().max(400)).max(10).catch([]).default([]),
});

export function syllabusPrompt(material, { part = 1, parts = 1, known = '' } = {}) {
  const partNote =
    parts > 1
      ? `\nThis is part ${part} of ${parts} of one syllabus document.${known ? ` Earlier parts contained: ${known}. When this part continues one of those subjects or units, use exactly the same name.` : ''}`
      : '';
  return {
    system:
      'You extract the structure of an academic syllabus. Use only subjects, units or chapters, and topics that appear in the text, in the syllabus wording. Never invent or summarise content, and never group topics under a heading the syllabus does not have. ' +
      'Ignore course objectives, learning outcomes, assessment schemes, practical guidelines, textbook and reference lists unless they list topics to study.',
    prompt: `Syllabus text:${partNote}
---
${material}
---

Return JSON with this shape:
{
  "subjects": [{ "name": "subject name", "priority": "LOW|MEDIUM|HIGH", "difficulty": "EASY|MEDIUM|HARD" }],
  "units": [
    { "subject": "subject name", "chapter": "unit or chapter title", "hours": 6, "difficulty": "EASY|MEDIUM|HARD",
      "topics": ["topic", "topic", { "title": "topic", "subtopics": ["subtopic", "subtopic"] }] }
  ],
  "suggestions": ["2 to 4 short study suggestions based only on this syllabus"]
}
Rules:
- One entry in "units" per unit or chapter, in syllabus order. Its "subject" must be one of the names in "subjects".
- Each item a unit lists (usually separated by commas, semicolons or bullets) is its own topic string. Use the object form only when the syllabus itself nests items under a topic.
- If a unit is only named (for example in a table of units, hours and marks) and this text does not list its topics, give it "topics": []. Never fill in topics yourself.
- Write titles in title case even if the syllabus is in capitals. Keep acronyms and course codes as written.
- "hours" is the number of periods or hours the syllabus gives the unit; otherwise estimate it from the unit's size.`,
  };
}

const HEADING = /^\s*(unit|chapter|module|part|section|lesson)\b|^\s*\d+(\.\d+)*[.)]?\s+[A-Z]/i;
/** Lines from the top and bottom of each page that are checked for headers and footers. */
const PAGE_EDGE = 3;

/**
 * Normalise the text and drop page headers and footers. Give the text of each page (as the PDF
 * extractor returns it) or a single string. A header or footer is a line at the top or bottom of
 * at least half the pages (and 3 or more) that is the same once numbers are ignored, such as
 * "417 - Artificial Intelligence Page 3 of 13". Unit headings are never removed, and nothing is
 * removed from a single page or a plain text file.
 */
export function cleanSyllabusText(pages) {
  const pageLines = (Array.isArray(pages) ? pages : [pages]).map((p) => normalizeText(p).split('\n'));
  const shape = (line) => line.trim().toLowerCase().replace(/\d+/g, '#');
  const edgeLines = (lines) => {
    const filled = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);
    return new Set([...filled.slice(0, PAGE_EDGE), ...filled.slice(-PAGE_EDGE)]);
  };
  // Single words (pieces of a wrapped table cell, say) and unit headings are content, not furniture.
  const isFurniture = (line) => line.trim().length <= 120 && !HEADING.test(line) && (/\d/.test(line) || /\S\s+\S/.test(line.trim()));

  const pagesWith = new Map();
  for (const lines of pageLines) {
    const shapes = new Set([...edgeLines(lines)].filter((i) => isFurniture(lines[i])).map((i) => shape(lines[i])));
    for (const s of shapes) pagesWith.set(s, (pagesWith.get(s) ?? 0) + 1);
  }
  const minPages = Math.max(3, Math.ceil(pageLines.length / 2));
  const furniture = new Set([...pagesWith].filter(([, n]) => n >= minPages).map(([s]) => s));

  return pageLines
    .map((lines) => {
      const edges = edgeLines(lines);
      return lines.filter((l, i) => !(edges.has(i) && isFurniture(l) && furniture.has(shape(l)))).join('\n');
    })
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Split text into parts of at most `budget` characters, preferring to start a part at a unit
 * heading, in as few parts as the length allows: each part is one AI request.
 */
export function splitIntoParts(text, budget) {
  if (text.length <= budget) return [text];
  const fewest = Math.ceil(text.length / budget);
  let best = null;
  // Break at a heading once a part is 75% full; if that needs extra parts, break later.
  for (const breakAfter of [budget * 0.75, text.length / fewest, budget]) {
    const parts = splitAtLines(text, budget, breakAfter);
    if (!best || parts.length < best.length) best = parts;
    if (best.length <= fewest) break;
  }
  return best;
}

function splitAtLines(text, budget, breakAfter) {
  const parts = [];
  let lines = [];
  let size = 0;
  for (const raw of text.split('\n')) {
    // A single line longer than the budget is cut into budget-sized pieces.
    const pieces = raw.length > budget ? raw.match(new RegExp(`[\\s\\S]{1,${budget}}`, 'g')) : [raw];
    for (const line of pieces) {
      const tooLong = size + line.length + 1 > budget;
      const goodBreak = size >= breakAfter && HEADING.test(line);
      if (lines.length && (tooLong || goodBreak)) {
        // A part that is full must not end with a heading: it goes with the lines after it.
        const last = lines.at(-1);
        const carry = tooLong && lines.length > 1 && HEADING.test(last) && last.length + line.length + 2 <= budget ? [lines.pop()] : [];
        parts.push(lines.join('\n').trim());
        lines = carry;
        size = carry.reduce((n, l) => n + l.length + 1, 0);
      }
      lines.push(line);
      size += line.length + 1;
    }
  }
  if (lines.join('\n').trim()) parts.push(lines.join('\n').trim());
  return parts.filter(Boolean);
}

const key = (s) => s.trim().toLowerCase();

const STOP_WORDS = new Set('an and are as at be by eg etc for from in into is it its of on or the their to using use vs with'.split(' '));
/**
 * Words of a phrase as crude stems: lower-cased, accents and punctuation removed, a plural "s"
 * or an "-ing"/"-ed" ending dropped and cut to 6 characters, so "Advanced"/"advance",
 * "Words"/"word" and "Applying"/"apply" match.
 */
function stems(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .map((w) => {
      if (w.length > 5 && /(ing|ed)$/.test(w)) return w.replace(/(ing|ed)$/, '').slice(0, 6);
      return (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w).slice(0, 6);
    });
}

/**
 * Returns a test for whether a phrase comes from the syllabus text. A one-word phrase must occur
 * in it; a longer phrase needs at least 70% of its words close together somewhere in the text.
 * Rewording ("Session: Jupyter Notebook" -> "Jupyter Notebook session") passes, while topics the
 * model made up for units the syllabus only names do not.
 */
export function groundingCheck(sourceText) {
  const source = stems(sourceText);
  const positions = new Map();
  source.forEach((w, i) => {
    if (!positions.has(w)) positions.set(w, []);
    positions.get(w).push(i);
  });
  // Words that stand together in the text, in either order and with at most one word between.
  const pairs = new Set();
  source.forEach((w, i) => {
    for (const v of source.slice(i + 1, i + 3)) pairs.add(`${w} ${v}`).add(`${v} ${w}`);
  });
  return (phrase) => {
    const sequence = stems(phrase);
    const words = [...new Set(sequence)];
    const present = words.filter((w) => positions.has(w));
    if (words.length === 0 || present.length === 0) return false;
    if (words.length === 1) return true;
    const needed = Math.ceil(words.length * 0.7);
    if (present.length < needed) return false;
    // Two words next to each other in the phrase must also stand together in the text.
    if (!sequence.slice(1).some((w, i) => pairs.has(`${sequence[i]} ${w}`))) return false;
    // Slide a window of a few more words than the phrase over every place its words occur, and
    // see whether enough different words of the phrase fall inside it at once.
    const span = words.length + 6;
    const hits = present.flatMap((w) => positions.get(w).map((p) => [p, w])).sort((a, b) => a[0] - b[0]);
    const counts = new Map();
    for (let start = 0, end = 0; end < hits.length; end += 1) {
      const [p, w] = hits[end];
      counts.set(w, (counts.get(w) || 0) + 1);
      for (; hits[start][0] < p - span; start += 1) {
        const old = hits[start][1];
        if (counts.get(old) === 1) counts.delete(old);
        else counts.set(old, counts.get(old) - 1);
      }
      if (counts.size >= needed) return true;
    }
    return false;
  };
}

/** Drop topics and subtopics that do not come from the text. Units are kept: their names are the syllabus's own headings. */
export function keepGrounded(units, sourceText) {
  const inText = groundingCheck(sourceText);
  let removed = 0;
  const kept = units.map((u) => {
    const topics = [];
    for (const t of u.topics) {
      if (!inText(t.title)) {
        removed += 1 + t.subtopics.length;
        continue;
      }
      const subtopics = t.subtopics.filter((s) => inText(s));
      removed += t.subtopics.length - subtopics.length;
      topics.push({ ...t, subtopics });
    }
    return { ...u, topics };
  });
  return { units: kept, removed };
}

/** Matching key for units: "Unit 6: NLP (Theory)" and "UNIT 6 - NLP" are the same chapter. */
const chapterKey = (title) =>
  stems(title.replace(/^\s*(unit|chapter|module|part|lesson|section)\s*(\d+|[ivxlc]+\b)\s*[:.\-–—]?\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '')).join(' ') || key(title);
const phraseKey = (text) => stems(text).join(' ') || key(text);
const isAllCaps = (s) => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s);
/** "UNIT 7: ADVANCE PYTHON" -> "Unit 7: Advance Python"; words of up to 4 letters (AI, NLP, HDFS) are kept. */
const tidyTitle = (s) => (isAllCaps(s) ? s.replace(/\p{L}+/gu, (w) => (w.length > 4 || /^(unit|part)$/i.test(w) ? w[0] + w.slice(1).toLowerCase() : w)) : s);

/** Short list of what earlier parts found, so a later part reuses the same names. */
export function describeKnown(units, maxLength = 1200) {
  const bySubject = new Map();
  for (const u of units) {
    if (!bySubject.has(key(u.subject))) bySubject.set(key(u.subject), { name: u.subject, chapters: [] });
    const s = bySubject.get(key(u.subject));
    if (!s.chapters.some((c) => key(c) === key(u.chapter))) s.chapters.push(u.chapter);
  }
  const text = [...bySubject.values()].map((s) => `"${s.name}" (units: ${s.chapters.map((c) => `"${c}"`).join(', ')})`).join('; ');
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

const asDifficulty = (v) => (['EASY', 'MEDIUM', 'HARD'].includes(v) ? v : 'MEDIUM');
const asPriority = (v) => (['LOW', 'MEDIUM', 'HIGH'].includes(v) ? v : v === 'HARD' ? 'HIGH' : v === 'EASY' ? 'LOW' : 'MEDIUM');

/**
 * Merge unit rows (from one or more parts) into subjects > chapters > topics. Names are matched
 * case-insensitively, so a unit that continues into the next part becomes one chapter.
 */
export function mergeUnits(units, subjectInfo = []) {
  // The first part that describes a subject decides its name, priority and difficulty.
  const info = new Map();
  for (const s of subjectInfo) if (!info.has(phraseKey(s.name))) info.set(phraseKey(s.name), s);
  const subjects = new Map();
  for (const u of units) {
    const sKey = phraseKey(u.subject);
    if (!subjects.has(sKey)) {
      const meta = info.get(sKey);
      subjects.set(sKey, { name: tidyTitle(meta?.name ?? u.subject), priority: asPriority(meta?.priority), difficulty: asDifficulty(meta?.difficulty), chapters: new Map() });
    }
    const subject = subjects.get(sKey);
    const cKey = chapterKey(u.chapter);
    if (!subject.chapters.has(cKey)) {
      subject.chapters.set(cKey, { title: tidyTitle(u.chapter), estimatedHours: u.hours, difficulty: asDifficulty(u.difficulty), topics: new Map() });
    }
    const chapter = subject.chapters.get(cKey);
    // The same unit can appear twice (a table of units, then its details): keep the larger hours figure.
    chapter.estimatedHours = Math.max(chapter.estimatedHours, u.hours);
    for (const t of u.topics) {
      const subtopics = t.subtopics.filter(Boolean).map(tidyTitle);
      const tKey = phraseKey(t.title);
      const existing = chapter.topics.get(tKey);
      if (existing) existing.subtopics = [...new Set([...existing.subtopics, ...subtopics])].slice(0, 30);
      else chapter.topics.set(tKey, { title: tidyTitle(t.title), difficulty: chapter.difficulty, subtopics });
    }
  }
  return [...subjects.values()].slice(0, 30).map((s) => ({
    ...s,
    chapters: [...s.chapters.values()].slice(0, 200).map((c) => ({ ...c, topics: [...c.topics.values()].slice(0, 200) })),
  }));
}
