import { matchAnswer } from './judge-model.js'
import { puzzles, tiers } from './puzzle-data.js'

export { puzzles, tiers }

export function dailyKey(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10)
}

// Date-seeded partial Fisher–Yates keeps the same seven rounds on every client.
export function dailyPuzzle(key = dailyKey()) {
  let state = 2166136261
  for (const character of String(key)) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619) >>> 0
  }
  const deck = puzzles.slice()
  for (let index = 0; index < 7; index++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const pick = index + Math.floor((state / 4294967296) * (deck.length - index))
    const selected = deck[pick]
    deck[pick] = deck[index]
    deck[index] = selected
  }
  return deck.slice(0, 7)
}

export function normalize(value) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[#♯]/g, 'sharp').replace(/♭/g, 'flat')
    .replace(/&/g, 'and').replace(/^\s*(?:the|an|a)\s+/u, '')
    .replace(/met(?:er|re)s?\b/g, 'metre')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

// Cache the projected candidate list for a puzzle; every play mode uses these weights.
const candidateLists = new WeakMap()

export function judge(puzzle, guess) {
  const miss = { valid: false, answer: '', tier: tiers[0], depth: 0 }
  if (typeof guess !== 'string' || guess.length > 128) return miss
  let candidates = candidateLists.get(puzzle)
  if (!candidates) {
    candidates = puzzle.answers.map(entry => ({ ...entry, name: entry.answer }))
    candidateLists.set(puzzle, candidates)
  }
  const match = matchAnswer(guess, candidates)
  return match ? { valid: true, answer: match.name, tier: match.tier, depth: match.depth } : miss
}
