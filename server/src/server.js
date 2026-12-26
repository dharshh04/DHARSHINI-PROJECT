import fs from 'node:fs';
import path from 'node:path';
import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { startJobs, stopJobs } from './jobs/index.js';

fs.mkdirSync(path.resolve(env.UPLOAD_DIR), { recursive: true });

const server = app.listen(env.PORT, () => {
  console.log(`\n  StudyMate AI API running on http://localhost:${env.PORT}`);
  console.log(`  AI: ${env.groqConfigured ? `Groq (${env.GROQ_MODEL})` : 'not configured — set GROQ_API_KEY'}`);
  console.log(`  Email: ${env.smtpConfigured ? 'SMTP' : 'log only (SMTP not configured)'}\n`);
  if (env.ENABLE_JOBS) startJobs();
});

async function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down…`);
  stopJobs();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
