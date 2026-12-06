import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { handleParty } from './rooms.js';
import { judgeGuess, allow } from './judge.js';
import { puzzles } from './engine.js';

const byId = new Map(puzzles.map(p => [p.id, p]));

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4096) throw Object.assign(new Error('Too large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }).end(body);
}

async function handleJudge(request, response) {
  if (request.method !== 'POST') { response.setHeader('Allow', 'POST'); return sendJson(response, 405, { error: 'Use POST.' }); }
  const data = await readJson(request);
  const puzzle = byId.get(data?.puzzleId);
  if (!puzzle) return sendJson(response, 404, { error: 'Unknown prompt.' });
  if (typeof data.guess !== 'string' || data.guess.length > 128) return sendJson(response, 400, { error: 'Bad guess.' });
  if (!allow(request.socket.remoteAddress || 'local')) return sendJson(response, 429, { error: 'Slow down a little.' });
  sendJson(response, 200, await judgeGuess(puzzle, data.guess, { runId: data.runId }));
}

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', json: 'application/json' };
const pages = new Set(['index.html', 'style.css', 'app.js', 'art.js', 'engine.js', 'judge-model.js', 'open-category.js', 'training/weights.json', 'training/catalog.json', 'puzzle-data.js', 'party.html', 'party.js', 'party.css']);

export function createAppServer() {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      if (url.pathname === '/api/judge') {
        response.setHeader('Cache-Control', 'no-store');
        return await handleJudge(request, response);
      }
      if (url.pathname === '/api/config') {
        response.setHeader('Cache-Control', 'no-store');
        return sendJson(response, 200, { ai: true, judge: 'local-model+wikidata' });
      }
      if (url.pathname.startsWith('/api/party/')) {
        response.setHeader('Cache-Control', 'no-store');
        return await handleParty(request, response, url);
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const path = url.pathname.slice(1) || 'index.html';
      if (!pages.has(path) && !/^assets\/(?:[\w-]+\/)*[\w.-]+\.(svg|png|woff2)$/.test(path)) {
        response.writeHead(404).end('Not found');
        return;
      }
      const body = await readFile(new URL(path, import.meta.url));
      response.writeHead(200, { 'Content-Type': types[path.split('.').at(-1)], 'Content-Length': body.length });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (!response.headersSent) response.writeHead(error.status || (error.code === 'ENOENT' ? 404 : 500));
      response.end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  createAppServer().listen(port, host, () => console.log(`Dive in: http://${host}:${port} (in-house answer model)`));
}
