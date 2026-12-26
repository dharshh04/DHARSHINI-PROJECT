import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { ok, created, noContent, getPagination, paginationMeta } from '../utils/response.js';
import { ApiError } from '../utils/ApiError.js';
import { assertOwnedRefs } from '../utils/ownership.js';
import { bm25Rank, fitToBudget } from '../utils/text.js';
import { chatCompletion, generateJson } from '../services/groq.service.js';
import { NOTE_TYPES, NOTES_SYSTEM } from '../services/ai/prompts.js';
import { deleteDocumentFile, documentSummarySelect, getReadyDocument, ingestDocument, userUploadDir } from '../services/document.service.js';

export async function upload(req, res) {
  const subjectId = req.body?.subjectId ? Number(req.body.subjectId) : null;
  if (subjectId !== null && !Number.isInteger(subjectId)) throw ApiError.badRequest('Invalid subject');
  await assertOwnedRefs(req.user.id, { subjectId });
  const doc = await ingestDocument(req.user.id, req.file, { subjectId });
  if (doc.status === 'FAILED') {
    return created(res, doc, doc.errorMessage);
  }
  return created(res, doc, 'Document uploaded and processed');
}

export async function list(req, res) {
  const pg = getPagination(req.query, { defaultSize: 50 });
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : undefined;
  const where = { userId: req.user.id, ...(Number.isInteger(subjectId) ? { subjectId } : {}) };
  const [items, total] = await Promise.all([
    prisma.document.findMany({ where, orderBy: { createdAt: 'desc' }, skip: pg.skip, take: pg.take, select: { ...documentSummarySelect, generatedNotes: true } }),
    prisma.document.count({ where }),
  ]);
  const data = items.map(({ generatedNotes, ...d }) => ({ ...d, notesGenerated: Object.keys(generatedNotes ?? {}) }));
  return ok(res, data, { meta: paginationMeta(pg, total) });
}

export async function getOne(req, res) {
  const doc = await prisma.document.findFirst({
    where: { id: req.valid.params.id, userId: req.user.id },
    select: { ...documentSummarySelect, extractedText: true, generatedNotes: true, _count: { select: { chunks: true } } },
  });
  if (!doc) throw ApiError.notFound('Document');
  const preview = doc.extractedText ? doc.extractedText.slice(0, 50_000) : null;
  return ok(res, { ...doc, extractedText: preview, textTruncated: (doc.extractedText?.length ?? 0) > 50_000 });
}

export async function download(req, res) {
  const doc = await prisma.document.findFirst({ where: { id: req.valid.params.id, userId: req.user.id } });
  if (!doc) throw ApiError.notFound('Document');
  const filePath = path.join(userUploadDir(req.user.id), path.basename(doc.storedName));
  // The row can outlive its file (uploads folder cleared, or data imported from database/studymate_ai.sql).
  const exists = await fs.access(filePath).then(() => true, () => false);
  if (!exists) {
    throw new ApiError(404, 'The original file is no longer on the server. Its extracted text, notes and chat still work.');
  }
  res.download(filePath, doc.originalName);
}

export async function remove(req, res) {
  const doc = await prisma.document.findFirst({ where: { id: req.valid.params.id, userId: req.user.id } });
  if (!doc) throw ApiError.notFound('Document');
  await prisma.document.delete({ where: { id: doc.id } });
  await deleteDocumentFile(req.user.id, doc.storedName);
  return noContent(res);
}

// ───────────────────────────── notes generation ─────────────────────────────

const flashcardSchema = z.object({
  cards: z
    .array(z.object({ front: z.string().trim().min(2).max(500), back: z.string().trim().min(1).max(1500) }))
    .min(1)
    .max(40),
});

export async function generateNotes(userId, documentId, type, { regenerate = false } = {}) {
  const doc = await getReadyDocument(userId, documentId);
  const existing = doc.generatedNotes ?? {};
  if (existing[type] && !regenerate) return { type, ...existing[type], cached: true };

  const { text, coverage, truncated } = fitToBudget(doc.extractedText, env.AI_MAX_INPUT_CHARS);
  const meta = { coverage: Math.round(coverage * 100), truncated };
  const material = `Document: "${doc.originalName}"\n\n---\n${text}\n---`;
  let entry;

  if (type === 'FLASHCARDS') {
    const result = await generateJson({
      userId,
      feature: 'notes.flashcards',
      schema: flashcardSchema,
      system: `${NOTES_SYSTEM} Create effective active-recall flashcards: one fact or concept per card, a clear question on the front and a concise answer on the back.`,
      prompt: `${material}\n\nCreate 12–20 flashcards from this material. Return JSON: { "cards": [{ "front": "question", "back": "answer" }] }`,
    });
    entry = { cards: result.cards, createdAt: new Date().toISOString(), ...meta };
  } else {
    const { content } = await chatCompletion({
      userId,
      feature: `notes.${type.toLowerCase()}`,
      maxTokens: 3000,
      messages: [
        { role: 'system', content: NOTES_SYSTEM },
        { role: 'user', content: `${material}\n\nTask: ${NOTE_TYPES[type].instruction}` },
      ],
    });
    entry = { content, createdAt: new Date().toISOString(), ...meta };
  }

  await prisma.document.update({ where: { id: doc.id }, data: { generatedNotes: { ...existing, [type]: entry } } });
  return { type, ...entry, cached: false };
}

export async function notes(req, res) {
  const result = await generateNotes(req.user.id, req.valid.params.id, req.valid.body.type, req.valid.body);
  return ok(res, result);
}

// ───────────────────────────── chat with document ─────────────────────────────

const TOP_K = 5;

export async function ask(req, res) {
  const userId = req.user.id;
  const doc = await getReadyDocument(userId, req.valid.params.id, { id: true, originalName: true, status: true });
  const { question } = req.valid.body;

  const chunks = await prisma.documentChunk.findMany({
    where: { documentId: doc.id, userId },
    orderBy: { chunkIndex: 'asc' },
    select: { chunkIndex: true, content: true },
  });
  const ranked = bm25Rank(question, chunks.map((c) => c.content)).filter((r) => r.score > 0);
  // Without keyword matches fall back to the opening chunks (often an overview).
  const picked = (ranked.length ? ranked.slice(0, TOP_K).map((r) => r.index) : [0, 1].filter((i) => i < chunks.length)).sort((a, b) => a - b);

  let budget = env.AI_MAX_INPUT_CHARS;
  const sources = [];
  for (const idx of picked) {
    const content = chunks[idx].content;
    if (budget - content.length < 0 && sources.length) break;
    budget -= content.length;
    sources.push({ ref: sources.length + 1, chunkIndex: chunks[idx].chunkIndex, content });
  }

  let conversation = await prisma.aiConversation.findFirst({ where: { userId, kind: 'DOCUMENT', documentId: doc.id } });
  if (!conversation) {
    conversation = await prisma.aiConversation.create({
      data: { userId, kind: 'DOCUMENT', documentId: doc.id, title: `Chat · ${doc.originalName}`.slice(0, 191) },
    });
  }
  const history = await prisma.aiMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'desc' }, take: 6 });

  const userMessage = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'USER', content: question } });
  const excerpts = sources.map((s) => `[${s.ref}] ${s.content}`).join('\n\n');
  const { content } = await chatCompletion({
    userId,
    feature: 'documents.ask',
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'You answer questions about a student\'s uploaded study document using ONLY the numbered excerpts provided. ' +
          'Cite the excerpts you used inline like [1] or [2][3]. If the excerpts do not contain the answer, say clearly that you could not find it in the document ' +
          'and suggest what the student could search for instead — do not answer from general knowledge unless the student explicitly asks, and then label it as "General knowledge (not from your document)". ' +
          'Use Markdown and LaTeX ($...$) for maths.',
      },
      ...history.reverse().map((m) => ({ role: m.role === 'USER' ? 'user' : 'assistant', content: m.content.slice(0, 2000) })),
      { role: 'user', content: `Document: "${doc.originalName}"\n\nExcerpts:\n${excerpts}\n\nQuestion: ${question}` },
    ],
  });

  const storedSources = sources.map(({ ref, chunkIndex, content: c }) => ({ ref, chunkIndex, preview: c.slice(0, 400) }));
  // Some models cite with full-width brackets (【1】); normalise to [1].
  const answer = content.replace(/【(\d+)(?:[^】]*)】/g, '[$1]');
  const reply = await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'ASSISTANT', content: answer, sources: storedSources } });
  await prisma.aiConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
  return created(res, { userMessage, reply, retrieval: ranked.length ? 'keyword' : 'fallback' });
}

export async function conversation(req, res) {
  await getReadyDocument(req.user.id, req.valid.params.id, { id: true, status: true });
  const c = await prisma.aiConversation.findFirst({
    where: { userId: req.user.id, kind: 'DOCUMENT', documentId: req.valid.params.id },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  return ok(res, c?.messages ?? []);
}

export async function clearConversation(req, res) {
  const c = await prisma.aiConversation.findFirst({ where: { userId: req.user.id, kind: 'DOCUMENT', documentId: req.valid.params.id } });
  if (c) await prisma.aiConversation.delete({ where: { id: c.id } });
  return noContent(res);
}
