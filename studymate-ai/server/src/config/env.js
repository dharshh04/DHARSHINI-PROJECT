import dotenv from 'dotenv';
import { z } from 'zod';

// Existing process env vars win over .env (lets tests and hosting platforms override values).
dotenv.config({ quiet: true });

const boolish = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['true', '1', 'yes'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  // Render sets RENDER_EXTERNAL_URL to the service's public URL.
  CLIENT_URL: z.string().default(process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  JWT_REMEMBER_EXPIRES_IN: z.string().default('30d'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().trim().optional().default(''),
  GROQ_BASE_URL: z.string().default('https://api.groq.com/openai/v1'),
  GROQ_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  GROQ_REASONING_EFFORT: z.enum(['', 'low', 'medium', 'high']).optional().default(''),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().min(2000).max(400000).default(14000),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: boolish.default(false),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('StudyMate AI <no-reply@studymate.local>'),
  ENABLE_JOBS: boolish.default(true),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`\n[config] Invalid environment configuration:\n${issues}\n\nCopy server/.env.example to server/.env and fill in the values.\n`);
  process.exit(1);
}

const raw = parsed.data;

const PLACEHOLDER_KEYS = ['your_groq_api_key_here', 'changeme', ''];

export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  clientOrigins: raw.CLIENT_URL.split(',').map((s) => s.trim()).filter(Boolean),
  groqConfigured: !PLACEHOLDER_KEYS.includes(raw.GROQ_API_KEY.trim()) && Boolean(raw.GROQ_MODEL),
  smtpConfigured: Boolean(raw.SMTP_HOST),
  maxUploadBytes: Math.round(raw.MAX_UPLOAD_MB * 1024 * 1024),
};

if (env.isProd && /replace_with|changeme/i.test(env.JWT_SECRET)) {
  console.error('[config] Refusing to start in production with a placeholder JWT_SECRET.');
  process.exit(1);
}
