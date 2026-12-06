import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { puzzles } from './puzzle-data.js'
import { _setFetch, verifyOpenCategory, _test } from './open-category.js'

const fixturePath = fileURLToPath(new URL('./test/fixtures/wikidata-responses.json', import.meta.url))
const fixtures = JSON.parse(await readFile(fixturePath, 'utf8'))

function mockFetch(handler) {
  return async (url, init = {}) => {
    const key = handler(url, init)
    if (!key) throw new Error('Unexpected fetch: ' + url)
    const body = fixtures[key]
    if (!body) throw new Error('Missing fixture: ' + key)
    return {
      ok: true,
      status: 200,
      async json() { return structuredClone(body) },
    }
  }
}

const presidents = puzzles.find(p => p.id === 'us-presidents')
const languages = puzzles.find(p => p.id === 'programming-languages')
const africa = puzzles.find(p => p.id === 'african-countries')

test('SPARQL bodies match expected Wikidata claim patterns', () => {
  assert.match(_test.buildMembers(presidents.openCategory, ['Q76']), /\?item wdt:P39 wd:Q11696/)
  const query = _test.buildMembers(languages.openCategory, ['Q28865', 'Q2005'])
  assert.match(query, /VALUES \?item \{ wd:Q28865 wd:Q2005 \}/)
  assert.match(query, /wdt:P31\/wdt:P279\* wd:Q9143/)
  const africaBody = _test.sparqlBody(africa.openCategory, 'wd:Q258')
  assert.match(africaBody, /wdt:P31\/wdt:P279\* wd:Q3624078/)
  assert.match(africaBody, /wdt:P30 wd:Q15/)
})

test.after(() => {
  _test.memoryCache.clear()
  _setFetch(undefined)
})

test('known starters never touch the network', async () => {
  _setFetch(() => { throw new Error('fetch should not run for curated answers') })
  assert.equal((await verifyOpenCategory(presidents, 'Lincoln')).valid, false)
})

test('fixture flow accepts an unseen US president', async () => {
  _test.memoryCache.clear()
  _setFetch(mockFetch((url, init) => {
    if (url.includes('wbsearchentities')) return 'search_taylor'
    if (url.includes('sparql')) return 'members_taylor'
    if (url.includes('wbgetentities')) return 'label_taylor'
    return null
  }))
  const result = await verifyOpenCategory(presidents, 'Zachary Taylor')
  assert.equal(result.valid, true)
  assert.equal(result.answer, 'Zachary Taylor')
})

test('fixture rejects a term outside the category', async () => {
  _test.memoryCache.clear()
  _setFetch(mockFetch((url, init) => {
    if (url.includes('wbsearchentities')) return 'search_greyhound'
    if (url.includes('sparql')) return 'members_greyhound'
    return null
  }))
  const result = await verifyOpenCategory(presidents, 'greyhound')
  assert.equal(result.valid, false)
  assert.match(result.reason, /does not fit/)
})

test('fixture disambiguates homonymous Zig labels using category evidence', async () => {
  _test.memoryCache.clear()
  _setFetch(mockFetch((url, init) => {
    if (url.includes('wbsearchentities')) return 'search_zig'
    if (url.includes('sparql') && String(init.body).includes('Q104837396')) return 'members_zig'
    if (url.includes('wbgetentities')) return 'label_zig_lang'
    return null
  }))
  const result = await verifyOpenCategory(languages, 'Zig')
  assert.equal(result.valid, true)
  assert.equal(result.answer, 'Zig')
})

test('an exact label for a given name does not hide the matching president', async () => {
  _test.memoryCache.clear()
  let queries = 0
  _setFetch(mockFetch((url, init) => {
    if (url.includes('wbsearchentities')) return 'search_arthur'
    if (url.includes('sparql')) {
      queries++
      assert.match(String(init.body), /Q35498/)
      return 'members_arthur'
    }
    if (url.includes('wbgetentities')) return 'label_arthur'
    return null
  }))
  const result = await verifyOpenCategory(presidents, 'Chester Arthur')
  assert.equal(result.valid, true)
  assert.equal(result.answer, 'Chester A. Arthur')
  assert.equal(queries, 1)
})

test('a 429 pauses Wikidata calls until Retry-After', async () => {
  _test.memoryCache.clear()
  let calls = 0
  _setFetch(async () => {
    calls++
    return { ok: false, status: 429, headers: new Headers({ 'retry-after': '30' }), async json() { return {} } }
  })
  assert.equal((await verifyOpenCategory(presidents, 'Zachary Taylor')).unavailable, true)
  assert.equal((await verifyOpenCategory(presidents, 'James Polk')).unavailable, true)
  assert.equal(calls, 1)
  _test.resetCooldown()
})

test('unavailable Wikidata yields a soft miss', async () => {
  _test.memoryCache.clear()
  _setFetch(async () => { throw new Error('network down') })
  const result = await verifyOpenCategory(presidents, 'Zachary Taylor')
  assert.equal(result.valid, false)
  assert.equal(result.unavailable, true)
})

test('FATHOM_OFFLINE skips external verification', async () => {
  process.env.FATHOM_OFFLINE = '1'
  _setFetch(() => { throw new Error('offline') })
  const result = await verifyOpenCategory(languages, 'Nim')
  assert.equal(result.valid, false)
  delete process.env.FATHOM_OFFLINE
})

test('live Wikidata smoke (optional)', { skip: process.env.FATHOM_LIVE_WIKIDATA !== '1' }, async () => {
  _test.memoryCache.clear()
  _setFetch(undefined)
  const result = await verifyOpenCategory(languages, 'Nim')
  assert.equal(result.valid, true)
  assert.equal(typeof result.answer, 'string')
})