import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CARD_STATES, LANE_STATES, cardMove, laneMove } from '../src/states.js'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

test('a card moves only along its table: a new card waits on the person, the person hands it back, the agent asks again or records a yes, and erasing a note undoes only a hand-back', () => {
  for (const to of CARD_STATES) assert.equal(cardMove(null, 'post', to), to === 'needs-you' ? to : null)
  for (const from of CARD_STATES) {
    for (const to of CARD_STATES) assert.equal(cardMove(from, 'post', to), to)
    assert.equal(cardMove(from, 'post', 'gone'), null)
    assert.equal(cardMove(from, 'wrote'), 'agent-working')
    assert.equal(cardMove(from, 'ask'), 'needs-you')
    assert.equal(cardMove(from, 'approve'), 'approved')
    for (const to of CARD_STATES) assert.equal(cardMove(from, 'erase', to), from === 'agent-working' ? to : null)
    assert.equal(cardMove(from, 'erase', undefined), null)
  }
})

test('a row moves only along its table: it waits on the person only while a card asks, and closes or opens again', () => {
  for (const from of LANE_STATES) {
    assert.equal(laneMove(from, 'touch'), from === 'closed' ? 'working' : from)
    for (const to of LANE_STATES) {
      assert.equal(laneMove(from, 'set', true, to), to)
      assert.equal(laneMove(from, 'set', false, to), to === 'needs-you' ? null : to)
    }
    for (const bad of ['', null, 'gone']) assert.equal(laneMove(from, 'set', true, bad), null)
    assert.equal(laneMove(from, 'follow', true), 'needs-you')
    assert.equal(laneMove(from, 'follow', false), 'working')
    assert.equal(laneMove(from, 'release', true), from)
    assert.equal(laneMove(from, 'release', false), from === 'needs-you' ? 'working' : from)
    assert.equal(laneMove(from, 'close'), 'closed')
  }
})

test('a screen change posts as videos, never as highlighted screenshots', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const post = card => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mega: 'M', agent: 'w1', title: 'Batch sizes show', ...card }) }).then(async r => ({ status: r.status, body: await r.json() }))
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const ui = await post({ id: 'u', kind: 'ui', before: { url: 'http://x' }, after: { url: 'http://x' }, story: { before: 'a', after: 'b' } })
    assert.equal(ui.status, 400)
    assert.match(ui.body.error, /video card/)
    const marked = await post({ id: 'm', kind: 'variants', options: [{ label: 'A', pane: { url: 'http://x' } }, { label: 'B', pane: { url: 'http://x' } }], marks: [{ id: 1, pane: 'option A', x: 0, y: 0, w: 0.1, h: 0.1 }] })
    assert.equal(marked.status, 400)
    assert.match(marked.body.error, /marks are off/)
    const pinned = await post({ id: 'p', kind: 'note', changed: [{ text: 'Dark mode shows', mark: 1 }] })
    assert.equal(pinned.status, 400)
    assert.match(pinned.body.error, /marks are off/)
    const bare = await post({ id: 'b', kind: 'note', changed: ['Dark mode shows', {}] })
    assert.equal(bare.status, 400)
    assert.match(bare.body.error, /\{text\}/)
    const boxed = await post({ id: 'l', kind: 'note', left: [{ text: 'Pick one look' }] })
    assert.equal(boxed.status, 400)
    assert.match(boxed.body.error, /left: give each item as plain text/)
    const wall = await post({ id: 'w', kind: 'note', body: 'One.\nTwo.\nThree.\nFour.' })
    assert.equal(wall.status, 400)
    assert.match(wall.body.error, /at most 3 short lines/)
    const s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    assert.deepEqual(s.cards.map(c => c.id), [])
    const short = await post({ id: 'n', kind: 'note', question: 'Merge it?', body: 'One.\nTwo.\nThree.\nTry it: http://localhost:4847/#flow\nhttps://github.com/o/r/pull/1' })
    assert.equal(short.status, 200)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('design looks never come as live-app videos side by side', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const file = path.join(dir, 'look.webm')
  fs.writeFileSync(file, '')
  const pane = { app: 1, path: '/', try: ['Look'] }
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const r = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'v', mega: 'M', agent: 'w1', title: 'Looks', kind: 'video', videos: ['G', 'H', 'I'].map(label => ({ label, file, pane })) }) })
    assert.equal(r.status, 400)
    assert.match((await r.json()).error, /variants card/)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('an Activity Center with no CENTER_FILE keeps what its home folder holds', { timeout: 30000 }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const { CENTER_FILE, ...rest } = process.env
  const env = { ...rest, HOME: home, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_WAKE: 'off' }
  fs.mkdirSync(path.join(home, '.activity-center'))
  fs.writeFileSync(path.join(home, '.activity-center', 'center.json'), JSON.stringify({ lanes: {}, cards: [], threads: {}, messages: [{ id: 'm1', cardId: null, from: 'person', text: 'kept words', at: 1 }] }))
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const s = await (await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`)).json()
    assert.deepEqual(s.messages.map(m => m.text), ['kept words'])
  } finally { server.kill(); fs.rmSync(home, { recursive: true, force: true }) }
})

test('a sheet card serves every row to browse, search and sort', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const file = path.join(dir, 'jobs.csv')
  fs.writeFileSync(file, 'Part,Qty\n"SCREW, CAP",10\n"BOLT ""A""",2\nWASHER,100\n')
  const api = `http://127.0.0.1:${env.CENTER_PORT}`
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const post = card => fetch(`${api}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mega: 'M', agent: 'w1', title: 'Jobs', kind: 'sheet', ...card }) })
    assert.equal((await post({ id: 'no', question: 'Use these jobs?', file: path.join(dir, 'gone.csv') })).status, 400)
    assert.equal((await post({ id: 's', question: 'Use these jobs?', file })).status, 200)
    const read = q => fetch(`${api}/api/sheet/s?${q}`).then(r => r.json())
    const all = await read('')
    assert.deepEqual(all.columns, ['Part', 'Qty'])
    assert.equal(all.total, 3)
    assert.deepEqual(all.rows[1].cells, ['BOLT "A"', '2'])
    const found = await read('q=cap')
    assert.deepEqual([found.total, found.all, found.rows[0].n], [1, 3, 1])
    assert.deepEqual((await read('sort=Qty&dir=desc')).rows.map(r => r.cells[1]), ['100', '10', '2'])
    assert.deepEqual((await read('offset=2&limit=1')).rows.map(r => r.n), [3])
    fs.writeFileSync(file, 'Part,Qty\nA,1.10\n\nB,1.9\nC,-5\nD,-10\n')
    assert.equal((await read('')).total, 3)
    assert.equal((await post({ id: 's', question: 'Use these jobs?', file })).status, 200)
    fs.rmSync(file)
    assert.deepEqual((await read('sort=Qty')).rows.map(r => r.cells[1]).filter(Boolean), ['-10', '-5', '1.10', '1.9'])
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a card reaches the person only with a real question, and leaving their queue frees its row', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = (p, b, headers = {}) => fetch(`http://127.0.0.1:${env.CENTER_PORT}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, body: await r.json() }))
  const card = b => api('/api/cards', { mega: 'M', agent: 'w1', kind: 'note', title: 'Work finished', ...b })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    for (const b of [{ id: 'a' }, { id: 'b', status: 'fyi' }, { id: 'c', status: 'agent-working' }, { id: 'd', question: 'All done.' }, { id: 'e', question: 'Done, see http://x/y?z=1' }, { id: 'f', status: 'fyi', question: 'FYI?' }, { id: 'g', question: '?' }]) assert.equal((await card(b)).status, 400)
    assert.equal((await api('/api/lanes', { mega: 'M', agent: 'w1', status: 'needs-you' })).status, 400)
    for (const status of ['', null, 'gone']) assert.equal((await api('/api/lanes', { mega: 'M', agent: 'w1', status })).status, 400)
    assert.equal((await card({ id: 'q', question: 'Merge this?' })).body.status, 'needs-you')
    assert.equal((await card({ id: 'q', changed: [{ text: 'Same ask' }] })).status, 200)
    assert.equal((await card({ id: 'q', question: null })).status, 400)
    assert.equal((await card({ id: 'link', agent: 'w2', question: 'Merge https://github.com/o/r/pull/1?' })).status, 200)
    assert.equal((await api('/api/done', { card: 'link' })).status, 200)
    await card({ id: 'pick', agent: 'w3', kind: 'decision', question: 'Deploy now?', options: [{ label: 'A' }, { label: 'B' }] })
    assert.equal((await api('/api/messages', { cardId: 'pick', text: 'Run the backfill too?', needsYou: true })).status, 400)
    await api('/api/messages', { cardId: 'pick', verdict: 'pick:A' }, { origin: `http://ac.localhost:${env.CENTER_UI_PORT}` })
    assert.equal((await card({ id: 'pick', agent: 'w3', kind: 'decision', question: 'Deploy now?', options: [{ label: 'A' }, { label: 'B' }] })).body.picked, 'A')
    assert.equal((await card({ id: 'pick', agent: 'w3', kind: 'decision', question: 'Which size?', options: [{ label: 'A' }, { label: 'B' }] })).body.picked, undefined)
    assert.equal((await api('/api/done', { card: 'pick' })).status, 200)
    assert.equal((await card({ id: 'q', status: 'fyi' })).status, 200)
    assert.equal((await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())).lanes.w1.status, 'working')
    assert.equal((await card({ id: 'q', question: 'Merge this?' })).status, 200)
    assert.equal((await api('/api/messages', { cardId: 'q', text: 'yes' }, { origin: `http://ac.localhost:${env.CENTER_UI_PORT}` })).status, 200)
    assert.equal((await card({ id: 'q' })).status, 400)
    assert.equal((await card({ id: 'q', status: 'agent-working' })).status, 200)
    assert.equal((await api('/api/messages', { cardId: 'q', text: 'It is merged.', needsYou: true })).status, 400)
    assert.equal((await api('/api/messages', { cardId: 'q', text: 'Deploy it?', needsYou: true })).status, 200)
    const s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    assert.deepEqual(s.cards.map(c => [c.id, c.status, c.question]), [['q', 'needs-you', 'Deploy it?']])
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a video still plays after the file it was posted from is gone', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-scratch-'))
  const file = path.join(scratch, 'after.mp4')
  fs.writeFileSync(file, 'the film')
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const r = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'v', mega: 'M', agent: 'w1', title: 'Film', kind: 'video', question: 'Merge it?', videos: [{ label: 'After', file }] }) })
    assert.equal(r.status, 200, JSON.stringify(await r.clone().json()))
    fs.rmSync(scratch, { recursive: true, force: true })
    const v = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/video/v/0`)
    assert.equal(v.status, 200)
    assert.equal(await v.text(), 'the film')
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(scratch, { recursive: true, force: true }) }
})

test('a re-filmed video replaces its old copy on disk', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const file = path.join(dir, 'after.mp4')
  const post = () => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'v', mega: 'M', agent: 'w1', title: 'Film', kind: 'video', question: 'Merge it?', videos: [{ label: 'After', file }] }) })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    fs.writeFileSync(file, 'take one')
    assert.equal((await post()).status, 200)
    fs.writeFileSync(file, 'take two!')
    assert.equal((await post()).status, 200)
    assert.equal(fs.readdirSync(path.join(dir, 'videos')).length, 1)
    assert.equal(await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/video/v/0`).then(r => r.text()), 'take two!')
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('an option that sends a message names its recipients, and the pick must confirm those exact people', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = (p, b) => fetch(`http://127.0.0.1:${env.CENTER_PORT}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, body: await r.json() }))
  const to = ['Sam <sam@example.com>']
  const card = (sendsTo, b = {}) => api('/api/cards', { id: 's', mega: 'M', agent: 'w1', kind: 'decision', title: 'Mail', question: 'Send this?', options: [{ label: 'A', title: 'Send', sendsTo, message: 'Subject: Hi\n\nText one' }, { label: 'B', title: 'Hold' }], ...b })
  const shown = (sendsTo, question = 'Send this?', title = 'Send', message = 'Subject: Hi\n\nText one') => ({ question, title, sendsTo, message })
  const pick = (label, confirmed) => api('/api/messages', { cardId: 's', verdict: `pick:${label}`, text: '', confirmed })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    for (const bad of [[], [''], ['  '], 'sam@example.com', [1]]) assert.match((await card(bad)).body.error, /exact recipients/)
    assert.match((await api('/api/cards', { id: 'v', mega: 'M', agent: 'w1', kind: 'variants', title: 'Looks', question: 'Which?', options: [{ label: 'A', pane: { url: 'http://x' }, sendsTo: to, message: 'x' }, { label: 'B', pane: { url: 'http://x' } }] })).body.error, /only a decision card/)
    assert.equal((await card(to)).status, 200)
    assert.equal((await pick('A')).status, 409)
    assert.equal((await pick('A', shown(['Other <other@example.com>']))).status, 409)
    assert.equal((await pick('A', shown(to, 'Cancel the order?'))).status, 409)
    assert.match((await api('/api/cards', { id: 'dup', mega: 'M', agent: 'w2', kind: 'decision', title: 'Mail', question: 'Send?', options: [{ label: 'A', title: 'Hold' }, { label: 'A', title: 'Send', sendsTo: to, message: 'x' }] })).body.error, /own label/)
    assert.match((await api('/api/cards', { id: 'nomsg', mega: 'M', agent: 'w2', kind: 'decision', title: 'Mail', question: 'Send?', options: [{ label: 'A', sendsTo: to }, { label: 'B' }] })).body.error, /full text/)
    assert.equal((await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())).cards[0].picked, undefined)
    assert.equal((await pick('A', shown(to))).status, 200)
    assert.equal((await pick('A', shown(to))).body.already, true)
    const inbox = await api('/api/inbox?agent=w1', {})
    assert.deepEqual(inbox.body.filter(m => m.verdict).map(m => m.confirmed), [shown(to)])
    assert.equal((await card(to)).body.picked, 'A')
    assert.equal((await card(to, { options: [{ label: 'A', title: 'Send', sendsTo: to, message: 'Text two' }, { label: 'B', title: 'Hold' }] })).body.picked, undefined)
    assert.equal((await pick('A', shown(to))).status, 409)
    assert.equal((await pick('A', shown(to, 'Send this?', 'Send', 'Text two'))).status, 200)
    assert.equal((await card(['New <new@example.com>'], { picked: 'A' })).body.picked, undefined)
    assert.match((await card(to, { id: 'typo', options: [{ label: 'A', sendTo: to, message: 'x' }, { label: 'B' }] })).body.error, /needs sendsTo/)
    await card(to, { options: [{ label: 'A', title: 'Cancel the order' }, { label: 'B', title: 'Hold' }] })
    assert.equal((await pick('A', shown(to))).status, 409)
    assert.equal((await pick('B')).status, 200)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a timeline card holds what happened, in order, and refuses a vague event', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const post = card => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mega: 'M', agent: 'w1', title: 'Who marked the task done', question: 'Is this what you saw?', kind: 'timeline', ...card }) }).then(async r => ({ status: r.status, body: await r.json() }))
  const event = { id: 'e1', at: '2026-11-19T11:48:45.217Z', who: 'Dana', what: 'Assigned the quote to Sam' }
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const refused = [
      [{ id: 'none' }, /1 to 200 events/],
      [{ id: 'twins', events: [event, event] }, /its own id/],
      [{ id: 'when', events: [{ ...event, at: 'yesterday at noon' }] }, /exact time/],
      [{ id: 'zone', events: [{ ...event, at: '2026-11-19T11:48:45' }] }, /exact time/],
      [{ id: 'long', events: [{ ...event, what: 'x'.repeat(121) }] }, /120 characters/],
      [{ id: 'tone', events: [{ ...event, tone: 'red' }] }, /bad, warn, ok/],
      [{ id: 'proof', events: [{ ...event, proof: [{ text: 'a log', url: 'file:///etc/passwd' }] }] }, /proof/],
      [{ id: 'crowd', events: 'abcdefg'.split('').map(who => ({ ...event, id: who, who })) }, /at most 6/],
      [{ id: 'where', events: [event], timeZone: 'Mars/Olympus' }, /zone name/],
    ]
    for (const [card, why] of refused) {
      const r = await post(card)
      assert.equal(r.status, 400, card.id)
      assert.match(r.body.error, why)
    }
    const good = await post({ id: 'good', timeZone: 'Asia/Jerusalem', events: [{ ...event, tone: 'bad', detail: 'One click from her browser.', proof: [{ text: 'request 4f2a answered 200', url: 'https://example.invalid/r/4f2a' }] }, { ...event, id: 'e2', who: 'Sam', at: '2026-11-22T14:11:13+02:00' }] })
    assert.equal(good.status, 200)
    const s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    assert.deepEqual(s.cards.map(c => [c.id, c.kind, c.events.length]), [['good', 'timeline', 2]])
    const said = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cardId: 'good', from: 'agent', steps: [{ text: 'Dana pressed done herself', point: 'e1' }] }) })
    assert.equal(said.status, 200)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a diagram node carries a detail a person reads on click, and refuses one that is not text', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const post = detail => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'flow', mega: 'M', agent: 'w1', title: 'How a job reaches the list', question: 'Build it this way?', kind: 'architecture', before: { nodes: [{ id: 'a', label: 'Reader' }] }, after: { nodes: [{ id: 'a', label: 'Reader', detail }] } }) })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    for (const bad of [7, '', 'x'.repeat(1001)]) {
      const r = await post(bad)
      assert.equal(r.status, 400)
      assert.match((await r.json()).error, /node detail/)
    }
    assert.equal((await post('Reads each new job once.')).status, 200)
    const state = await (await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`)).json()
    assert.equal(state.cards.find(c => c.id === 'flow').after.nodes[0].detail, 'Reads each new job once.')
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a plug-in refuses a card it cannot show, and the model card serves its own file', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = `http://127.0.0.1:${env.CENTER_PORT}`
  const post = (id, file) => fetch(`${api}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, mega: 'M', agent: 'w1', title: 'The bracket', question: 'Is this the bracket?', kind: 'model', file }) }).then(async r => ({ status: r.status, body: await r.json() }))
  const stl = path.join(dir, 'part.stl'), bytes = 'solid part\nfacet normal 0 0 1\n outer loop\n  vertex 0 0 0\n  vertex 1 0 0\n  vertex 0 1 0\n endloop\nendfacet\nendsolid part\n'
  fs.writeFileSync(stl, bytes)
  fs.writeFileSync(path.join(dir, 'part.step'), 'ISO-10303-21;')
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const step = await post('step', path.join(dir, 'part.step'))
    assert.equal(step.status, 400)
    assert.match(step.body.error, /a model card needs file/)
    const gone = await post('gone', path.join(dir, 'missing.stl'))
    assert.equal(gone.status, 400)
    assert.match(gone.body.error, /no file at/)
    assert.equal((await post('part', stl)).status, 200)
    fs.rmSync(stl)
    const got = await fetch(`${api}/api/model/part`)
    assert.equal(got.status, 200)
    assert.equal(got.headers.get('content-type'), 'model/stl')
    assert.equal(await got.text(), bytes)
    assert.equal((await fetch(`${api}/api/model/nope`)).status, 404)
    const s = await fetch(`${api}/api/state`).then(r => r.json())
    assert.deepEqual(s.cards.map(c => c.id), ['part'])
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a card a worker posts again under a new id keeps the thread of the card it replaces', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const t0 = Date.now() - 60e3
  const card = (id, agent, createdAt, more) => ({ id, agent, mega: 'M', kind: 'note', title: `Card ${id}`, question: 'Is this right?', body: 'x', status: 'needs-you', createdAt: t0 + createdAt, ...more })
  const done = archivedAt => ({ archived: 'done', archivedAt: t0 + archivedAt })
  const msg = (id, cardId, from) => ({ id, cardId, from, text: id, at: Number(id.slice(1)) })
  fs.writeFileSync(env.CENTER_FILE, JSON.stringify({ lanes: {}, threads: {},
    cards: [card('first', 'w1', 1, done(4)), card('second', 'w1', 5, { ...done(8), replaces: 'first', options: [{ label: 'A' }, { label: 'C' }] }), card('now', 'w1', 9, { replaces: 'second' }), card('side', 'w1', 12), card('old', 'w1', 2, done(3)), card('other', 'w2', 2)],
    messages: [msg('m1', 'first', 'person'), msg('m2', 'first', 'agent'), msg('m3', 'second', 'person'), msg('m4', 'now', 'person'), msg('m5', 'old', 'person'), msg('m6', 'other', 'person')] }))
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = `http://127.0.0.1:${env.CENTER_PORT}`
  const state = async () => (await fetch(`${api}/api/state`)).json()
  const post = b => fetch(`${api}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    let s = await state()
    assert.deepEqual(s.cards.map(c => c.id).sort(), ['now', 'other', 'side'])
    assert.deepEqual(s.cards.find(c => c.id === 'now').earlier, [{ id: 'first', title: 'Card first' }, { id: 'second', title: 'Card second', labels: ['A', 'C'] }])
    assert.deepEqual(s.cards.find(c => c.id === 'side').earlier, [{ id: 'old', title: 'Card old' }])
    assert.deepEqual(s.cards.find(c => c.id === 'other').earlier, [])
    assert.deepEqual(s.messages.map(m => m.id), ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'])
    assert.equal((await post({ id: 'stolen', agent: 'w2', mega: 'M', kind: 'note', title: 'T', question: 'Ok?', body: 'x', replaces: 'now' })).status, 400)
    assert.equal((await post({ id: 'next', agent: 'w1', mega: 'M', kind: 'note', title: 'Card next', question: 'Ok?', body: 'x', replaces: 'now' })).status, 200)
    s = await state()
    assert.deepEqual(s.cards.map(c => c.id).sort(), ['next', 'other', 'side'])
    assert.deepEqual(s.cards.find(c => c.id === 'next').earlier.map(e => e.id), ['first', 'second', 'now'])
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a worker that posts a new card for the same task without naming the old one still keeps the whole thread', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  fs.writeFileSync(env.CENTER_FILE, JSON.stringify({ lanes: { 'mesh-fix': { agent: 'mesh-fix', mega: 'M', task: '#2050 Mark mesh-built measurements', status: 'working' } }, threads: {}, cards: [], messages: [] }))
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = `http://127.0.0.1:${env.CENTER_PORT}`
  const call = (p, b) => fetch(api + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async r => { assert.equal(r.status, 200, await r.clone().text()); return r.json() })
  const card = (id, agent, title) => ({ id, agent, mega: 'M', kind: 'note', title, question: 'Is this right?', body: 'x' })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    await call('/api/cards', card('first', '#2050', 'First round'))
    await call('/api/messages', { cardId: 'first', from: 'agent', text: 'Here is the first round.' })
    await call('/api/messages', { cardId: 'first', text: 'i do not understand what im seeing' })
    await call('/api/messages', { cardId: 'first', from: 'agent', text: 'From the top: five steps.' })
    await call('/api/done', { card: 'first' })
    await call('/api/cards', card('second', '#2050', 'Second round'))
    await call('/api/messages', { cardId: 'second', text: 'Why do we need this?' })
    await call('/api/done', { card: 'second' })
    await call('/api/cards', card('third', 'mesh-fix', 'Third round'))
    const s = await (await fetch(`${api}/api/state`)).json()
    const third = s.cards.find(c => c.id === 'third')
    assert.deepEqual(third.earlier.map(e => e.id), ['first', 'second'])
    const thread = s.messages.filter(m => m.cardId === 'third' || third.earlier.some(e => e.id === m.cardId)).map(m => m.text)
    assert.deepEqual(thread, ['Here is the first round.', 'i do not understand what im seeing', 'From the top: five steps.', 'Why do we need this?'])
    await call('/api/cards', card('fourth', '#2050', 'Fourth round'))
    await call('/api/done', { card: 'third' })
    const after = await (await fetch(`${api}/api/state`)).json()
    assert.deepEqual(after.cards.find(c => c.id === 'fourth').earlier.map(e => e.id), ['first', 'second', 'third'])
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})
