import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { puzzles } from './engine.js'
import { judgeGuess } from './judge.js'

const rooms = new Map()
const ttl = 60 * 60 * 1000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

async function body(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 2048) {
      req.resume()
      fail(413, 'Request is too large.')
    }
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString())
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  fail(400, 'Send a JSON object.')
}

function field(input, max, label) {
  if (typeof input !== 'string' || input.length > max || !input.trim() || /[\x00-\x1f\x7f]/u.test(input)) {
    fail(400, 'Enter a valid ' + label + ' (up to ' + max + ' characters).')
  }
  return input.trim()
}

function player(name) {
  return { name, id: randomUUID(), token: randomBytes(24).toString('hex'), lives: 3 }
}

function begin(room, now) {
  room.phase = 'playing'
  room.round++
  room.turn++
  room.puzzle = puzzles[(room.offset + room.round - 1) % puzzles.length]
  room.deadline = now + randomInt(10000, 30001)
}

function advance(room) {
  do { room.holder = (room.holder + 1) % room.players.length }
  while (!room.players[room.holder].lives)
}

function settle(room, now) {
  while (room.phase === 'playing' && now >= room.deadline) {
    const holder = room.players[room.holder]
    holder.lives--
    room.lastPop = holder.id
    advance(room)
    if (room.players.filter(p => p.lives).length === 1) {
      room.phase = 'finished'
      room.deadline = null
      return
    }
    begin(room, room.deadline)
  }
}

function view(room, me) {
  const { code, phase, round, turn, lastPop, puzzle } = room
  return {
    code, phase, round, turn, lastPop, you: me.id, host: room.players[0].id,
    holder: phase === 'playing' ? room.players[room.holder].id : null,
    puzzle: puzzle && { id: puzzle.id, title: puzzle.title, theme: puzzle.theme },
    players: room.players.map(({ id, name, lives }) => ({ id, name, lives }))
  }
}

export async function handleParty(req, res, url) {
  let status = 200
  let output
  try {
    const path = url.pathname.replace(/\/$/, '')
    const match = /^\/api\/party\/(create|([A-Z2-9]{5})(?:\/(join|start|guess))?)$/i.exec(path)
    if (!match) fail(404, 'Unknown party route.')
    const action = match[2] ? match[3]?.toLowerCase() || 'state' : 'create'
    const method = action === 'state' ? 'GET' : 'POST'
    if (req.method !== method) {
      res.setHeader('Allow', method)
      fail(405, 'Use ' + method + ' for this route.')
    }
    const data = method === 'POST' ? await body(req) : {}
    const now = Date.now()
    for (const [code, room] of rooms) if (now - room.touched >= ttl) rooms.delete(code)
    let room = rooms.get(match[2]?.toUpperCase())
    let me
    if (action === 'create') {
      me = player(field(data.name, 24, 'name'))
      if (rooms.size >= 256) fail(503, 'All rooms are busy. Try again later.')
      let code
      do { code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('') }
      while (rooms.has(code))
      room = { code, phase: 'lobby', players: [me], holder: 0, round: 0, turn: 0, lastPop: null, puzzle: null }
      rooms.set(code, room)
    } else {
      if (!room) fail(404, 'Room expired or code unknown.')
      if (action === 'join') {
        if (room.phase !== 'lobby') fail(409, 'This dive already started.')
        if (room.players.length >= 8) fail(409, 'Room is full.')
        me = player(field(data.name, 24, 'name'))
        room.players.push(me)
      } else {
        me = room.players.find(p => req.headers.authorization === 'Bearer ' + p.token)
        if (!me) fail(403, 'Your player session is unavailable.')
        settle(room, now)
        if (action === 'start') {
          if (me !== room.players[0]) fail(403, 'Only the host can start.')
          if (room.phase !== 'lobby' || room.players.length < 2) fail(409, 'Start with at least two players in the lobby.')
          if (!puzzles.length) fail(503, 'No puzzles available.')
          room.offset = randomInt(puzzles.length)
          begin(room, now)
        } else if (action === 'guess') {
          if (room.phase !== 'playing' || room.turn !== data.turn || me !== room.players[room.holder]) {
            fail(409, 'This turn is closed.')
          }
          const puzzle = room.puzzle, turn = room.turn
          const verdict = await judgeGuess(puzzle, field(data.input, 128, 'guess'), { record: false })
          // The judge may have taken a moment; make sure the turn is still ours.
          settle(room, Date.now())
          if (room.phase !== 'playing' || room.turn !== turn || room.puzzle !== puzzle || me !== room.players[room.holder]) {
            fail(409, 'This turn is closed.')
          }
          if (verdict.valid) {
            advance(room)
            room.turn++
            room.deadline = Math.max(room.deadline, now + 8000)
          }
          output = { verdict: { valid: Boolean(verdict.valid) } }
        }
      }
    }
    room.touched = now
    output = { ...output, room: view(room, me) }
    if (action === 'create' || action === 'join') {
      output.token = me.token
      status = 201
    }
  } catch (error) {
    status = error.status || 500
    output = { error: error.status ? error.message : 'Unable to process this request.' }
  }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(output))
}
