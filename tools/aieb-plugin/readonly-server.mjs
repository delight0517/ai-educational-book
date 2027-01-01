import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { defaultExportDir } from './lib.mjs';
import path from 'node:path';

const digest = x => createHash('sha256').update(x).digest();
export function createReadonlyServer({ token, file = path.join(defaultExportDir(), 'documents.json'), read = readFile } = {}) {
  if (typeof token !== 'string' || token.length < 32) throw Error('AIEB_READONLY_TOKEN must contain at least 32 characters');
  return http.createServer(async (req, res) => {
    const reply = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (req.url !== '/v1/readonly-smoke') return reply(404, { error: 'not found' });
    if (req.method !== 'GET') return reply(405, { error: 'method not allowed' });
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('Bearer ') || !timingSafeEqual(digest(auth.slice(7)), digest(token))) return reply(401, { error: 'unauthorized' });
    try {
      const snapshot = JSON.parse(await read(file, 'utf8'));
      if (!Array.isArray(snapshot.documents)) return reply(503, { error: 'invalid snapshot' });
      return reply(200, { service: 'aieb', schema: 1, ok: true });
    } catch { return reply(503, { error: 'snapshot unavailable' }); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createReadonlyServer({ token: process.env.AIEB_READONLY_TOKEN }).listen(Number(process.env.AIEB_READONLY_PORT || 8791), '127.0.0.1');
}
