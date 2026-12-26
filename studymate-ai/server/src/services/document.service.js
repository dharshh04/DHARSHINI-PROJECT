import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { assertFileSignature } from '../middleware/upload.js';
import { chunkText, normalizeText, wordCount } from '../utils/text.js';

const MIN_TEXT = 40;

/** Extract plain text from an uploaded buffer. */
export async function extractFromBuffer(buffer, ext) {
  if (ext === '.pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    return { text: normalizeText(text.join('\n\n')), pageCount: totalPages, pages: text };
  }
  if (ext === '.docx') {
    const { value } = await mammoth.extractRawText({ buffer });
    return { text: normalizeText(value), pageCount: null };
  }
  return { text: normalizeText(buffer.toString('utf8').replace(/^﻿/, '')), pageCount: null };
}

export function userUploadDir(userId) {
  return path.resolve(env.UPLOAD_DIR, String(userId));
}

/** Validate, store, extract and chunk an uploaded study document. */
export async function ingestDocument(userId, file, { subjectId } = {}) {
  if (!file) throw ApiError.badRequest('Choose a file to upload');
  const ext = assertFileSignature(file);

  const storedName = `${crypto.randomUUID()}${ext}`;
  const dir = userUploadDir(userId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, storedName), file.buffer);

  const doc = await prisma.document.create({
    data: {
      userId,
      subjectId: subjectId ?? null,
      originalName: path.basename(file.originalname).slice(0, 255),
      storedName,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      status: 'PROCESSING',
    },
  });

  try {
    const { text, pageCount } = await extractFromBuffer(file.buffer, ext);
    if (text.length < MIN_TEXT) {
      return prisma.document.update({
        where: { id: doc.id },
        data: {
          status: 'FAILED',
          pageCount,
          errorMessage: 'No readable text was found. Scanned PDFs (images) need OCR before they can be used.',
        },
      });
    }
    const chunks = chunkText(text);
    await prisma.$transaction([
      prisma.documentChunk.createMany({
        data: chunks.map((content, chunkIndex) => ({ userId, documentId: doc.id, chunkIndex, content, tokenCount: wordCount(content) })),
      }),
      prisma.document.update({ where: { id: doc.id }, data: { status: 'READY', extractedText: text, charCount: text.length, pageCount } }),
    ]);
  } catch (err) {
    console.error('[documents] extraction failed:', err.message);
    await prisma.document.update({
      where: { id: doc.id },
      data: { status: 'FAILED', errorMessage: 'We could not read this file. It may be corrupted or password-protected.' },
    });
  }
  return prisma.document.findUnique({ where: { id: doc.id }, select: documentSummarySelect });
}

export const documentSummarySelect = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  charCount: true,
  pageCount: true,
  errorMessage: true,
  subjectId: true,
  createdAt: true,
  updatedAt: true,
  subject: { select: { id: true, name: true, color: true } },
};

export async function deleteDocumentFile(userId, storedName) {
  await fs.rm(path.join(userUploadDir(userId), path.basename(storedName)), { force: true });
}

export async function getReadyDocument(userId, id, select) {
  const doc = await prisma.document.findFirst({ where: { id, userId }, ...(select ? { select } : {}) });
  if (!doc) throw ApiError.notFound('Document');
  if (doc.status && doc.status !== 'READY') throw ApiError.unprocessable('This document has no extracted text to work with');
  return doc;
}
