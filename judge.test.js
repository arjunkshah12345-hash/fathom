import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _setFetch } from './open-category.js'

process.env.FATHOM_DATA_DIR = await mkdtemp(join(tmpdir(), 'fathom-'))
process.env.FATHOM_MIN_SAMPLES = '5'
const fixtures = JSON.parse(await readFile(fileURLToPath(new URL('./test/fixtures/wikidata-responses.json', import.meta.url)), 'utf8'))
const { judgeGuess, allow, _test } = await import('./judge.js')
const { puzzles, judge } = await import('./engine.js')
const byId = id => puzzles.find(p => p.id === id)
const equator = byId('equator')

test('browser and server match the same aliases, typos and rejected answers', async () => {
  for (const [id, guess, expected] of [
    ['elements', 'Og', 'Oganesson'], ['elements', 'aluminum', 'Aluminium'],
    ['elements', 'unobtainium', ''], ['us-states', 'Washington DC', ''],
    ['us-states', 'Wyomming', 'Wyoming'], ['orbital-neighbors', 'Europe', ''],
    ['equator', 'Maldives', ''], ['latin-symbols', 'Og', ''],
  ]) {
    const puzzle = byId(id)
    const result = judge(puzzle, guess)
    assert.equal(result.answer, expected, guess)
    assert.deepEqual(await judgeGuess(puzzle, guess), { ...result, source: 'local-model' })
  }
})

test('the periodic table and US states have complete, unique memberships', () => {
  assert.equal(new Set(byId('elements').answers.map(row => row.aliases[0])).size, 118)
  assert.equal(new Set(byId('us-states').answers.map(row => row.answer)).size, 50)
})

test('real play counts set rarity after enough samples, one vote per run', async () => {
  _test.popularity.clear()
  for (let i = 0; i < 5; i++) await judgeGuess(equator, 'Brazil', { runId: 'p' + i })
  await judgeGuess(equator, 'Brazil', { runId: 'p0' })
  assert.equal(_test.popularity.get('equator').total, 5)
  assert.equal((await judgeGuess(equator, 'Brazil', { record: false })).tier, 'Shallows')
  assert.equal((await judgeGuess(equator, 'Gabon', { record: false })).tier, 'Abyssal')
})

test('rate limiter refills over time', () => {
  for (let i = 0; i < 3; i++) assert.equal(allow('ip', 0, 3), true)
  assert.equal(allow('ip', 0, 3), false)
  assert.equal(allow('ip', 20_000, 3), true)
})

test('open prompts accept unseen answers via Wikidata and count toward rarity', async () => {
  _setFetch(async (url, init = {}) => {
    if (url.includes('wbsearchentities')) return { ok: true, async json() { return fixtures.search_taylor } }
    if (url.includes('sparql')) return { ok: true, async json() { return fixtures.members_taylor } }
    if (url.includes('wbgetentities')) return { ok: true, async json() { return fixtures.label_taylor } }
    throw new Error('unexpected fetch')
  })
  const puzzle = byId('us-presidents')
  const open = await judgeGuess(puzzle, 'Zachary Taylor', { runId: 'wikidata-1', record: true })
  assert.equal(open.valid, true)
  assert.equal(open.source, 'wikidata')
  assert.equal(open.answer, 'Zachary Taylor')
  _test.popularity.clear()
  for (let i = 0; i < 5; i++) await judgeGuess(puzzle, 'Obama', { runId: 'o' + i })
  assert.equal(_test.popularity.get('us-presidents').total, 5)
  _setFetch(undefined)
})
