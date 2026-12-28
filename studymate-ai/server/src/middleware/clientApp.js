import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const DIST = path.resolve(import.meta.dirname, '../../../client/dist');
const INDEX = path.join(DIST, 'index.html');

export const hasClientBuild = () => fs.existsSync(INDEX);

/** CSP hashes for the inline scripts in index.html (the theme script), so helmet's policy can stay strict. */
export function inlineScriptHashes() {
  const html = fs.readFileSync(INDEX, 'utf8');
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    // Browsers normalise CRLF to LF before hashing.
    ([, code]) => `'sha256-${crypto.createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`
  );
}

/** Serve the built React app, falling back to index.html for client-side routes. */
export function serveClient() {
  const router = express.Router();
  router.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y', fallthrough: true }));
  router.use(express.static(DIST, { index: false }));
  router.use((req, res, next) => {
    const isPage = req.method === 'GET' && !/^\/(api|assets)(\/|$)/.test(req.path) && req.accepts('html');
    if (!isPage) return next();
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(INDEX);
  });
  return router;
}
