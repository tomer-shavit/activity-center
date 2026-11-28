import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
let env, server

function ab(args, { minutes, signalAfter } = {}) {
  return new Promise(resolve => {
    const p = spawn(path.join(root, 'bin/activity-center'), args, { env: { ...env, ...(minutes && { CENTER_LISTEN_MINUTES: String(minutes) }) } })
    let out = '', err = ''
    p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { err += d })
    if (signalAfter) setTimeout(() => p.kill('SIGTERM'), signalAfter)
    p.on('close', code => resolve({ code, out, err }))
  })
}
const personWrites = (cardId, text) => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId, text }),
}).then(r => r.json())
const post = card => new Promise(resolve => {
  const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env })
  p.on('close', resolve); p.stdin.end(JSON.stringify({ question: 'Is this right?', ...card }))
})

before(async () => {
  env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  server = spawn('node', ['server.mjs'], { cwd: root, env })
  await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
  await post({ id: 'c1', mega: 'M', agent: 'w1', kind: 'note', title: 'First card' })
  await post({ id: 'c2', mega: 'M', agent: 'w2', kind: 'note', title: 'Second card' })
  await post({ id: 'c3', mega: 'P', agent: 'w3', kind: 'note', title: 'Picture card' })
})
after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) })

test('a note written while nobody listens reaches the next listen, under its card', async () => {
  await personWrites('c2', 'written with no listener')
  const got = JSON.parse((await ab(['listen', '--mega', 'M'])).out)
  assert.deepEqual(got.map(m => [m.card.id, m.to, m.text]), [['c2', 'w2', 'written with no listener']])
})

test('inbox answers at once: nothing, then the waiting note, then nothing again', async () => {
  assert.deepEqual(JSON.parse((await ab(['inbox', '--mega', 'M'])).out), [])
  await personWrites('c1', 'any notes?')
  assert.deepEqual(JSON.parse((await ab(['inbox', '--mega', 'M'])).out).map(m => m.text), ['any notes?'])
  assert.deepEqual(JSON.parse((await ab(['inbox', '--mega', 'M'])).out), [])
})

test('listen ends by itself at its limit and prints the command to run again', { timeout: 20000 }, async () => {
  const r = await ab(['listen', '--mega', 'M'], { minutes: 0.02 })
  assert.equal(r.code, 0)
  assert.deepEqual(JSON.parse(r.out), [])
  assert.match(r.err, /Run it again to keep hearing the person: \S+\/bin\/activity-center listen --mega "M"/)
})

test('a stopped listen prints the command to run again', { timeout: 20000 }, async () => {
  const r = await ab(['listen', '--mega', 'M'], { signalAfter: 1000 })
  assert.match(r.err, /listen was stopped\. Run it again to keep hearing the person: \S+\/bin\/activity-center listen --mega "M"/)
})

test('lane, say and show say that a note waits, until the manager reads it', async () => {
  await personWrites('c1', 'nobody is listening')
  const lane = await ab(['lane', '--mega', 'M', '--agent', 'w2', '--line', 'still working'])
  assert.match(lane.err, /The person wrote 1 message for "M" that its manager has not read, on card c1\. The manager "M" reads them with: \S+\/bin\/activity-center inbox --mega "M"\. Any other agent ignores this\./)
  const say = await ab(['say', '--card', 'c2', '--text', 'an answer'])
  assert.match(say.err, /activity-center inbox --mega "M"/)
  assert.match((await ab(['show', '--mega', 'M'])).err, /activity-center inbox --mega "M"/)
  await ab(['inbox', '--mega', 'M'])
  assert.equal((await ab(['lane', '--mega', 'M', '--agent', 'w2', '--line', 'still working'])).err, '')
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const personSends = body => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify(body),
}).then(async r => ({ status: r.status, ...(await r.json()) }))

test('a picture sent with a note is saved beside the Activity Center file, and inbox gives its path', async () => {
  const sent = await personSends({ cardId: 'c3', text: 'look at this', images: [`data:image/png;base64,${PNG.toString('base64')}`] })
  assert.equal(sent.status, 200)
  const [m] = JSON.parse((await ab(['inbox', '--agent', 'w3'])).out)
  assert.equal(m.text, 'look at this')
  assert.equal(m.images.length, 1)
  assert.equal(path.dirname(m.images[0]), path.join(dir, 'images'))
  assert.deepEqual(fs.readFileSync(m.images[0]), PNG)
  const served = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/image/${m.id}/0`)
  assert.equal(served.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), PNG)
})

test('a picture alone, with no words, is a message', async () => {
  assert.equal((await personSends({ cardId: 'c3', images: [`data:image/png;base64,${PNG.toString('base64')}`] })).status, 200)
  assert.equal(JSON.parse((await ab(['inbox', '--agent', 'w3'])).out)[0].images.length, 1)
})

test('four pictures near the 10 MB limit go in one message', { timeout: 30000 }, async () => {
  const pic = `data:image/png;base64,${Buffer.concat([PNG, Buffer.alloc(9.5e6)]).toString('base64')}`
  assert.equal((await personSends({ cardId: 'c3', images: [pic, pic, pic, pic] })).status, 200)
  assert.equal(JSON.parse((await ab(['inbox', '--agent', 'w3'])).out)[0].images.length, 4)
})

test('a file that is not a picture, or a picture over 10 MB, is refused with a plain reason', async () => {
  const pdf = await personSends({ cardId: 'c3', text: 'x', images: [`data:image/png;base64,${Buffer.from('%PDF-1.4 hello').toString('base64')}`] })
  assert.equal(pdf.status, 415)
  assert.equal(pdf.error, 'image 1 is not a PNG, JPEG, GIF or WebP picture')
  const big = Buffer.concat([PNG, Buffer.alloc(11e6)])
  const huge = await personSends({ cardId: 'c3', text: 'x', images: [`data:image/png;base64,${big.toString('base64')}`] })
  assert.equal(huge.status, 413)
  assert.equal(huge.error, 'image 1 is 11.0 MB. The limit is 10 MB.')
  assert.deepEqual(JSON.parse((await ab(['inbox', '--agent', 'w3'])).out), [])
})

const notePin = (cardId, text) => personSends({ cardId, text, pane: 'after', region: { x: 0.2, y: 0.2, w: 0, h: 0 } })
const state = () => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
const eraseAs = (id, origin) => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages/${id}/erase`, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin && { origin }) }, body: '{}' })
const arch = (id, label) => ({ id, mega: 'E', agent: 'we', kind: 'architecture', title: 'Flow', before: { nodes: [{ id: 'a', label: 'A' }] }, after: { nodes: [{ id: 'a', label }] } })

test('an erased note never reaches the agent, and its card is back on the person', async () => {
  await post(arch('e1', 'B'))
  const n = await notePin('e1', 'erase me')
  assert.equal((await state()).cards.find(c => c.id === 'e1').status, 'agent-working')
  assert.equal((await eraseAs(n.id)).status, 403)
  assert.equal((await eraseAs(n.id, `http://ac.localhost:${env.CENTER_UI_PORT}`)).status, 200)
  const s = await state()
  assert.equal(s.messages.some(m => m.id === n.id), false)
  assert.equal(s.cards.find(c => c.id === 'e1').status, 'needs-you')
  assert.deepEqual(JSON.parse((await ab(['inbox', '--agent', 'we'])).out), [])
})

test('a card whose picture changes clears its pins and keeps the words; a repost of the same picture does not', async () => {
  await post(arch('e2', 'B'))
  const n = await notePin('e2', 'keep my words')
  await post({ ...arch('e2', 'B'), status: 'fyi' })
  let s = await state()
  assert.equal(s.cards.find(c => c.id === 'e2').marksClearedAt, undefined)
  await post(arch('e2', 'C'))
  s = await state()
  assert.ok(s.cards.find(c => c.id === 'e2').marksClearedAt >= n.at)
  assert.deepEqual(JSON.parse((await ab(['inbox', '--agent', 'we'])).out).map(m => m.text), ['keep my words'])
})

test('a sheet card moved to another file clears its marks; a repost of the same file does not', async () => {
  const [one, two] = ['one.csv', 'two.csv'].map(f => path.join(dir, f))
  for (const f of [one, two]) fs.writeFileSync(f, 'part,qty\nA,1\n')
  const sheet = file => ({ id: 'e9', mega: 'E', agent: 'we9', kind: 'sheet', title: 'Rows', file })
  await post(sheet(one))
  await post({ ...sheet(one), status: 'fyi' })
  assert.equal((await state()).cards.find(c => c.id === 'e9').marksClearedAt, undefined)
  await post(sheet(two))
  assert.ok((await state()).cards.find(c => c.id === 'e9').marksClearedAt)
})

const eraseInCenter = id => eraseAs(id, `http://ac.localhost:${env.CENTER_UI_PORT}`)
const cardIn = async id => (await state()).cards.find(c => c.id === id)

test('a note the agent read cannot be erased and stays on the thread', async () => {
  await post({ ...arch('e3', 'B'), agent: 'we3' })
  const n = await notePin('e3', 'you have this')
  await ab(['inbox', '--agent', 'we3'])
  assert.equal((await eraseInCenter(n.id)).status, 409)
  assert.ok((await state()).messages.some(m => m.id === n.id))
  assert.equal((await cardIn('e3')).status, 'agent-working')
})

test('erasing a note leaves a status the agent set after it', async () => {
  await post({ ...arch('e4', 'B'), agent: 'we4' })
  const n = await notePin('e4', 'never mind')
  await new Promise(r => setTimeout(r, 5))
  await post({ ...arch('e4', 'B'), agent: 'we4', status: 'fyi' })
  assert.equal((await eraseInCenter(n.id)).status, 200)
  assert.equal((await cardIn('e4')).status, 'fyi')
})

test('erasing two notes, oldest first, puts the card back on the person', async () => {
  await post({ ...arch('e5', 'B'), agent: 'we5' })
  const a = await notePin('e5', 'first')
  await new Promise(r => setTimeout(r, 5))
  const b = await notePin('e5', 'second')
  await eraseInCenter(a.id)
  assert.equal((await cardIn('e5')).status, 'agent-working')
  await eraseInCenter(b.id)
  assert.equal((await cardIn('e5')).status, 'needs-you')
})

test('many cards lay out as a near-square block with no overlaps', async () => {
  const { arrange } = await import('../src/geometry.js')
  const boxes = arrange([{ mega: 'M', lanes: Array.from({ length: 6 }, (_, l) => ({ agent: `a${l}`, cards: Array.from({ length: l + 2 }, (_, c) => `c${l}-${c}`) })) }])
  const cards = boxes.filter(b => b.type === 'card')
  assert.equal(cards.length, 27)
  for (const a of cards) for (const b of cards) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
  const w = Math.max(...boxes.map(b => b.x + b.w)), h = Math.max(...boxes.map(b => b.y + b.h))
  assert.ok(w / h > 0.5 && w / h < 2, `width ${w} height ${h}`)
})

const sendNotes = (cardId, notes, origin = `http://ac.localhost:${env.CENTER_UI_PORT}`) => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/notes`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ cardId, notes }),
})

test('notes sent together reach the agent in one inbox read, each with its own spot, and erasing them all puts the card back on the person', async () => {
  await post({ id: 'n1', mega: 'N', agent: 'wn1', kind: 'note', title: 'Clip' })
  const r = await sendNotes('n1', [
    { text: 'too fast here', pane: 'video After', region: { x: 0.1, y: 0.2, w: 0, h: 0 }, time: 3.5 },
    { text: 'label is cut', pane: 'video After', region: { x: 0.6, y: 0.7, w: 0, h: 0 }, time: 9 },
  ])
  assert.equal(r.status, 200)
  const sent = await r.json()
  assert.equal((await cardIn('n1')).status, 'agent-working')
  const got = JSON.parse((await ab(['inbox', '--agent', 'wn1'])).out)
  assert.deepEqual(got.map(m => [m.text, m.pane, m.time, m.region.x]), [['too fast here', 'video After', 3.5, 0.1], ['label is cut', 'video After', 9, 0.6]])
  await post({ id: 'n2', mega: 'N', agent: 'wn2', kind: 'note', title: 'Other' })
  const [a, b] = await (await sendNotes('n2', [{ text: 'one', pane: 'body', region: { x: 0.5, y: 0.5, w: 0, h: 0 } }, { text: 'two', pane: 'body', region: { x: 0.5, y: 0.5, w: 0, h: 0 } }])).json()
  await eraseInCenter(a.id)
  assert.equal((await cardIn('n2')).status, 'agent-working')
  await eraseInCenter(b.id)
  assert.equal((await cardIn('n2')).status, 'needs-you')
  assert.equal(sent.length, 2)
})

test('only the Activity Center sends notes, and an empty note refuses the whole batch', async () => {
  await post({ id: 'n3', mega: 'N', agent: 'wn3', kind: 'note', title: 'Guard' })
  assert.equal((await sendNotes('n3', [{ text: 'hi' }], 'http://evil.example')).status, 403)
  assert.equal((await sendNotes('n3', [{ text: 'ok' }, { text: '  ' }])).status, 400)
  assert.equal((await sendNotes('n3', [])).status, 400)
  assert.equal((await cardIn('n3')).status, 'needs-you')
})
