const $ = id => document.getElementById(id)
const key = 'fathom-charge-session'
let session = null
let room = null
let busy = false
let pollTimer
let pollingTask

function paintReef() {
  const ctx = $('reef').getContext('2d')
  if (!ctx) return
  let seed = 31
  const rand = n => ((seed = (seed * 16807) % 2147483647) % n)
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const sea = ['#207988','#196d7d','#146677','#125c70','#105369','#104c62']
  sea.forEach((color, i) => rect(0, i * 21, 520, 22, color))
  for (let i = 0; i < 110; i++) rect(rand(520), rand(126), 2 + rand(8), 1, '#79ccbd44')
  for (let x = 0; x < 520; x += 4) {
    const y = 105 + Math.floor(9 * Math.sin(x / 27))
    rect(x, y, 4, 126 - y, '#103748')
    if (rand(6) === 0) {
      for (let j = 0, h = 3 + rand(8); j < h; j++) {
        rect(x + Math.floor(2 * Math.sin(j)), y - j * 3, 3, 4, '#277f79')
        if (j % 2) rect(x - 2, y - j * 3, 4, 2, '#429b88')
      }
    }
  }
  const sprite = [
    '......k...k......', '.....kak.kak.....', '....kkaakkakk....',
    '...kaaaaaaaaaak..', 'k.kaaaaaaaaaaaak.', 'akaaaoaaaaoakkaak',
    'aakaaaaaaaaakwwak', 'oakaaoaaaaaakkkak', 'k.kaaaaaaaaccaaak',
    '...kacccccccccak.', '....kcccccccccak.', '.....kkcccccakk..',
    '.......kkakkk....', '.........k.......'
  ]
  function fish(x, y, size, colors) {
    sprite.forEach((line, row) => [...line].forEach((pixel, col) => {
      if (colors[pixel]) rect(x + col * size, y + row * size, size, size, colors[pixel])
    }))
  }
  fish(323, 27, 4, { k:'#193841',a:'#f5bd62',o:'#d38b4e',c:'#ffe3a0',w:'#fff6cf' })
  fish(420, 72, 2, { k:'#173944',a:'#83d6ac',o:'#52b69d',c:'#c8eecc',w:'#fff6cf' })
  for (const [x,y,s] of [[400,37,5],[406,26,3],[403,16,2],[460,77,3]]) {
    rect(x,y,s,1,'#a8e5d6'); rect(x-1,y+1,1,s-1,'#a8e5d6')
    rect(x+s,y+1,1,s-1,'#7bc4bc'); rect(x,y+s,s,1,'#7bc4bc')
  }
}

function notice(message = '') { $('notice').textContent = message }
function save(value) {
  session = value
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else sessionStorage.removeItem(key)
  } catch {}
}
function reset() {
  save(null)
  room = null
  clearTimeout(pollTimer)
  $('entry').hidden = false
  $('game').hidden = true
}

async function api(path, payload) {
  const headers = {}
  if (session) headers.authorization = 'Bearer ' + session.token
  if (payload) headers['content-type'] = 'application/json'
  const res = await fetch('api/party/' + path, {
    method: payload ? 'POST' : 'GET', headers, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000)
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status })
  return data
}

function render(next) {
  const changed = room?.turn !== next.turn || room?.phase !== next.phase
  if (changed) {
    $('guess').value = ''
    notice()
  }
  room = next
  const me = room.players.find(p => p.id === room.you)
  const lobby = room.phase === 'lobby'
  const playing = room.phase === 'playing'
  const finished = room.phase === 'finished'
  $('entry').hidden = true
  $('game').hidden = false
  $('copy').textContent = 'Code ' + room.code
  $('stage').textContent = lobby ? 'Waiting room' : finished ? 'Final standings' : 'Dive ' + room.round
  $('prompt').textContent = lobby ? 'Crew assembling' : finished ? 'Dive complete' : room.puzzle.title
  const players = room.players
  let detail
  if (lobby) detail = 'Share the room code. The host can launch with two or more divers.'
  else if (finished) {
    detail = players.find(p => p.lives).name + ' is the last diver afloat!'
  } else detail = room.puzzle.theme
  $('detail').textContent = detail
  const mine = room.holder === me.id
  const holder = players.find(p => p.id === room.holder)
  const popped = players.find(p => p.id === room.lastPop)
  const turn = [popped && ('Last pop: ' + popped.name + '.'),
    playing && (mine ? 'You have the charge!' : holder.name + ' has the charge.'),
    playing && !me.lives && 'You are spectating.'].filter(Boolean).join(' ')
  if ($('turn').textContent !== turn) $('turn').textContent = turn
  $('turn').hidden = !turn
  $('guessForm').hidden = !playing || !mine
  if (changed && mine) $('guess').focus({ preventScroll: true })
  $('start').hidden = !lobby || room.you !== room.host
  $('start').disabled = room.players.length < 2
  $('again').hidden = !finished
  $('crew').replaceChildren(...players.map(p => {
    const li = document.createElement('li')
    const label = document.createElement('span')
    label.textContent = p.name + (p.id === room.you ? ' (you)' : '')
    const stats = document.createElement('small')
    stats.textContent = lobby ? (p.id === room.host ? 'Host' : 'Joined') :
      (p.lives ? p.lives + ' ♥' : 'Out') + (p.id === room.holder ? ' · Holding' : '')
    li.append(label, stats)
    return li
  }))
}

async function run(work, polling = false) {
  if (!polling && pollingTask) await pollingTask
  if (busy) return
  busy = true
  clearTimeout(pollTimer)
  try {
    await work()
    if (polling && $('notice').dataset.offline) notice()
    delete $('notice').dataset.offline
  } catch (err) {
    if (polling && [403,404].includes(err.status)) reset()
    notice(err.message)
    if (polling) $('notice').dataset.offline = '1'
  } finally {
    busy = false
    if (session && room?.phase !== 'finished') pollTimer = setTimeout(poll, 900)
  }
}
async function poll() {
  pollingTask = run(async () => render((await api(session.code)).room), true)
  try { await pollingTask } finally { pollingTask = null }
}

$('entryForm').onsubmit = e => {
  e.preventDefault()
  const join = e.submitter?.value === 'join'
  const code = $('code').value.trim().toUpperCase()
  if (join && !/^[A-Z2-9]{5}$/.test(code)) return notice('Enter the five-character room code.')
  run(async () => {
    const data = await api(join ? code + '/join' : 'create', { name: $('name').value.trim() })
    save({ code: data.room.code, token: data.token })
    render(data.room)
    notice()
  })
}
$('start').onclick = () => run(async () => {
  render((await api(session.code + '/start', {})).room)
  notice()
})
$('guessForm').onsubmit = e => {
  e.preventDefault()
  const turn = room.turn
  const input = $('guess').value
  run(async () => {
    const data = await api(session.code + '/guess', { input, turn })
    render(data.room)
    notice(data.verdict.valid ? 'Charge passed!' : 'Try another answer. You still have the charge.')
    if (!data.verdict.valid) $('guess').select()
  })
}
$('again').onclick = () => { reset(); notice() }
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(room.code); notice('Room code copied.') }
  catch { notice('Room code: ' + room.code) }
}
paintReef()
try { session = JSON.parse(sessionStorage.getItem(key)) } catch {}
if (session?.code && session?.token) poll()

// Static hosts (e.g. GitHub Pages) have no room server: explain instead of failing.
fetch('api/config', { signal: AbortSignal.timeout(4000) })
  .then(r => { if (!r.ok) throw new Error() })
  .catch(() => {
    $('entryForm').querySelectorAll('input,button').forEach(el => { el.disabled = true })
    notice('Depth Charge needs a Fathom server for live rooms. Run it yourself with `npm start`, then invite friends on your network. Solo dives work right here.')
  })
