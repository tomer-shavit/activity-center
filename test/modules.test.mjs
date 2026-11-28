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
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
const ab = (env, ...args) => new Promise(r => { const p = spawn(path.join(root, 'bin/activity-center'), args, { env }); let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('close', code => r({ code, out, err })) })
const json = async (env, ...args) => { const r = await ab(env, ...args); assert.equal(r.code, 0, r.err); return JSON.parse(r.out) }

test('a module in CENTER_MODULES replaces the built-in tasks module, and tasks prints its list and one task', async () => {
  const dir = scratch()
  try {
    fs.writeFileSync(path.join(dir, 'mine.mjs'), `const all = [{ id: 'T-1', title: 'Fix the login', url: 'https://tasks.example/T-1', state: 'OPEN' }]
export default async center => center.tasks({ name: 'mine', list: async () => all, get: async id => ({ ...all.find(t => t.id === id), body: 'Steps to fix it' }) })`)
    const env = { ...process.env, HOME: dir, CENTER_FILE: path.join(dir, 'center.json'), CENTER_MODULES: path.join(dir, 'mine.mjs') }
    assert.deepEqual(await json(env, 'tasks'), [{ id: 'T-1', title: 'Fix the login', url: 'https://tasks.example/T-1', state: 'OPEN' }])
    assert.equal((await json(env, 'tasks', 'T-1')).body, 'Steps to fix it')
    fs.writeFileSync(path.join(dir, 'broken.mjs'), `export default () => { throw new Error('boom') }`)
    const r = await ab({ ...env, CENTER_MODULES: path.join(dir, 'broken.mjs') }, 'tasks')
    assert.equal(r.code, 1)
    assert.match(r.err, /broken\.mjs.*boom/)
    fs.writeFileSync(path.join(dir, 'half.mjs'), `export default center => center.sandbox({ name: 'half', start: async () => ({}) })`)
    const h = await ab({ ...env, CENTER_MODULES: path.join(dir, 'half.mjs') }, 'tasks')
    assert.equal(h.code, 1)
    assert.match(h.err, /half\.mjs.*sandbox has no enter/)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('the built-in sandbox starts the CENTER_SANDBOX_CMD app on a free port, lists it, and stops it', { timeout: 30000 }, async () => {
  const dir = scratch()
  const env = { ...process.env, HOME: dir, CENTER_FILE: path.join(dir, 'center.json'), CENTER_MODULES: path.join(root, 'modules/local-sandbox.mjs'), CENTER_SANDBOX_CMD: `node -e "require('http').createServer((q, s) => s.end(process.cwd())).listen(process.env.PORT)"` }
  try {
    const s = await json(env, 'sandbox', 'start', '--dir', dir, '--name', 'one')
    assert.equal(s.id, 'one')
    assert.equal(await fetch(s.url).then(r => r.text()), fs.realpathSync(dir))
    assert.deepEqual(await json(env, 'sandbox', 'list'), [{ id: 'one', port: s.port, url: s.url, dir }])
    await json(env, 'sandbox', 'stop', 'one')
    assert.deepEqual(await json(env, 'sandbox', 'list'), [])
    await new Promise(r => setTimeout(r, 300))
    assert.equal(await fetch(s.url).then(() => 'up', () => 'down'), 'down')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('the frame proxy sends a live pane in through the sandbox module, at the path the module names', { timeout: 30000 }, async () => {
  const dir = scratch()
  fs.writeFileSync(path.join(dir, 'enter.mjs'), `export default center => center.sandbox({ name: 'signs-in', start: async () => ({}), stop: async () => {}, list: async () => [], enter: ({ port, path }) => path === '/out' ? 'https://outside.example/' : path === '/slashes' ? '/.//outside.example/x' : '/sign-in?port=' + port + '&to=' + encodeURIComponent(path) })`)
  const env = { ...process.env, HOME: dir, CENTER_MODULES: path.join(dir, 'enter.mjs'), CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_WAKE: 'off', CENTER_THREAD: '' }
  const app = http.createServer((q, s) => s.end('app')).listen(0, '127.0.0.1')
  await new Promise(r => app.on('listening', r))
  const port = app.address().port
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('frame proxy') && r()))
    const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env })
    p.stdin.end(JSON.stringify({ id: 'c1', mega: 'solo-t', agent: 'solo-t', kind: 'note', title: 'The app shows it', question: 'Is this right?', pane: { app: port, path: '/orders/7?tab=a' } }))
    await new Promise(r => p.on('close', r))
    const enter = next => new Promise((r, j) => http.get({ host: '127.0.0.1', port: env.CENTER_FRAME_PORT, path: `/.activity-center/enter?next=${encodeURIComponent(next)}`, headers: { host: `p${port}.ac.localhost:${env.CENTER_FRAME_PORT}` } }, r).on('error', j))
    const res = await enter('/orders/7?tab=a')
    assert.equal(res.statusCode, 302)
    const own = `http://p${port}.ac.localhost:${env.CENTER_FRAME_PORT}`
    assert.equal(res.headers.location, `${own}/sign-in?port=${port}&to=${encodeURIComponent('/orders/7?tab=a')}`)
    assert.ok((await enter('/slashes')).headers.location.startsWith(own + '/'))
    assert.equal((await enter('/out')).statusCode, 502)
    assert.equal((await enter('/search?q=\u05e9')).statusCode, 302)
  } finally { server.kill(); app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a pane given as a local link loads through the frame proxy, so keys pressed inside it reach the Activity Center', { timeout: 30000 }, async () => {
  const dir = scratch()
  const env = { ...process.env, HOME: dir, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_WAKE: 'off', CENTER_THREAD: '' }
  const app = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(`<html><head></head><body>${q.url}</body></html>`) }).listen(0, '127.0.0.1')
  await new Promise(r => app.on('listening', r))
  const port = app.address().port
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('frame proxy') && r()))
    const page = () => new Promise((r, j) => http.get({ host: '127.0.0.1', port: env.CENTER_FRAME_PORT, path: '/look?n=2', headers: { host: `p${port}.ac.localhost:${env.CENTER_FRAME_PORT}` } }, res => { let t = ''; res.on('data', d => t += d); res.on('end', () => r({ code: res.statusCode, text: t })) }).on('error', j))
    assert.equal((await page()).code, 403)
    const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env })
    p.stdin.end(JSON.stringify({ id: 'c1', mega: 'solo-t', agent: 'solo-t', kind: 'variants', title: 'Two looks', question: 'Which look?', round: 1, options: [{ label: '1', pane: { url: `http://localhost:${port}/look?n=1` } }, { label: '2', pane: { url: `http://127.0.0.1:${port}/look?n=2` } }] }))
    await new Promise(r => p.on('close', r))
    const got = await page()
    assert.equal(got.code, 200)
    assert.match(got.text, /\/look\?n=2/)
    assert.match(got.text, /center: 'key'/)
  } finally { server.kill(); app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('the server restarts itself when its own code changes', { timeout: 30000 }, async () => {
  const copy = scratch()
  for (const f of ['server.mjs', 'src', 'plugins', 'modules', 'package.json']) fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true })
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(copy, 'node_modules'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_FILE: path.join(copy, 'center.json'), CENTER_MODULES: '', HOME: copy, CENTER_THREAD: '' }
  const log = path.join(copy, 'server.log'), out = fs.openSync(log, 'a')
  const first = spawn('node', ['server.mjs'], { cwd: copy, env, stdio: ['ignore', out, out] })
  const started = n => fs.readFileSync(log, 'utf8').split('activity center api').length - 1 >= n
  const until = async ok => { for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 100)); assert.ok(ok(), fs.readFileSync(log, 'utf8')) }
  try {
    await until(() => started(1))
    const file = path.join(copy, 'src/geometry.js'), good = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(file, good + '\n}{')
    await until(() => /the new code did not start, so the old code keeps running/.test(fs.readFileSync(log, 'utf8')))
    assert.ok((await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`)).ok)
    fs.writeFileSync(file, good)
    await until(() => started(2))
    assert.ok((await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`)).ok)
  } finally {
    first.kill()
    await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).catch(() => {})
    spawn('sh', ['-c', `lsof -ti tcp:${env.CENTER_PORT} -sTCP:LISTEN | xargs kill`]).on('close', () => {})
  }
})

test('a modules folder beside the Activity Center loads only when no one else can write to it', { timeout: 30000 }, async () => {
  const dir = scratch(), home = path.join(dir, 'ac'), beside = path.join(dir, 'activity-center-modules')
  for (const f of ['src', 'modules']) fs.cpSync(path.join(root, f), path.join(home, f), { recursive: true })
  fs.mkdirSync(beside)
  fs.writeFileSync(path.join(beside, 'beside.mjs'), `export default center => center.tasks({ name: 'beside', list: async () => [], get: async () => ({}) })`)
  const name = () => new Promise(r => { const p = spawn(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(path.join(home, 'src/modules.mjs'))}); console.log((await m.loadModules()).tasks.name)`], { env: { ...process.env, HOME: dir, CENTER_MODULES: '' } }); let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('close', () => r({ out: out.trim(), err })) })
  try {
    fs.chmodSync(beside, 0o777)
    const open = await name()
    assert.notEqual(open.out, 'beside')
    assert.match(open.err, /skipped the modules in .*activity-center-modules\/?: the folder must belong to you, and no one else may write to it/)
    fs.chmodSync(beside, 0o755); fs.chmodSync(path.join(beside, 'beside.mjs'), 0o666)
    assert.notEqual((await name()).out, 'beside')
    fs.chmodSync(path.join(beside, 'beside.mjs'), 0o644)
    assert.equal((await name()).out, 'beside')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('with no wake module the person\'s words wake nobody and their message carries no wake state, and a wake module with no send stops the Activity Center', { timeout: 30000 }, async () => {
  const dir = scratch()
  const env = { ...process.env, HOME: dir, CENTER_MODULES: '', CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_WAKE_SECONDS: '0.2', CENTER_THREAD: 'my-thread' }
  delete env.CENTER_WAKE
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  let log = ''
  server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d)
  try {
    await new Promise(r => server.stdout.on('data', () => log.includes('activity center api') && r()))
    const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env })
    p.stdin.end(JSON.stringify({ id: 'c1', mega: 'solo-w', agent: 'solo-w', kind: 'note', title: 'Wake nobody', question: 'Is this right?' }))
    await new Promise(r => p.on('close', r))
    const state = () => fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    assert.equal((await state()).threads['solo-w'], 'my-thread')
    const m = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId: 'c1', text: 'anyone there?' }) }).then(r => r.json())
    await new Promise(r => setTimeout(r, 1500))
    assert.equal('wake' in (await state()).messages.find(x => x.id === m.id), false)
    assert.doesNotMatch(log, /wake/)
    assert.deepEqual((await json(env, 'inbox', '--agent', 'solo-w')).map(x => x.text), ['anyone there?'])
    fs.writeFileSync(path.join(dir, 'half.mjs'), `export default center => center.wake({ name: 'half' })`)
    const h = await ab({ ...env, CENTER_MODULES: path.join(dir, 'half.mjs') }, 'tasks')
    assert.equal(h.code, 1)
    assert.match(h.err, /half\.mjs.*wake has no send/)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})
