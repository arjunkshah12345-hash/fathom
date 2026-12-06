// Stdlib bridge so the trainer measures the actual serving code.
import { readFileSync } from 'node:fs'
import { puzzles } from '../puzzle-data.js'
import { editFeatures, matchAnswer, normalizeName } from '../judge-model.js'

const input = JSON.parse(readFileSync(0, 'utf8'))
let output
switch (process.argv[2]) {
  case 'pools': {
    const pools = Object.fromEntries(puzzles.map(p => [p.id, p.answers.map(a => ({
      name: a.answer, aliases: a.aliases
    }))]))
    for (const [id, rows] of Object.entries(input)) {
      if (!Array.isArray(rows)) throw Error('Expected candidate array for ' + id)
      pools[id] = (pools[id] ?? []).concat(rows)
    }
    for (const [id, rows] of Object.entries(pools)) {
      const merged = new Map()
      for (const row of rows) {
        const name = normalizeName(row?.name)
        if (!name || (row.aliases != null && !Array.isArray(row.aliases))) throw Error('Invalid candidate in ' + id)
        if (!merged.has(name)) merged.set(name, new Set())
        for (const alias of row.aliases ?? []) {
          const form = normalizeName(alias)
          if (!form) throw Error('Invalid alias for ' + name)
          if (form !== name) merged.get(name).add(form)
        }
      }
      pools[id] = [...merged].map(([name, aliases]) => ({name, aliases: [...aliases].sort()}))
    }
    output = pools
    break
  }
  case 'features':
    output = input.map(([guess, form]) => editFeatures(guess, form))
    break
  case 'evaluate':
    output = input.queries.map(([category, guess, omit]) => {
      const pool = input.pools[category]
      const candidates = omit === null ? pool : pool.filter(row => row.name !== omit)
      return matchAnswer(guess, candidates, input.model)?.name ?? null
    })
    break
  default: throw Error('Unknown trainer command')
}
process.stdout.write(JSON.stringify(output))
