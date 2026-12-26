import multer from 'multer';
import path from 'node:path';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const ALLOWED_TYPES = {
  '.pdf': ['application/pdf'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream', 'application/zip'],
  '.txt': ['text/plain', 'application/octet-stream'],
};

/** Single-file upload into memory (files are validated, then written to disk by the service). */
export const uploadDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1, fields: 10 },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_TYPES[ext]) return cb(ApiError.badRequest('Only PDF, DOCX and TXT files are supported'));
    if (!ALLOWED_TYPES[ext].includes(file.mimetype)) return cb(ApiError.badRequest('The file type does not match its extension'));
    cb(null, true);
  },
}).single('file');

/** Check file signatures so a renamed binary cannot pass as a document. */
export function assertFileSignature(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  const head = file.buffer.subarray(0, 8);
  if (ext === '.pdf' && head.toString('latin1', 0, 5) !== '%PDF-') throw ApiError.badRequest('This does not look like a valid PDF file');
  if (ext === '.docx' && !(head[0] === 0x50 && head[1] === 0x4b)) throw ApiError.badRequest('This does not look like a valid DOCX file');
  if (ext === '.txt' && file.buffer.subarray(0, 4096).includes(0)) throw ApiError.badRequest('This does not look like a plain-text file');
  if (file.size === 0) throw ApiError.badRequest('The file is empty');
  return ext;
}
