import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__studymatePrisma ??
  new PrismaClient({
    log: env.isProd || env.isTest ? ['error'] : ['warn', 'error'],
  });

if (!env.isProd) globalForPrisma.__studymatePrisma = prisma;
