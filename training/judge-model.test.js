import test from 'node:test'
import assert from 'node:assert/strict'
import { matchAnswer } from '../judge-model.js'

test('canonical and explicit alias matches return the original category entry', () => {
  const sao = { name: 'São Tomé and Príncipe', aliases: ['São Tomé'], tier: 'Abyssal' }
  assert.equal(matchAnswer('  sao  tome and principe ', [sao]), sao)
  assert.equal(matchAnswer('São Tomé', [sao]), sao)
  assert.equal(matchAnswer('São Tomé', [{ name: 'Brazil' }]), null)
  const epsilon = { name: 'Epsilon', aliases: ['ε'] }
  assert.equal(matchAnswer('Ε', [epsilon]), epsilon)
})

test('typos require a distinct winner and an eligible supplied candidate', () => {
  const jupiter = { name: 'Jupiter' }
  const planets = [jupiter, { name: 'Earth' }]
  assert.equal(matchAnswer('Juptier', planets), jupiter)
  assert.equal(matchAnswer('Jupiterr', planets), jupiter)
  assert.equal(matchAnswer('hearth', planets), null)
  assert.equal(matchAnswer('Juptier', [{ name: 'Mars' }]), null)
  const close = [{ name: 'acbdefg' }, { name: 'abdcefg' }]
  assert.equal(matchAnswer('abcdefg', close), null)
  assert.equal(matchAnswer('abcdefg', close.reverse()), null)
})

test('related terms, short tokens, symbols and event distances stay distinct', () => {
  for (const [guess, name] of [['Europe', 'Europa'], ['fluoride', 'Fluorine'],
    ['Australia', 'Austria'], ['200 metres', '100 metres'], ['N', 'M'], ['C++', 'C'],
    ['light heavyweight', 'heavyweight'], ['B♭', 'B']]) {
    assert.equal(matchAnswer(guess, [{ name }]), null, guess)
  }
})

test('an ambiguous alias abstains and an exact canonical name wins', () => {
  const rows = [{ name: 'One', aliases: ['Shared'] }, { name: 'Two', aliases: ['Shared'] }]
  assert.equal(matchAnswer('shared', rows), null)
  const canonical = { name: 'Shared' }
  assert.equal(matchAnswer('shared', [...rows, canonical]), canonical)
  assert.equal(matchAnswer(' \t ', rows), null)
})

test('middle initials are optional in names, never inside single words', async () => {
  const { matchAnswer, withoutInitials } = await import('../judge-model.js')
  const presidents = [{ name: 'John F. Kennedy' }, { name: 'Chester A. Arthur' }, { name: 'Franklin D. Roosevelt' }]
  for (const [guess, name] of [['John Kennedy', 'John F. Kennedy'], ['Chester A Arthur', 'Chester A. Arthur'],
    ['franklin roosevelt', 'Franklin D. Roosevelt']]) assert.equal(matchAnswer(guess, presidents)?.name, name)
  assert.equal(withoutInitials('congo brazzaville'), 'congo brazzaville')
  assert.equal(withoutInitials('type a personality'), 'type a personality')
  assert.equal(matchAnswer('Type personality', [{ name: 'Type A personality' }]), null)
  assert.equal(withoutInitials('george h. w. bush'), 'george bush')
})
