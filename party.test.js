import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { puzzles } from './engine.js'
import { createAppServer } from './server.js'

let server, base
before(async () => {
  server = createAppServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  base = 'http://127.0.0.1:' + server.address().port + '/api/party/'
})
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
})

async function request(path, payload, token, status = 200) {
  const res = await fetch(base + path, {
    method:payload === undefined ? 'GET' : 'POST',
    headers:token ? { authorization:'Bearer ' + token } : {},
    body:JSON.stringify(payload)
  })
  const data = await res.json()
  assert.equal(res.status, status, JSON.stringify(data))
  return data
}

test('shared hidden fuse, exclusive turns, late passes, pops and elimination', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const randomInt = crypto.randomInt
  t.mock.method(crypto, 'randomInt', (min,max) => {
    if (max === undefined) return randomInt(min)
    assert.deepEqual([min,max], [10000,30001])
    return 20000
  })
  syncBuiltinESMExports()
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports() })
  const host = await request('create', { name:'Coral' }, null, 201)
  const code = host.room.code
  const guest = await request(code + '/join', { name:'Kelp' }, null, 201)
  const third = await request(code + '/join', { name:'Ray' }, null, 201)
  const poll = async () => (await request(code, undefined, guest.token)).room
  const guess = async (account, turn, input, status) => {
    if (input === null) {
      const state = await poll()
      input = puzzles.find(p => p.id === state.puzzle.id).answers[0].answer
    }
    return request(code + '/guess', { turn,input }, account.token,status)
  }
  await request(code + '/start', {}, guest.token, 403)
  await request(code, undefined, 'wrong-token', 403)
  const { room } = await request(code + '/start', {}, host.token)
  assert.equal(room.holder, host.room.you)
  assert.ok(!('deadline' in room) && !('answers' in room.puzzle))
  assert.ok(room.players.every(p => !('token' in p)))
  await request(code + '/join', {name:'Late'}, null, 409)
  await guess(guest, room.turn, null, 409)
  assert.equal((await guess(host, room.turn, 'zzzzzzzzzzzzzzz')).verdict.valid,false)
  now += 3000
  const pass = await guess(host, room.turn, null)
  assert.equal(pass.room.holder, guest.room.you)
  assert.equal(pass.room.turn, room.turn + 1)
  await guess(host, room.turn, null, 409)
  now += 16999
  assert.equal((await poll()).round,1)
  now += 1
  await guess(guest, pass.room.turn, 'late', 409)
  let state = await poll()
  assert.equal(state.round,2)
  assert.equal(state.lastPop, guest.room.you)
  assert.deepEqual(state.players.map(p => p.lives),[3,2,3])
  now += 19000
  const late = await guess(third, state.turn, null)
  assert.equal(late.room.holder, host.room.you)
  now += 7999
  assert.equal((await poll()).round,2)
  now++
  state = await poll()
  assert.equal(state.lastPop,host.room.you)
  // Let Kelp pop twice more, passing back to Kelp each time.
  now += 20000
  state = await poll()
  const back = await guess(third,state.turn,null)
  await guess(host,back.room.turn,null)
  now += 20000
  state = await poll()
  assert.deepEqual(state.players.map(p => p.lives),[2,0,3])
  await guess(guest,state.turn,null,409)
  const toHost = await guess(third,state.turn,null)
  const skipped = await guess(host,toHost.room.turn,null)
  assert.equal(skipped.room.holder,third.room.you)
  now += 200000
  state = await poll()
  assert.equal(state.phase,'finished')
  assert.deepEqual(state.players.map(p => p.lives),[0,0,1])
  assert.equal(state.holder,null)
})

test('room capacity, idle expiry, validation and request size', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await request('create', {name:'  '}, null, 400)
  await request('create', {name:'x'.repeat(25)}, null, 400)
  await request('create', {name:'x'.repeat(3000)}, null, 413)
  const {room,token} = await request('create', {name:'Host'}, null, 201)
  await request(room.code + '/start', {}, token, 409)
  for (let i=1; i<8; i++) await request(room.code+'/join',{name:'Guest '+i},null,201)
  await request(room.code+'/join',{name:'One too many'},null,409)
  const start = await request(room.code+'/start',{},token)
  await request(room.code+'/guess',{turn:start.room.turn,input:'x'.repeat(129)},token,400)
  now += 3600000
  await request(room.code,undefined,token,404)
})

test('active rooms are capped and expired room slots are reusable', async t => {
  let now = Date.now() + 7200000
  t.mock.method(Date, 'now', () => now)
  for (let i = 0; i < 256; i++) await request('create', { name:'Diver' }, null, 201)
  await request('create', { name:'Overflow' }, null, 503)
  now += 3600000
  await request('create', { name:'New diver' }, null, 201)
})
