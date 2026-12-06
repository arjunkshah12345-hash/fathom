import { matchAnswer, normalizeName } from './judge-model.js'

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php'
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql'
// Runs on the Node server and, for static hosting such as GitHub Pages, in the browser.
const env = globalThis.process?.env ?? {}
const inNode = Boolean(globalThis.process?.versions?.node)
// Wikimedia throttles anonymous clients; operators should name a contact.
const userAgent = () => 'FathomQuiz/1.0 (open-category judge; self-hosted'
  + (env.FATHOM_CONTACT ? '; ' + env.FATHOM_CONTACT : '') + ')'

const timeoutMs = () => Number(env.FATHOM_WIKIDATA_TIMEOUT || 2800)
const maxSearch = () => Number(env.FATHOM_WIKIDATA_SEARCH_LIMIT || 6)

const memoryCache = new Map()
let coolUntil = 0 // set from Retry-After so a throttled host is not hammered
let customFetch = globalThis.fetch

export function _setFetch(fn) {
  customFetch = fn ?? globalThis.fetch
}

function cacheKey(kind, ...parts) {
  return kind + '\0' + parts.join('\0')
}

async function fetchJson(url, { method = 'GET', body, signal } = {}) {
  if (Date.now() < coolUntil) throw Object.assign(new Error('Wikidata cooling down'), { code: 'cooldown' })
  const init = {
    method,
    // Browsers forbid setting User-Agent; they identify themselves.
    headers: inNode ? { 'user-agent': userAgent(), accept: 'application/json' } : { accept: 'application/json' },
    signal,
  }
  if (body) {
    init.headers['content-type'] = 'application/x-www-form-urlencoded'
    init.body = body
  }
  const response = await customFetch(url, init)
  if (response.status === 429) {
    const wait = Number(response.headers?.get?.('retry-after')) || 60
    coolUntil = Date.now() + Math.min(wait, 900) * 1000
  }
  if (!response.ok) throw Object.assign(new Error('Wikidata HTTP ' + response.status), { code: 'http' })
  return response.json()
}

function withTimeout(ms) {
  return AbortSignal.timeout(ms)
}

function sparqlBody(spec, item) {
  switch (spec.type) {
    case 'instanceOf':
      return `${item} wdt:P31/wdt:P279* wd:${spec.root} .`
    case 'positionHeld':
      return `${item} wdt:P39 wd:${spec.office} .`
    case 'claim':
      return `${item} wdt:${spec.property} wd:${spec.value} .`
    case 'and':
      return spec.checks.map(check => sparqlBody(check, item)).join('\n')
    default:
      throw new Error('Unknown openCategory spec')
  }
}

// One query checks every candidate, so a guess costs a single SPARQL request.
function buildMembers(spec, entityIds) {
  return `SELECT DISTINCT ?item WHERE {\nVALUES ?item { ${entityIds.map(id => 'wd:' + id).join(' ')} }\n`
    + `${sparqlBody(spec, '?item')}\n}`
}

// Resolves to a Map of entity ID -> membership, or null when Wikidata is unreachable.
async function members(spec, entityIds) {
  const result = new Map()
  const unknown = []
  for (const id of entityIds) {
    const key = cacheKey('member', id, JSON.stringify(spec))
    if (memoryCache.has(key)) result.set(id, memoryCache.get(key))
    else unknown.push(id)
  }
  if (!unknown.length) return result
  try {
    const json = await fetchJson(WIKIDATA_SPARQL + '?format=json', {
      method: 'POST',
      body: new URLSearchParams({ query: buildMembers(spec, unknown) }),
      signal: withTimeout(timeoutMs()),
    })
    const found = new Set((json?.results?.bindings ?? []).map(row => row.item?.value?.split('/').pop()))
    for (const id of unknown) {
      result.set(id, found.has(id))
      memoryCache.set(cacheKey('member', id, JSON.stringify(spec)), found.has(id))
    }
    return result
  } catch {
    return null
  }
}

async function searchEntities(guess) {
  const query = normalizeName(guess)
  if (!query || query.length < 2) return []
  const key = cacheKey('search', query)
  if (memoryCache.has(key)) return memoryCache.get(key)
  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: guess.trim(),
    language: 'en',
    uselang: 'en',
    limit: String(maxSearch()),
    format: 'json',
    origin: '*', // anonymous CORS, required for browser requests
    origin: '*',
  })
  let results = []
  try {
    const json = await fetchJson(WIKIDATA_API + '?' + params, { signal: withTimeout(timeoutMs()) })
    results = (json.search ?? []).map(row => ({
      id: row.id,
      label: row.label || row.display?.label?.value || '',
      description: row.description || row.display?.description?.value || '',
    })).filter(row => row.id && row.label)
  } catch {
    results = null
  }
  if (results) memoryCache.set(key, results)
  return results
}

async function englishLabel(entityId) {
  const key = cacheKey('label', entityId)
  if (memoryCache.has(key)) return memoryCache.get(key)
  const params = new URLSearchParams({
    action: 'wbgetentities',
    ids: entityId,
    props: 'labels',
    languages: 'en',
    format: 'json',
    origin: '*', // anonymous CORS, required for browser requests
    origin: '*',
  })
  let label = ''
  try {
    const json = await fetchJson(WIKIDATA_API + '?' + params, { signal: withTimeout(timeoutMs()) })
    label = json.entities?.[entityId]?.labels?.en?.value || ''
  } catch {
    label = null
  }
  if (label !== null) memoryCache.set(key, label)
  return label
}

// Every search hit the matcher accepts on its own is a candidate: an exact label
// such as "Chester Arthur" (a given name) must not hide "Chester A. Arthur".
function matchingRows(guess, rows) {
  if (!rows?.length) return []
  const query = normalizeName(guess)
  return rows.filter(row =>
    matchAnswer(guess, [{ name: row.label }]) || normalizeName(row.label) === query)
}

export async function verifyOpenCategory(puzzle, guess) {
  const spec = puzzle?.openCategory
  if (!spec?.type) return { valid: false, reason: 'This prompt has no open category.' }
  if (env.FATHOM_OFFLINE === '1') return { valid: false }

  const hits = await searchEntities(guess)
  if (hits === null) return { valid: false, unavailable: true }
  if (!hits.length) return { valid: false, reason: 'No matching entry in public records.' }

  const linked = matchingRows(guess, hits)
  if (!linked.length) return { valid: false, reason: 'No matching entry in public records.' }

  const membership = await members(spec, [...new Set(linked.map(row => row.id))])
  if (membership === null) return { valid: false, unavailable: true }
  const fits = linked.filter(row => membership.get(row.id))
  if (!fits.length) return { valid: false, reason: 'That answer does not fit this category.' }
  if (fits.length !== 1) return { valid: false, reason: 'Too ambiguous — name a more specific answer.' }

  const choice = fits[0]
  let canonical = await englishLabel(choice.id)
  if (canonical === null) return { valid: false, unavailable: true }
  if (!canonical) canonical = choice.label

  return {
    valid: true,
    answer: canonical,
    tier: puzzle.openDefaultTier || 'Reef',
    entityId: choice.id,
  }
}

export const _test = { memoryCache, buildMembers, sparqlBody, resetCooldown: () => { coolUntil = 0 } }