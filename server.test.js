import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createAppServer } from './server.js';
import { _setFetch } from './open-category.js';

const fixtures = JSON.parse(await readFile(fileURLToPath(new URL('./test/fixtures/wikidata-responses.json', import.meta.url)), 'utf8'));

test('serves the game, its assets and room API, but not server files', async context => {
  const server = createAppServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/', '/party.html', '/art.js', '/app.js', '/engine.js', '/judge-model.js', '/training/weights.json', '/training/catalog.json', '/puzzle-data.js', '/party.js', '/style.css', '/party.css', '/assets/pixel.woff2']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
  assert.equal((await fetch(base + '/server.js')).status, 404);
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  const room = await fetch(base + '/api/party/create', { method: 'POST', body: JSON.stringify({ name: 'Skipper' }) });
  assert.equal(room.status, 201);
  assert.match((await room.json()).room.code, /^[A-Z2-9]{5}$/);

  const config = await fetch(base + '/api/config');
  assert.equal((await config.json()).judge, 'local-model+wikidata');

  _setFetch(async (url, init = {}) => {
    if (url.includes('wbsearchentities')) return { ok: true, async json() { return fixtures.search_zig } };
    if (url.includes('sparql') && String(init.body).includes('Q104837396')) return { ok: true, async json() { return fixtures.members_zig } };
    if (url.includes('wbgetentities')) return { ok: true, async json() { return fixtures.label_zig_lang } };
    throw new Error('unexpected fetch in judge test');
  });
  const judged = await fetch(base + '/api/judge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ puzzleId: 'programming-languages', guess: 'Zig' }),
  });
  assert.equal(judged.status, 200);
  const verdict = await judged.json();
  assert.equal(verdict.valid, true);
  assert.equal(verdict.source, 'wikidata');
  _setFetch(undefined);
});
