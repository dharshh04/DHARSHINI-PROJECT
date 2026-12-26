import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStudent, prisma, resetDatabase } from './helpers.js';
import { STUDY_TEXT, makeDocx, makePdf } from './fixtures.js';
import { bm25Rank, chunkText, fitToBudget } from '../src/utils/text.js';
import { userUploadDir } from '../src/services/document.service.js';

vi.mock('../src/services/groq.service.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, chatCompletion: vi.fn(), generateJson: vi.fn(), isAiConfigured: () => true };
});
const groq = await import('../src/services/groq.service.js');

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

const upload = (agent, buffer, name, type) => agent.post('/api/documents/upload').attach('file', buffer, { filename: name, contentType: type });

describe('document uploads and text extraction', () => {
  it('extracts text from PDF, DOCX and TXT files', async () => {
    const { agent } = await createStudent();
    const pdf = await upload(agent, await makePdf(), 'notes.pdf', 'application/pdf');
    expect(pdf.status).toBe(201);
    expect(pdf.body.data).toMatchObject({ status: 'READY', pageCount: 1 });

    const docx = await upload(agent, await makeDocx(), 'notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(docx.body.data.status).toBe('READY');

    const txt = await upload(agent, Buffer.from(STUDY_TEXT), 'notes.txt', 'text/plain');
    expect(txt.body.data.status).toBe('READY');

    const detail = (await agent.get(`/api/documents/${pdf.body.data.id}`)).body.data;
    expect(detail.extractedText).toContain('Calvin cycle');
    expect(detail._count.chunks).toBeGreaterThan(0);
    expect((await agent.get('/api/documents')).body.data).toHaveLength(3);
  });

  it('rejects unsupported, disguised and oversized files', async () => {
    const { agent } = await createStudent();
    expect((await upload(agent, Buffer.from('hello'), 'run.exe', 'application/octet-stream')).status).toBe(400);
    const fakePdf = await upload(agent, Buffer.from('MZ this is not a pdf'), 'fake.pdf', 'application/pdf');
    expect(fakePdf.status).toBe(400);
    expect(fakePdf.body.error.message).toMatch(/valid PDF/);
    const big = Buffer.alloc(11 * 1024 * 1024, 'a');
    expect((await upload(agent, big, 'big.txt', 'text/plain')).status).toBe(413);
    expect((await agent.post('/api/documents/upload')).status).toBe(400);
  });

  it('marks documents without readable text as failed', async () => {
    const { agent } = await createStudent();
    const res = await upload(agent, Buffer.from('hi'), 'tiny.txt', 'text/plain');
    expect(res.body.data.status).toBe('FAILED');
    expect((await agent.post(`/api/documents/${res.body.data.id}/notes`).send({ type: 'SHORT_SUMMARY' })).status).toBe(422);
  });

  it('generates and caches notes, and answers questions grounded in retrieved chunks', async () => {
    const { agent } = await createStudent();
    const doc = (await upload(agent, Buffer.from(STUDY_TEXT), 'bio.txt', 'text/plain')).body.data;

    groq.chatCompletion.mockResolvedValueOnce({ content: '## Summary\nPlants make glucose.', usage: {} });
    const notes = await agent.post(`/api/documents/${doc.id}/notes`).send({ type: 'SHORT_SUMMARY' });
    expect(notes.status).toBe(200);
    expect(notes.body.data).toMatchObject({ content: expect.stringContaining('glucose'), cached: false, coverage: 100 });
    const cached = await agent.post('/api/ai/summarize').send({ documentId: doc.id, type: 'SHORT_SUMMARY' });
    expect(cached.body.data.cached).toBe(true);
    expect(groq.chatCompletion).toHaveBeenCalledTimes(1);

    groq.generateJson.mockResolvedValueOnce({ cards: [{ front: 'Where does the Calvin cycle occur?', back: 'In the stroma' }] });
    const cards = await agent.post(`/api/documents/${doc.id}/notes`).send({ type: 'FLASHCARDS' });
    expect(cards.body.data.cards[0].back).toBe('In the stroma');

    groq.chatCompletion.mockResolvedValueOnce({ content: 'It happens in the stroma [1].', usage: {} });
    const ans = await agent.post(`/api/documents/${doc.id}/ask`).send({ question: 'Where does the Calvin cycle happen?' });
    expect(ans.status).toBe(201);
    expect(ans.body.data.retrieval).toBe('keyword');
    expect(ans.body.data.reply.sources[0].preview).toMatch(/Calvin/);
    const prompt = groq.chatCompletion.mock.calls.at(-1)[0].messages.at(-1).content;
    expect(prompt).toContain('RuBisCO');
    expect((await agent.get(`/api/documents/${doc.id}/conversation`)).body.data).toHaveLength(2);
  });

  it('keeps documents private to their owner', async () => {
    const alice = await createStudent();
    const bob = await createStudent();
    const doc = (await upload(alice.agent, Buffer.from(STUDY_TEXT), 'a.txt', 'text/plain')).body.data;
    expect((await bob.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/file`)).status).toBe(404);
    expect((await bob.agent.post(`/api/documents/${doc.id}/ask`).send({ question: 'What is photosynthesis?' })).status).toBe(404);
    expect((await bob.agent.delete(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await alice.agent.get(`/api/documents/${doc.id}/file`)).status).toBe(200);
    expect((await alice.agent.delete(`/api/documents/${doc.id}`)).status).toBe(204);
  });

  it('downloads the original file, and explains when only the database row is left', async () => {
    const { agent } = await createStudent();
    const doc = (await upload(agent, Buffer.from(STUDY_TEXT), 'kept.txt', 'text/plain')).body.data;
    const ok = await agent.get(`/api/documents/${doc.id}/file`);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-disposition']).toContain('kept.txt');

    // e.g. data imported from database/studymate_ai.sql, or a cleared uploads folder
    const row = await prisma.document.findUnique({ where: { id: doc.id } });
    await fs.rm(path.join(userUploadDir(row.userId), row.storedName));
    const gone = await agent.get(`/api/documents/${doc.id}/file`);
    expect(gone.status).toBe(404);
    expect(gone.body.error).toMatchObject({ code: 'NOT_FOUND', message: expect.stringMatching(/no longer on the server/) });
    expect((await agent.get(`/api/documents/${doc.id}`)).body.data.extractedText).toContain('Calvin cycle');
  });
});

describe('text utilities', () => {
  it('chunks text and ranks the most relevant chunk first', () => {
    const chunks = chunkText(STUDY_TEXT.repeat(3), { size: 400, overlap: 50 });
    expect(chunks.length).toBeGreaterThan(2);
    const ranked = bm25Rank('Which enzyme fixes carbon dioxide?', chunks);
    expect(chunks[ranked[0].index]).toMatch(/RuBisCO/);
  });

  it('samples long documents evenly to fit the AI budget', () => {
    const long = Array.from({ length: 200 }, (_, i) => `Section ${i}. ${'word '.repeat(60)}`).join('\n\n');
    const { text, truncated, coverage } = fitToBudget(long, 5000);
    expect(text.length).toBeLessThanOrEqual(5000);
    expect(truncated).toBe(true);
    expect(coverage).toBeLessThan(1);
    expect(text.match(/Section 0\./g)).toHaveLength(1); // no duplicated text
    expect(text).toMatch(/Section 1\d\d\./); // the second half of the document is represented
  });
});
