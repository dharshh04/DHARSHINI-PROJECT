import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import apiRoutes from './routes/index.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { hasClientBuild, inlineScriptHashes, serveClient } from './middleware/clientApp.js';

export function createApp() {
  const app = express();
  // In production the API also serves the built client, so both share one origin (needed for the auth cookie).
  const withClient = env.isProd && hasClientBuild();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet(
      withClient
        ? { contentSecurityPolicy: { directives: { 'script-src': ["'self'", ...inlineScriptHashes()] } } }
        : {}
    )
  );
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests (no Origin header) and configured clients.
        if (!origin || env.clientOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

  app.get('/api/health', async (_req, res) => {
    let database = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    res.status(database === 'up' ? 200 : 503).json({
      success: database === 'up',
      data: { status: database === 'up' ? 'ok' : 'degraded', database, ai: env.groqConfigured ? 'configured' : 'not-configured', email: env.smtpConfigured ? 'configured' : 'not-configured' },
    });
  });

  app.use('/api', apiLimiter, apiRoutes);
  if (withClient) app.use(serveClient());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export default createApp();
