// The caller supplies the complete set of eligible answers for this puzzle.
import weights from './training/weights.json' with { type: 'json' }

export function normalizeName(value) {
  if (typeof value !== 'string') return ''
  return value.trim().normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/&/g, ' and ').replace(/^\s*(?:the|an|a)\s+/u, '')
    .replace(/met(?:er|re)s?\b/g, 'metre').replace(/[.!?,]+$/u, '')
    .replace(/[’‘]/gu, "'").replace(/[‐‑–—]/gu, '-').trim().replace(/\s+/gu, ' ')
}

// "John F. Kennedy" is also written "John Kennedy" or "John F Kennedy".
const INITIALS = /(?<=\p{L}{2})((?: \p{L}\.)+) (?=\p{L}{2})/gu
export function withoutInitials(form) {
  return form.replace(INITIALS, ' ')
}
export function initialVariants(form) {
  const bare = withoutInitials(form)
  return bare === form ? [] : [bare, form.replace(INITIALS, initials => initials.replace(/\./g, '') + ' ')]
}

// Describe typing errors contained in one alphabetic word. Keep symbols,
// numbers and word boundaries meaningful (e.g. C++, 100m, light heavyweight).
export function editFeatures(guess, form) {
  if (Math.abs(guess.length - form.length) > 1 || guess === form) return null
  const words = form.split(' ')
  const typed = guess.split(' ')
  if (words.length !== typed.length) return null
  const index = words.findIndex((word, i) => word !== typed[i])
  if (words.some((word, i) => i !== index && word !== typed[i])) return null
  const target = words[index]
  let input = typed[index]
  // A long name can survive an interior slip plus one stray letter at its end.
  const trailingSlip = target.length >= 10 && input.length === target.length + 1
    && input.startsWith(target.slice(0, 3)) && input.slice(-4, -1) === target.slice(-3)
    && input.slice(0, -1) !== target
  if (trailingSlip) input = input.slice(0, -1)
  // Exact matching covers all scripts. Fuzzy matching is trained on Latin text.
  if (Math.min(target.length, input.length) < 4 || !/^[a-z]+$/.test(target) || !/^[a-z]+$/.test(input)) return null

  let i = 0
  while (target[i] === input[i]) i++
  let swap = false, repeat = false, substitution = false, nearbyKey = false
  const sameLength = target.length === input.length
  if (sameLength) {
    if (target.slice(i + 1) === input.slice(i + 1)) {
      substitution = true
      nearbyKey = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].some(row =>
        row.includes(target[i] + input[i]) || row.includes(input[i] + target[i]))
    } else {
      swap = target[i] === input[i + 1] && target[i + 1] === input[i]
        && target.slice(i + 2) === input.slice(i + 2)
      if (!swap) return null
    }
  } else {
    const [longer, shorter] = target.length > input.length ? [target, input] : [input, target]
    if (longer.slice(i + 1) !== shorter.slice(i)) return null
    repeat = longer[i] === longer[i - 1]
  }
  const shorterLength = Math.min(input.length, target.length)
  const internal = i > 0 && i + Number(sameLength) + Number(swap) < shorterLength
  const longVowelSlip = target.length >= 10 && substitution && 'aeiou'.includes(target[i]) && 'aeiou'.includes(input[i])
  return [1, Math.min(shorterLength - 4, 6) / 6, +swap, +repeat,
    +substitution, +nearbyKey, +internal, +trailingSlip, +longVowelSlip]
}

export function scoreEdit(features, model) {
  return features.reduce((score, value, i) => score + value * model.coefficients[i], 0)
}

export function matchAnswer(guess, candidates, model = weights) {
  const query = normalizeName(guess)
  if (!query || !Array.isArray(candidates) || !candidates.length) return null
  const entries = []
  const names = new Set(), aliases = new Set()
  for (const item of candidates) {
    const name = normalizeName(item?.name)
    if (!name) continue
    if (name === query) names.add(item)
    const forms = [name]
    const extra = Array.isArray(item.aliases) ? item.aliases.slice() : []
    extra.push(...initialVariants(name))
    for (const alias of extra) {
      const form = normalizeName(alias)
      if (form === query) aliases.add(item)
      if (form) forms.push(form)
    }
    entries.push([item, forms])
  }
  const exact = names.size ? names : aliases
  if (exact.size) return exact.size === 1 ? exact.values().next().value : null
  let first = -Infinity, second = -Infinity, winner = null
  for (const [item, forms] of entries) {
    let score = -Infinity
    for (const form of forms) {
      const features = editFeatures(query, form)
      if (features) score = Math.max(score, scoreEdit(features, model))
    }
    if (!Number.isFinite(score)) continue
    if (score > first) {
      second = first
      first = score
      winner = item
    } else if (item !== winner) second = Math.max(score, second)
  }
  return first >= model.threshold && first - second >= model.margin ? winner : null
}
