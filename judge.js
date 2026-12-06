import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { judge, normalize, tiers } from './engine.js'
import { depths } from './puzzle-data.js'
import { verifyOpenCategory } from './open-category.js'

const MIN_SAMPLES = Number(process.env.FATHOM_MIN_SAMPLES || 25)
const dataDir = resolve(process.env.FATHOM_DATA_DIR || fileURLToPath(new URL('./data/', import.meta.url)))
const statsPath = join(dataDir, 'popularity.json')
const popularity = new Map()
const counted = new Set()
let loading, flushTimer, pendingWrite = Promise.resolve()

function load() {
  return loading ??= readFile(statsPath, 'utf8')
    .then(raw => { for (const [id, stats] of Object.entries(JSON.parse(raw))) popularity.set(id, stats) })
    .catch(error => { if (error.code !== 'ENOENT') console.warn('Could not load popularity:', error.message) })
}

function persist() {
  flushTimer ??= setTimeout(() => {
    flushTimer = undefined
    const snapshot = JSON.stringify(Object.fromEntries(popularity))
    pendingWrite = pendingWrite.then(async () => {
      await mkdir(dataDir, { recursive: true })
      await writeFile(statsPath + '.tmp', snapshot)
      await rename(statsPath + '.tmp', statsPath)
    }).catch(error => console.error('Could not save popularity:', error.message))
  }, 500)
}

// Rarity from real plays once a prompt has enough samples.
function observedTier(puzzleId, canonical, fallback) {
  if (fallback === 'Too Clever') return fallback
  const stats = popularity.get(puzzleId)
  if (!stats || stats.total < MIN_SAMPLES) return fallback
  const share = (stats.answers[normalize(canonical)] || 0) / stats.total
  return share >= 0.2 ? 'Shallows' : share >= 0.06 ? 'Reef' : share >= 0.02 ? 'Twilight' : share >= 0.01 ? 'Midnight' : 'Abyssal'
}

function count(puzzleId, canonical, runId) {
  if (typeof runId !== 'string' || !runId || runId.length > 64) return
  const key = runId + '\0' + puzzleId
  if (counted.has(key)) return
  if (counted.size > 200_000) counted.clear()
  counted.add(key)
  const stats = popularity.get(puzzleId) ?? { total: 0, answers: {} }
  stats.total++
  const id = normalize(canonical)
  stats.answers[id] = (stats.answers[id] || 0) + 1
  popularity.set(puzzleId, stats)
  persist()
}

const missVerdict = () => ({ valid: false, answer: '', tier: tiers[0], depth: 0 })

export async function judgeGuess(puzzle, guess, { runId, record = true } = {}) {
  const verdict = judge(puzzle, guess)
  if (verdict.valid) {
    await load()
    if (record) count(puzzle.id, verdict.answer, runId)
    const tier = observedTier(puzzle.id, verdict.answer, verdict.tier)
    return { ...verdict, tier, depth: depths[tiers.indexOf(tier)], source: 'local-model' }
  }
  if (puzzle.openCategory) {
    const open = await verifyOpenCategory(puzzle, guess)
    if (open.valid) {
      await load()
      if (record) count(puzzle.id, open.answer, runId)
      const tier = observedTier(puzzle.id, open.answer, open.tier)
      return {
        valid: true,
        answer: open.answer,
        tier,
        depth: depths[tiers.indexOf(tier)],
        source: 'wikidata',
      }
    }
    if (open.unavailable) {
      return { ...missVerdict(), reason: 'Public records are out of reach right now, so only guidebook answers count.', source: 'wikidata-unavailable' }
    }
    if (open.reason) return { ...missVerdict(), reason: open.reason, source: 'wikidata' }
  }
  return { ...verdict, source: 'local-model' }
}

const buckets = new Map()
export function allow(clientId, now = Date.now(), perMinute = Number(process.env.FATHOM_JUDGE_RATE || 40)) {
  if (buckets.size > 10_000) buckets.clear()
  const bucket = buckets.get(clientId) ?? { tokens: perMinute, at: now }
  bucket.tokens = Math.min(perMinute, bucket.tokens + ((now - bucket.at) / 60_000) * perMinute)
  bucket.at = now
  buckets.set(clientId, bucket)
  if (bucket.tokens < 1) return false
  bucket.tokens--
  return true
}

export const _test = { popularity }
