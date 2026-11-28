import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

test('a card is refused when a link or a picture on it is not a web address, and a page on another site cannot use a card\'s live app', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_WAKE: 'off', CENTER_THREAD: '' }
  const post = card => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/cards`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mega: 'M', agent: 'w', title: 'A card', question: 'Is this right?', ...card }) }).then(async r => ({ status: r.status, body: await r.json() }))
  const looks = pane => ({ kind: 'variants', round: 1, question: 'Pick one?', options: [{ label: '1', pane }, { label: '2', pane: { html: '<p>two</p>' } }] })
  const app = http.createServer((req, res) => res.end('the app')).listen(0, '127.0.0.1')
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    for (const [card, why] of [
      [{ id: 'script', ...looks({ url: 'javascript:alert(1)' }) }, /pane\.url: a link must start with http/],
      [{ id: 'data', ...looks({ url: 'data:text/html,<script>1</script>' }) }, /pane\.url/],
      [{ id: 'pic', ...looks({ image: 'javascript:alert(1)' }) }, /pane\.image/],
      [{ id: 'pr', kind: 'note', body: 'x', pr: '--web' }, /card\.pr/],
      [{ id: 'proof', kind: 'note', body: 'x', proof: [{ text: 'Ran it', url: 'javascript:alert(1)' }] }, /proof\.url/],
      [{ id: 'list', ...looks({ url: ['javascript:alert(1)'] }) }, /pane\.url/],
      [{ id: 'host', ...looks({ app: '1.evil.example/x?', path: '/' }) }, /pane\.app/],
    ]) {
      const r = await post(card)
      assert.equal(r.status, 400, card.id)
      assert.match(r.body.error, why)
    }
    const row = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/lanes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mega: 'M', agent: 'w', thread: 'javascript:alert(1)' }) })
    assert.equal(row.status, 400)
    const port = app.address().port
    assert.equal((await post({ id: 'ok', ...looks({ url: `http://localhost:${port}/` }), pr: 'https://github.com/o/r/pull/1', proof: [{ text: 'Ran it', url: 'https://example.invalid/run' }] })).status, 200)
    const through = origin => new Promise((r, j) => http.get({ host: '127.0.0.1', port: env.CENTER_FRAME_PORT, path: '/', headers: { host: `p${port}.ac.localhost:${env.CENTER_FRAME_PORT}`, ...(origin && { origin }) } }, res => { res.resume(); res.on('end', () => r(res.statusCode)) }).on('error', j))
    assert.equal(await through(), 200)
    assert.equal(await through(`http://ac.localhost:${env.CENTER_UI_PORT}`), 200)
    assert.equal(await through(`http://p${port}.ac.localhost:${env.CENTER_FRAME_PORT}`), 200)
    assert.equal(await through('http://evil.example'), 403)
  } finally { server.kill(); app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

async function serve(dir, data, more = {}) {
  const env = { ...process.env, HOME: dir, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_WAKE: 'off', CENTER_MODULES: '', CENTER_THREAD: '', ...more }
  if (data) fs.writeFileSync(env.CENTER_FILE, JSON.stringify(data))
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  let log = ''
  server.stderr.on('data', d => { log += d })
  const up = await new Promise(r => { server.stdout.on('data', d => String(d).includes('frame proxy') && r(true)); server.on('exit', () => r(false)) })
  const api = `http://127.0.0.1:${env.CENTER_PORT}/api`
  const json = r => r.json().then(body => ({ status: r.status, body }))
  const call = (at, b, headers = {}) => fetch(`${api}/${at}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) }).then(json)
  return { env, api, up, log: () => log, pid: server.pid, call, get: at => fetch(`${api}/${at}`).then(json), card: b => call('cards', { mega: 'M', agent: 'w', kind: 'note', title: 'A card', question: 'Is this right?', ...b }), stop: () => new Promise(r => { if (server.exitCode !== null) return r(); server.on('exit', r); server.kill() }) }
}

test('a field of the wrong type on a card or a row is refused, and a stored row of the wrong type does not stop the server', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  let s = await serve(dir)
  try {
    for (const [b, why] of [
      [{ id: 'p1', proof: [null] }, /proof: give each item as \{text, url\}/],
      [{ id: 'p2', proof: [{ text: { x: 1 } }] }, /proof: give each item as \{text, url\}/],
      [{ id: 'p3', proof: 'ab' }, /proof: give a list/],
      [{ id: 'p4', changed: 'x' }, /changed: give a list/],
    ]) {
      const r = await s.card(b)
      assert.equal(r.status, 400, b.id)
      assert.match(r.body.error, why)
    }
    for (const k of ['task', 'line', 'thread']) {
      const r = await s.call('lanes', { mega: 'M', agent: 'w', [k]: { x: 1 } })
      assert.equal(r.status, 400, k)
      assert.match(r.body.error, new RegExp(`${k} must be text`))
    }
    assert.equal((await s.card({ id: 'ok', proof: [{ text: 'Ran the tests', url: 'https://example.invalid/run' }] })).status, 200)
    await s.stop()
    const t = Date.now() - 60e3
    s = await serve(dir, { lanes: { w: { agent: 'w', mega: 'M', task: { x: 1 }, status: 'working' } }, threads: {}, messages: [],
      cards: [{ id: 'gone', agent: 'w', mega: 'M', kind: 'note', title: 'Old', question: 'Ok?', status: 'needs-you', createdAt: t, archived: 'done', archivedAt: t + 1 }] })
    assert.ok(s.up, s.log())
    assert.equal((await s.card({ id: 'next', agent: 'w' })).status, 200)
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a card or a message over 1 MB is refused with what to send instead, and closed cards leave the data file after 30 days', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const day = 86400e3, now = Date.now()
  const closed = (id, ago) => ({ id, agent: 'w', mega: 'M', kind: 'note', title: id, question: 'Ok?', status: 'needs-you', createdAt: now - ago - 1, archived: 'done', archivedAt: now - ago })
  const s = await serve(dir, { lanes: {}, threads: {}, cards: [closed('old', 40 * day), closed('recent', day)], messages: [{ id: 'm1', cardId: 'old', from: 'person', text: 'old words', at: now - 40 * day }, { id: 'm2', cardId: 'recent', from: 'person', text: 'recent words', at: now - day }] })
  try {
    const kept = JSON.parse(fs.readFileSync(s.env.CENTER_FILE, 'utf8'))
    assert.deepEqual(kept.cards.map(c => c.id), ['recent'])
    assert.deepEqual(kept.messages.map(m => m.id), ['m2'])
    const big = await s.card({ id: 'big', extra: 'x'.repeat(2e6) })
    assert.equal(big.status, 413)
    assert.match(big.body.error, /give its path/)
    assert.equal((await s.card({ id: 'small' })).status, 200)
    const said = await s.call('messages', { cardId: 'small', text: 'x'.repeat(2e6) })
    assert.equal(said.status, 413)
    assert.match(said.body.error, /give its path/)
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a card never shows or writes a file through a symbolic link, and a video path that climbs out of the videos folder is copied like any other', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const kept0 = path.join(dir, 'private.txt'), at = n => path.join(dir, n)
  fs.writeFileSync(kept0, 'private words')
  for (const n of ['k.md', 'k.csv', 'k.stl', 'k.webm', 'k.html']) fs.symlinkSync(kept0, at(n))
  fs.writeFileSync(at('doc.md'), '# Doc\n\nFirst part.\n')
  fs.writeFileSync(at('rows.csv'), 'a,b\n1,2\n')
  fs.mkdirSync(at('real'))
  fs.writeFileSync(at('real/v.webm'), 'the video')
  const s = await serve(dir)
  try {
    for (const [b, n] of [[{ kind: 'doc', file: at('k.md') }, 'k.md'], [{ kind: 'sheet', file: at('k.csv') }, 'k.csv'], [{ kind: 'model', file: at('k.stl') }, 'k.stl'], [{ kind: 'video', videos: [{ label: 'After', file: at('k.webm') }] }, 'k.webm']]) {
      const r = await s.card({ id: n.replace('.', '-'), ...b })
      assert.equal(r.status, 400, n)
      assert.match(r.body.error, /is a symbolic link\. Give the path of the file itself/)
    }
    fs.mkdirSync(path.join(dir, 'videos'))
    const climbs = `${path.join(dir, 'videos')}/../real/v.webm`
    assert.equal((await s.card({ id: 'v', kind: 'video', videos: [{ label: 'After', file: climbs }] })).status, 200)
    const copy = (await s.get('state')).body.cards.find(c => c.id === 'v').videos[0].file
    assert.ok(copy.startsWith(path.join(dir, 'videos') + path.sep) && !copy.includes('..'), copy)
    fs.rmSync(at('real/v.webm')); fs.symlinkSync(kept0, at('real/v.webm'))
    assert.equal(await fetch(`${s.api}/video/v/0`).then(r => r.text()), 'the video')
    fs.rmSync(copy); fs.symlinkSync(kept0, copy)
    assert.equal((await fetch(`${s.api}/video/v/0`)).status, 404)
    assert.equal((await s.card({ id: 'rows', kind: 'sheet', file: at('rows.csv') })).status, 200)
    const sheet = (await s.get('state')).body.cards.find(c => c.id === 'rows').file
    fs.rmSync(sheet); fs.symlinkSync(at('k.csv'), sheet)
    assert.equal((await s.get('sheet/rows')).status, 404)
    assert.equal((await s.card({ id: 'doc', kind: 'doc', file: at('doc.md') })).status, 200)
    fs.rmSync(at('doc.md')); fs.symlinkSync(kept0, at('doc.md'))
    assert.equal((await s.get('doc/doc')).status, 404)
    assert.equal((await s.call('doc/doc', { start: 0, was: 'private words', now: 'overwritten' })).status, 404)
    assert.equal(fs.readFileSync(kept0, 'utf8'), 'private words')
    fs.writeFileSync(at('look.json'), JSON.stringify({ id: 'look', mega: 'M', agent: 'w', kind: 'variants', title: 'Looks', question: 'Which?', round: 1, options: [{ label: '1', pane: { htmlFile: 'k.html' } }, { label: '2', pane: { html: '<p>2</p>' } }] }))
    const cli = await new Promise(r => { const p = spawn(path.join(root, 'bin/activity-center'), ['post', at('look.json')], { env: s.env }); let err = ''; p.stderr.on('data', d => err += d); p.on('close', code => r({ code, err })) })
    assert.equal(cli.code, 1)
    assert.match(cli.err, /k\.html is a symbolic link/)
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('saving a doc card never writes through a file planted beside the document', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const file = path.join(dir, 'story.md'), victim = path.join(dir, 'victim.txt')
  fs.writeFileSync(file, '# Story\n\nFirst part.\n')
  fs.writeFileSync(victim, 'untouched')
  const s = await serve(dir)
  try {
    assert.equal((await s.card({ id: 'd', kind: 'doc', file })).status, 200)
    fs.symlinkSync(victim, `${file}.${s.pid}.tmp`)
    const text = (await s.get('doc/d')).body.text
    assert.equal((await s.call('doc/d', { start: text.indexOf('First'), was: 'First part.\n', now: 'Changed.\n' })).status, 200)
    assert.equal(fs.readFileSync(victim, 'utf8'), 'untouched')
    assert.equal(fs.readFileSync(file, 'utf8'), '# Story\n\nChanged.\n')
    assert.ok(!fs.lstatSync(file).isSymbolicLink())
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a name or id that could break a printed command, or that names a built-in of JavaScript, is refused with what to send instead', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const s = await serve(dir)
  try {
    for (const b of [{ agent: 'w"; touch x; "' }, { mega: 'M`id`' }, { id: '$(id)' }, { id: 'a\nb' }, { agent: 'a\\b' }, { agent: 'x'.repeat(81) }]) {
      const r = await s.card(b)
      assert.equal(r.status, 400, JSON.stringify(b))
      assert.match(r.body.error, /Send a plain name/)
    }
    for (const b of [{ agent: '__proto__' }, { mega: 'constructor' }, { id: '..' }]) {
      const r = await s.card(b)
      assert.equal(r.status, 400, JSON.stringify(b))
      assert.match(r.body.error, /reserved name\. Send another name/)
    }
    assert.equal((await s.call('lanes', { mega: 'M', agent: 'constructor' })).status, 400)
    assert.equal((await s.call('lanes', { mega: 'M', agent: 'w|x' })).status, 400)
    assert.equal((await s.call('inbox?agent=__proto__', {})).status, 400)
    assert.equal((await s.call('messages', { to: 'a;b', text: 'hi' })).status, 400)
    assert.equal((await s.card({ id: 'Raise prices 5%', agent: 'Raise prices 5%', mega: 'Pricing #12' })).status, 200)
    assert.deepEqual(Object.keys((await s.get('state')).body.lanes), ['Raise prices 5%'])
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('two agents cannot share one open row, and a closed row can start again under another manager', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const s = await serve(dir)
  try {
    assert.equal((await s.call('lanes', { mega: 'M1', agent: 'w' })).status, 200)
    const lane = await s.call('lanes', { mega: 'M2', agent: 'w' })
    assert.equal(lane.status, 409)
    assert.match(lane.body.error, /open under the manager "M1".*Send another agent name, or send mega "M1"/)
    assert.equal((await s.card({ id: 'c', mega: 'M2', agent: 'w' })).status, 409)
    assert.equal((await s.get('state')).body.lanes.w.mega, 'M1')
    assert.equal((await s.call('done', { agent: 'w' })).status, 200)
    assert.equal((await s.call('lanes', { mega: 'M2', agent: 'w' })).status, 200)
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a page on another site cannot load a card\'s video or read the Activity Center, and a live app keeps its own content policy', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const app = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "script-src 'none'; frame-ancestors 'none'" }); res.end('<html><head></head><body>app</body></html>') }).listen(0, '127.0.0.1')
  await new Promise(r => app.on('listening', r))
  const file = path.join(dir, 'v.webm')
  fs.writeFileSync(file, 'the video')
  const s = await serve(dir)
  const get = (port, p, headers) => new Promise((r, j) => http.get({ host: '127.0.0.1', port, path: p, headers }, res => { res.resume(); res.on('end', () => r(res)) }).on('error', j))
  try {
    assert.equal((await s.card({ id: 'v', kind: 'video', videos: [{ label: 'After', file }] })).status, 200)
    const host = `v1.ac.localhost:${s.env.CENTER_PORT}`
    assert.equal((await get(s.env.CENTER_PORT, '/api/video/v/0', { host, 'sec-fetch-site': 'cross-site' })).statusCode, 403)
    assert.equal((await get(s.env.CENTER_PORT, '/api/state', { host: `127.0.0.1:${s.env.CENTER_PORT}`, 'sec-fetch-site': 'cross-site' })).statusCode, 403)
    assert.equal((await get(s.env.CENTER_PORT, '/api/video/v/0', { host, 'sec-fetch-site': 'same-site' })).statusCode, 200)
    const port = app.address().port
    assert.equal((await s.card({ id: 'a', pane: { url: `http://localhost:${port}/` } })).status, 200)
    const framed = await get(s.env.CENTER_FRAME_PORT, '/', { host: `p${port}.ac.localhost:${s.env.CENTER_FRAME_PORT}` })
    assert.equal(framed.headers['content-security-policy'], `script-src 'none'; frame-ancestors http://ac.localhost:${s.env.CENTER_UI_PORT}`)
  } finally { await s.stop(); app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('ac demo links no card to the thread of the agent that ran it, and a data file of the wrong shape is kept aside', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const s = await serve(dir, { lanes: [], cards: {}, messages: 'x', threads: {} })
  try {
    assert.ok(s.up, s.log())
    assert.ok(fs.readdirSync(dir).some(f => f.startsWith('center.json.broken-')))
    const code = await new Promise(r => spawn(path.join(root, 'bin/activity-center'), ['demo'], { env: { ...s.env, CENTER_THREAD: 'my-thread' } }).on('close', r))
    assert.equal(code, 0)
    const state = (await s.get('state')).body
    assert.ok(state.cards.length >= 9)
    assert.ok(!Object.values(state.threads).includes('my-thread'), JSON.stringify(state.threads))
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('the page refuses to be framed by another page', { timeout: 30000 }, async () => {
  const port = await freePort()
  const vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort'], { cwd: root, env: { ...process.env, CENTER_PORT: String(await freePort()) } })
  try {
    let r
    for (let i = 0; i < 100 && !r; i++) { r = await fetch(`http://localhost:${port}/`).catch(() => null); if (!r) await new Promise(ok => setTimeout(ok, 100)) }
    assert.equal(r?.headers.get('content-security-policy'), "frame-ancestors 'none'")
  } finally { vite.kill() }
})
