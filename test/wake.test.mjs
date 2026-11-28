import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { toMain, newTasks, unseenElsewhere } from '../src/geometry.js'
import { delivery, messageCan, wakeOf } from '../src/states.js'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-wake-'))
const log = path.join(dir, 'wake.log')
const sleep = ms => new Promise(r => setTimeout(r, ms))
let env, server

fs.writeFileSync(path.join(dir, 'wake.mjs'), `import fs from 'node:fs'
export default center => center.wake({
  send: async ({ thread, text }) => {
    fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([thread, text]) + '\\n')
    if (thread === 'gone-thread') throw new Error('thread gone-thread does not exist')
    if (thread === 'quiet-thread') throw undefined
  },
})
`)
const sends = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
const wakeEnds = async id => { for (let i = 0; i < 80; i++) { const w = (await message(id))?.wake; if (w?.error || w?.sentAt) return w; await sleep(100) } return (await message(id))?.wake }
const sendsReach = async n => { for (let i = 0; i < 80 && sends().length < n; i++) await sleep(100); await sleep(500) }

async function start() {
  server = spawn('node', ['server.mjs'], { cwd: root, env })
  await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
}
async function restart() { const s = server; await new Promise(r => { s.on('close', r); s.kill() }); await start() }
function ab(args, thread) {
  return new Promise(resolve => {
    const p = spawn(path.join(root, 'bin/activity-center'), args, { env: { ...env, ...(thread && { CENTER_THREAD: thread }) } })
    let out = ''
    p.stdout.on('data', d => { out += d })
    p.on('close', () => resolve(out))
  })
}
const post = (card, thread) => new Promise(resolve => {
  const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env: { ...env, ...(thread && { CENTER_THREAD: thread }) } })
  p.on('close', resolve); p.stdin.end(JSON.stringify({ question: 'Is this right?', ...card }))
})
const personWrites = (cardId, text) => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId, text }),
}).then(r => r.json())
const bothRead = async () => { await ab(['inbox', '--mega', 'M'], 'mega-thread'); await ab(['inbox', '--agent', 'w1'], 'worker-thread') }
const message = async id => (await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())).messages.find(m => m.id === id)

before(async () => {
  env = { ...process.env, CENTER_MODULES: path.join(dir, 'wake.mjs'), CENTER_WAKE_SECONDS: '1',
    CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json') }
  delete env.CENTER_THREAD; delete env.CENTER_WAKE
  await start()
  await ab(['inbox', '--mega', 'M'], 'mega-thread')
  await ab(['lane', '--mega', 'M', '--agent', 'w1', '--line', 'working'], 'worker-thread')
  await post({ id: 'c1', mega: 'M', agent: 'w1', kind: 'decision', question: 'Merge?', options: [{ label: 'A' }, { label: 'B' }], title: 'Merge the checkout fix', pr: 'https://github.com/o/r/pull/7' }, 'worker-thread')
  await ab(['lane', '--mega', 'M2', '--agent', 'w2', '--line', 'working'], 'w2-thread')
  await post({ id: 'c2', mega: 'M2', agent: 'w2', kind: 'note', title: 'Second' }, 'w2-thread')
  await post({ id: 'c3', mega: 'M3', agent: 'w3', kind: 'note', title: 'Nobody' })
})
after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) })

test('a message moves only along its table: read by the worker, read by the manager, woken once, then woken for the worker, and erased only before an agent has it', () => {
  const sent = to => ({ at: 1, to, thread: 't', sentAt: 2 }), failed = to => ({ at: 1, to, error: 'no thread' })
  const events = ['workerReads', 'managerReads', 'wake', 'wakeWorker', 'erase']
  const table = [
    [{}, [1, 1, 1, 0, 1]],
    [{ megaReadAt: 1 }, [1, 0, 0, 1, 0]],
    [{ agentReadAt: 1 }, [0, 0, 0, 0, 0]],
    [{ agentReadAt: 1, megaReadAt: 1 }, [0, 0, 0, 0, 0]],
    [{ wake: { at: 1, to: 'mega', thread: 't' } }, [1, 1, 0, 0, 0]],
    [{ wake: sent('mega') }, [1, 1, 0, 0, 0]],
    [{ wake: failed('mega') }, [1, 1, 0, 0, 1]],
    [{ wake: sent('agent') }, [1, 0, 0, 0, 0]],
    [{ wake: failed('agent') }, [1, 1, 0, 0, 1]],
    [{ megaReadAt: 1, wake: sent('mega') }, [1, 0, 0, 1, 0]],
    [{ megaReadAt: 1, wake: sent('agent') }, [1, 0, 0, 0, 0]],
    [{ readAt: 1 }, [1, 1, 1, 0, 0]],
  ]
  for (const [m, can] of table) assert.deepEqual(events.map(e => +messageCan(m, e)), can, JSON.stringify(m))
  assert.equal(messageCan({ wake: sent('agent') }, 'managerReads', true), true)
  assert.deepEqual([{}, { wake: { at: 1, to: 'mega', thread: 't' } }, { wake: sent('agent') }, { wake: failed('mega') }].map(wakeOf), [null, 'sending', 'sent', 'failed'])
})

test('words nobody reads wake the mega thread once, after the grace, with both words', async () => {
  const a = await personWrites('c1', 'merge and ship it')
  await personWrites('c1', 'and tell me when it is live')
  assert.equal(sends().length, 0)
  await sendsReach(1)
  const got = sends()
  assert.equal(got.length, 1)
  const [thread, text] = got[0]
  assert.equal(thread, 'mega-thread')
  for (const s of ['Card c1: Merge the checkout fix', 'Kind: decision. Agent: w1. PR: https://github.com/o/r/pull/7', 'merge and ship it', 'and tell me when it is live', "When that worker's thread is gone", 'inbox --mega "M"', 'say --card "c1" --text'])
    assert.ok(text.includes(s), `wake text lacks ${s}:\n${text}`)
  const m = await message(a.id)
  assert.equal(m.wake.to, 'mega')
  assert.ok(m.wake.sentAt)
  await bothRead()
})

test('a picture nobody reads wakes the mega thread with its file path', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const before = sends().length
  const a = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId: 'c1', text: 'see the picture', images: [`data:image/png;base64,${png}`] }),
  }).then(r => r.json())
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  const text = sends().at(-1)[1]
  assert.ok(text.includes(`Image: ${a.images[0]}`), text)
  assert.ok(text.includes('Open each image file and look at it before you answer.'), text)
  await bothRead()
})

test('a note already sent to the agent thread cannot be erased', async () => {
  await post({ id: 'pin1', mega: 'M', agent: 'w1', kind: 'note', title: 'Pinned' }, 'worker-thread')
  const headers = { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }
  const n = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers, body: JSON.stringify({ cardId: 'pin1', text: 'pin', pane: 'after', region: { x: 0.2, y: 0.2, w: 0, h: 0 } }) }).then(r => r.json())
  for (let i = 0; i < 40 && !(await message(n.id)).wake?.sentAt; i++) await new Promise(r => setTimeout(r, 100))
  assert.ok((await message(n.id)).wake.sentAt)
  assert.equal((await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages/${n.id}/erase`, { method: 'POST', headers, body: '{}' })).status, 409)
  assert.ok(await message(n.id))
  await ab(['inbox', '--agent', 'w1'], 'worker-thread')
})

test('words the worker reads inside the grace wake nobody', async () => {
  const before = sends().length
  const heard = ab(['listen', '--agent', 'w1'])
  await sleep(500)
  const a = await personWrites('c1', 'heard at once')
  assert.match(await heard, /heard at once/)
  await sleep(2500)
  assert.equal(sends().length, before)
  assert.equal(delivery(await message(a.id)), 'agent-has-it')
})

test('words only the manager took wake the worker after the grace, and the card never says the agent has them', async () => {
  const before = sends().length
  const heard = ab(['listen', '--mega', 'M'])
  await sleep(500)
  const a = await personWrites('c1', 'the manager took this')
  assert.match(await heard, /the manager took this/)
  assert.equal(delivery(await message(a.id)), 'manager-has-it')
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  const [thread, text] = sends().at(-1)
  assert.equal(thread, 'worker-thread')
  assert.match(text, /the manager took this/)
  assert.match(text, /inbox --agent "w1"/)
  const m = await message(a.id)
  assert.equal(m.wake.to, 'agent')
  assert.equal(delivery(m), 'agent-woken')
  assert.match(await ab(['inbox', '--agent', 'w1'], 'worker-thread'), /the manager took this/)
  assert.equal(delivery(await message(a.id)), 'agent-has-it')
  await sleep(1500)
  assert.equal(sends().length, before + 1)
})

test('new words never hold back a worker wake that is due', async () => {
  await personWrites('c1', 'taken by the manager only')
  await ab(['inbox', '--mega', 'M'], 'mega-thread')
  for (let i = 0; i < 4; i++) { await sleep(500); await personWrites('c1', `more words ${i}`) }
  assert.ok(sends().some(([thread, text]) => thread === 'worker-thread' && text.includes('taken by the manager only')))
  await sleep(1500)
  await bothRead()
})

test('a restart inside the grace wakes once, and the next restart never sends again', async () => {
  const before = sends().length
  await personWrites('c1', 'written just before a restart')
  await restart()
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  assert.match(sends().at(-1)[1], /written just before a restart/)
  await restart()
  await sleep(2000)
  assert.equal(sends().length, before + 1)
})

test('with no mega thread the worker thread wakes; a failed send shows its reason', async () => {
  const before = sends().length
  const a = await personWrites('c2', 'are you there')
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  assert.equal(sends().at(-1)[0], 'w2-thread')
  assert.match(sends().at(-1)[1], /inbox --agent "w2"/)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--mega', 'M2'])), [])
  assert.equal((await message(a.id)).wake.to, 'agent')
  await ab(['inbox', '--agent', 'w2'], 'w2-thread')
  await ab(['inbox', '--mega', 'M2'], 'gone-thread')
  const b = await personWrites('c2', 'hello again')
  assert.equal((await wakeEnds(b.id)).error, 'thread gone-thread does not exist')
  await ab(['inbox', '--mega', 'M2'], 'quiet-thread')
  const c = await personWrites('c2', 'my private words')
  assert.equal((await wakeEnds(c.id)).error, 'the wake module gave no reason')
})

test('with no known thread the card says why nobody was woken', async () => {
  const before = sends().length
  const a = await personWrites('c3', 'anyone?')
  await sleep(2000)
  assert.equal(sends().length, before)
  assert.match((await message(a.id)).wake.error, /no agent thread is known for "M3"/)
})

test('a mega that set a lane before it listened takes its thread back from that worker', async () => {
  await ab(['lane', '--mega', 'M4', '--agent', 'w4', '--line', 'starting'], 'm4-thread')
  await ab(['inbox', '--mega', 'M4'], 'm4-thread')
  const { threads } = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
  assert.equal(threads.M4, 'm4-thread')
  assert.equal(threads.w4, undefined)
})

test('words on a card taken off the Activity Center, or older than 15 minutes, ride along in no wake', async () => {
  await post({ id: 'c5', mega: 'M', agent: 'w5', kind: 'note', title: 'Taken off' })
  const old = await personWrites('c5', 'on a card about to go')
  await ab(['done', '--card', 'c5'])
  const before = sends().length
  await personWrites('c1', 'a fresh word')
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  assert.doesNotMatch(sends().at(-1)[1], /on a card about to go/)
  assert.equal((await message(old.id)), undefined)
  await bothRead()
})

test('a word written late in the grace still gets the full grace, in the same wake', async () => {
  const before = sends().length
  await personWrites('c1', 'first word')
  await sleep(700)
  await personWrites('c1', 'late word')
  await sleep(600)
  assert.equal(sends().length, before)
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  assert.match(sends().at(-1)[1], /first word[\s\S]*late word/)
  await bothRead()
})

test('a session that is its own manager wakes as itself and reads their words once', async () => {
  await ab(['lane', '--mega', 'solo-1', '--agent', 'solo-1', '--line', 'working'], 'solo-thread')
  await post({ id: 'c6', mega: 'solo-1', agent: 'solo-1', kind: 'note', title: 'Solo work' }, 'solo-thread')
  const before = sends().length
  await personWrites('c6', 'a word for the session')
  await sendsReach(before + 1)
  assert.equal(sends().length, before + 1)
  const [thread, text] = sends().at(-1)
  assert.equal(thread, 'solo-thread')
  assert.match(text, /inbox --agent "solo-1"/)
  assert.doesNotMatch(text, /its worker/)
  assert.match(await ab(['inbox', '--agent', 'solo-1'], 'solo-thread'), /a word for the session/)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--agent', 'solo-1'], 'solo-thread')), [])
})

test('a session that is its own manager reads each word once through either inbox', async () => {
  await ab(['lane', '--mega', 'solo-2', '--agent', 'solo-2', '--line', 'working'], 'solo2-thread')
  await post({ id: 'c8', mega: 'solo-2', agent: 'solo-2', kind: 'note', title: 'Solo read' }, 'solo2-thread')
  await personWrites('c8', 'first word')
  assert.match(await ab(['inbox', '--mega', 'solo-2'], 'solo2-thread'), /first word/)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--agent', 'solo-2'], 'solo2-thread')), [])
  await personWrites('c8', 'second word')
  assert.match(await ab(['inbox', '--agent', 'solo-2'], 'solo2-thread'), /second word/)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--mega', 'solo-2'], 'solo2-thread')), [])
})

test('a new manager whose only row is its own still wakes as the manager', async () => {
  await ab(['inbox', '--mega', 'MEGA new'], 'm7-thread')
  await ab(['lane', '--mega', 'MEGA new', '--agent', 'MEGA new', '--line', 'deploy plan'], 'm7-thread')
  await post({ id: 'c9', mega: 'MEGA new', agent: 'MEGA new', kind: 'note', title: 'Deploy these?' }, 'm7-thread')
  const n9 = sends().length
  await personWrites('c9', 'yes deploy')
  await sendsReach(n9 + 1)
  assert.match(sends().at(-1)[1], /inbox --mega "MEGA new"/)
  assert.match(await ab(['inbox', '--mega', 'MEGA new'], 'm7-thread'), /yes deploy/)
})

test('after a wake a solo session can read the note through its other inbox', async () => {
  await ab(['lane', '--mega', 'solo-3', '--agent', 'solo-3', '--line', 'working'], 'solo3-thread')
  await post({ id: 'c10', mega: 'solo-3', agent: 'solo-3', kind: 'note', title: 'Solo wake' }, 'solo3-thread')
  const n10 = sends().length
  await personWrites('c10', 'read me after the wake')
  await sendsReach(n10 + 1)
  assert.match(await ab(['inbox', '--mega', 'solo-3'], 'solo3-thread'), /read me after the wake/)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--agent', 'solo-3'], 'solo3-thread')), [])
})

test('a manager with its own row and a worker still wakes as the manager', async () => {
  await ab(['inbox', '--mega', 'M6'], 'm6-thread')
  await ab(['lane', '--mega', 'M6', '--agent', 'M6', '--line', 'deploy plan'], 'm6-thread')
  await ab(['lane', '--mega', 'M6', '--agent', 'w6', '--line', 'working'], 'w6-thread')
  await post({ id: 'c7', mega: 'M6', agent: 'w6', kind: 'note', title: 'Worker card' }, 'w6-thread')
  const n7 = sends().length
  await personWrites('c7', 'for the worker')
  await sendsReach(n7 + 1)
  const [thread, text] = sends().at(-1)
  assert.equal(thread, 'm6-thread')
  assert.match(text, /Send each message to its worker/)
})

test('a word the old Activity Center marked read is never handed to the worker again after the upgrade', async () => {
  await new Promise(r => server.once('close', r) && server.kill())
  const db = JSON.parse(fs.readFileSync(env.CENTER_FILE, 'utf8'))
  const at = Date.now() - 60e3
  db.messages.push({ id: 'old1', cardId: 'c1', from: 'person', text: 'Old words', at, readAt: at + 1e3, megaReadAt: at + 1e3 })
  fs.writeFileSync(env.CENTER_FILE, JSON.stringify(db))
  await start()
  const before = sends().length
  assert.ok(!(await ab(['inbox', '--agent', 'w1'], 'worker-thread')).includes('Old words'))
  assert.ok(!(await ab(['inbox', '--mega', 'M'], 'mega-thread')).includes('Old words'))
  assert.equal(delivery(await message('old1')), delivery({ ...(await message('old1')), agentReadAt: 1 }))
  await sleep(1500)
  assert.equal(sends().length, before)
})

test('a note on a card sent to the main agent wakes the main agent, not the sub-agent', async () => {
  await post({ id: 'up1', mega: 'M', agent: 'w1', kind: 'note', title: 'Sent up', question: 'Which one?' }, 'worker-thread')
  await bothRead()
  const before = sends().length
  await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId: 'up1', to: 'M', text: 'make this a new task', pane: 'after', region: { x: 0.5, y: 0.5, w: 0, h: 0 } }) })
  await sendsReach(before + 1)
  const got = sends().slice(before)
  assert.equal(got.length, 1)
  assert.equal(got[0][0], 'mega-thread')
  for (const s of ['Card up1', 'for you, the manager, not the worker', 'make this a new task'])
    assert.ok(got[0][1].includes(s), `wake text lacks ${s}:\n${got[0][1]}`)
  assert.deepEqual(JSON.parse(await ab(['inbox', '--agent', 'w1'], 'worker-thread')), [])
  assert.deepEqual(JSON.parse(await ab(['inbox', '--mega', 'M'], 'mega-thread')).map(m => m.text), ['make this a new task'])
  const s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
  assert.equal(s.cards.find(c => c.id === 'up1').status, 'needs-you')
})

test('the main agent and the worker each keep their own thread on a card', async () => {
  const headers = { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }
  const toWorker = await personWrites('c1', 'make the rows slimmer')
  const toMega = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers, body: JSON.stringify({ cardId: 'c1', to: 'M', text: 'file this as a new task' }) }).then(r => r.json())
  await ab(['say', '--card', 'c1', '--text', 'Slimmer rows are in'], 'worker-thread')
  await ab(['say', '--card', 'c1', '--text', 'Filed it as a new task'], 'mega-thread')
  const card = { id: 'c1', agent: 'w1' }
  const all = (await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())).messages.filter(m => m.cardId === 'c1')
  const worker = all.filter(m => !toMain(card, m)).map(m => m.text), mega = all.filter(m => toMain(card, m)).map(m => m.text)
  assert.ok(worker.includes(toWorker.text) && worker.includes('Slimmer rows are in'))
  assert.deepEqual(mega.slice(-2), [toMega.text, 'Filed it as a new task'])
  assert.ok(!worker.includes('Filed it as a new task') && !mega.includes('Slimmer rows are in'))
  const lastMega = all.filter(m => toMain(card, m)).at(-1).at, lastWorker = all.filter(m => !toMain(card, m)).at(-1).at
  assert.equal(unseenElsewhere(card, all, false, 0), true, 'the worker view points at the unseen main agent answer')
  assert.equal(unseenElsewhere(card, all, false, lastMega), false)
  assert.equal(unseenElsewhere(card, all, true, 0), true, 'the main agent view points at the unseen worker reply')
  assert.equal(unseenElsewhere(card, all, true, lastWorker), false)
  await bothRead()
})

test('each /new in a note reaches the manager as its own new task, apart from the card', async () => {
  assert.equal(newTasks('make the rows slimmer'), null)
  assert.equal(newTasks('see /newsletter'), null)
  const sent = await personWrites('c1', 'the header is fine /new make rows slimmer also /new add a search box')
  assert.equal(sent.to, 'M')
  assert.deepEqual(sent.newTasks, ['make rows slimmer', 'add a search box'])
  const got = JSON.parse(await ab(['inbox', '--mega', 'M'], 'mega-thread'))
  assert.deepEqual(got.find(m => m.id === sent.id)?.newTasks, ['make rows slimmer', 'add a search box'])
  const worker = JSON.parse(await ab(['inbox', '--agent', 'w1'], 'worker-thread'))
  assert.equal(worker.some(m => m.id === sent.id), false)
  assert.ok(worker.some(m => m.text === 'the header is fine' && !m.newTasks))
  assert.ok(toMain({ id: 'c1', agent: 'w1' }, await message(sent.id)))
})

test('erasing a pinned note with words before /new erases its new task too, and the card is back on the person', async () => {
  const headers = { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }
  const api = (p, b) => fetch(`http://127.0.0.1:${env.CENTER_PORT}${p}`, { method: 'POST', headers, body: JSON.stringify(b) })
  const card = async () => (await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json()))
  const region = { x: 0.1, y: 0.1, w: 0, h: 0 }
  await post({ id: 'c4', mega: 'M', agent: 'w1', kind: 'note', title: 'Erase a split note' }, 'worker-thread')
  await api('/api/messages', { cardId: 'c4', text: 'this row is too tall /new add a search box', pane: 'body', region })
  let s = await card()
  const lead = s.messages.find(m => m.cardId === 'c4' && m.text === 'this row is too tall')
  assert.equal(s.cards.find(c => c.id === 'c4').status, 'agent-working')
  assert.equal((await api(`/api/messages/${lead.id}/erase`, {})).status, 200)
  s = await card()
  assert.deepEqual(s.messages.filter(m => m.cardId === 'c4').map(m => m.text), [])
  assert.equal(s.cards.find(c => c.id === 'c4').status, 'needs-you')

  const ms = await api('/api/notes', { cardId: 'c4', notes: [{ text: 'too tall /new add a search box', pane: 'body', region }, { text: 'keep this one', pane: 'body', region }] }).then(r => r.json())
  assert.equal((await api(`/api/messages/${ms[0].id}/erase`, {})).status, 200)
  s = await card()
  assert.deepEqual(s.messages.filter(m => m.cardId === 'c4').map(m => m.text), ['keep this one'])
  assert.equal(s.cards.find(c => c.id === 'c4').status, 'agent-working')
  assert.equal((await api(`/api/messages/${ms.at(-1).id}/erase`, {})).status, 200)
  s = await card()
  assert.equal(s.cards.find(c => c.id === 'c4').status, 'needs-you')
  const mega = JSON.parse(await ab(['inbox', '--mega', 'M'], 'mega-thread'))
  assert.equal(mega.some(m => m.cardId === 'c4'), false)
  await bothRead()
})

test('a /new in a waiting note sent with the others also reaches the manager as a new task', async () => {
  const headers = { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }
  const ms = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/notes`, { method: 'POST', headers, body: JSON.stringify({ cardId: 'c1', notes: [{ text: 'this row is too tall', pane: 'after', region: { x: 0.1, y: 0.1, w: 0, h: 0 } }, { text: '/new add a search box', pane: 'after', region: { x: 0.5, y: 0.5, w: 0, h: 0 } }] }) }).then(r => r.json())
  assert.deepEqual(ms.map(m => [m.text, m.to, m.newTasks || null]), [['this row is too tall', null, null], ['/new add a search box', 'M', ['add a search box']]])
  const mega = JSON.parse(await ab(['inbox', '--mega', 'M'], 'mega-thread'))
  assert.ok(mega.some(m => m.id === ms[1].id))
  await bothRead()
})
