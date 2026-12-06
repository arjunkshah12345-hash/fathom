import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyKey, dailyPuzzle, judge, puzzles, tiers } from './engine.js'

const byId = id => puzzles.find(puzzle => puzzle.id === id)

test('daily keys roll over at UTC midnight', () => {
  assert.equal(dailyKey('2024-02-29T23:59:59.999Z'), '2024-02-29')
  assert.equal(dailyKey(new Date('2024-02-29T23:00:00-02:00')), '2024-03-01')
  assert.match(dailyKey(), /^\d{4}-\d{2}-\d{2}$/)
})

test('each daily dive has seven distinct, repeatable rounds', () => {
  const original = [...puzzles]
  const first = dailyPuzzle('2026-12-01')
  assert.equal(new Set(first).size, 7)
  assert.equal(first.length, 7)
  assert.deepEqual(first, dailyPuzzle('2026-12-01'))
  assert.notDeepEqual(first, dailyPuzzle('2026-12-02'))
  assert.deepEqual(dailyPuzzle(), dailyPuzzle(dailyKey()))
  assert.deepEqual(puzzles, original)
})

test('all catalog entries and aliases resolve to their canonical score', () => {
  assert.equal(new Set(puzzles.map(p => p.id)).size, puzzles.length)
  for (const puzzle of puzzles) {
    for (const entry of puzzle.answers) {
      assert.ok(tiers.includes(entry.tier))
      assert.ok(entry.depth > 0)
      for (const spelling of [entry.answer, ...entry.aliases]) {
        assert.deepEqual(judge(puzzle, spelling), {
          valid: true, answer: entry.answer, tier: entry.tier, depth: entry.depth,
        }, puzzle.id + ' / ' + spelling)
      }
    }
  }
})

test('accents, punctuation, articles, transpositions and two long-word typos', () => {
  assert.equal(judge(byId('equator'), '  the São Tomé & Príncipe!  ').answer, 'São Tomé and Príncipe')
  assert.equal(judge(byId('canada'), 'Onatrio').answer, 'Ontario')
  assert.equal(judge(byId('canada'), 'Saskatchiwanx').answer, 'Saskatchewan')
  assert.equal(judge(byId('track-decathlon'), '100 meters').answer, '100 metres')
})

test('short near-misses, numeric substitutions and invalid input stay misses', () => {
  for (const input of [null, '', '   ', {}, 'B#', 'D♭', 'x'.repeat(129)]) {
    assert.deepEqual(judge(byId('strings'), input), { valid: false, answer: '', tier: 'Miss', depth: 0 })
  }
  assert.equal(judge(byId('track-decathlon'), '200 metres').valid, false)
})

test('equally close spellings of different answers are ambiguous', () => {
  const puzzle = { answers: ['Carrot', 'Parrot'].map(answer => ({
    answer, tier: tiers[1], depth: 100, aliases: [],
  })) }
  assert.equal(judge(puzzle, 'Barrot').valid, false)
  assert.equal(judge(puzzle, 'Parrot').answer, 'Parrot')
})
