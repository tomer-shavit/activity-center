import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

test('a variants option carries its own video and live app, checked like a video card', { timeout: 90000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const ff = (out, src) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', src, '-t', '2', '-pix_fmt', 'yuv420p', path.join(dir, out)])
  ff('a.mp4', 'testsrc=size=320x240:rate=30')
  ff('b.mp4', 'testsrc=size=320x240:rate=25')
  ff('still.mp4', 'testsrc=size=320x240:rate=2')
  const post = card => new Promise(r => {
    const file = path.join(dir, `${card.id}.json`)
    fs.writeFileSync(file, JSON.stringify({ question: 'Which look?', ...card }))
    const p = spawn(path.join(root, 'bin/activity-center'), ['post', file], { env })
    let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d)
    p.on('close', code => r({ code, out }))
  })
  const base = { mega: 'M', agent: '#1', kind: 'variants', title: 'Pick a chip look' }
  const live = label => ({ app: 3999, path: '/q', try: [`Click look ${label}`, 'Check the chip appears'] })
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const api = `http://127.0.0.1:${env.CENTER_PORT}`

    const ok = await post({ ...base, id: 'looks', options: [{ label: 'A', video: 'a.mp4', pane: live('A') }, { label: 'B', video: 'b.mp4', pane: live('B') }] })
    assert.equal(ok.code, 0, ok.out)
    const card = (await fetch(`${api}/api/state`).then(r => r.json())).cards.find(c => c.id === 'looks')
    assert.ok(card.options[1].video.startsWith(path.join(dir, 'videos') + path.sep))
    assert.equal(path.basename(card.options[1].video), 'b.mp4')
    assert.ok(card.options[1].mtime > 0)
    const served = await fetch(`${api}/api/video/looks/1`)
    assert.equal(served.status, 200)
    assert.equal(served.headers.get('content-type'), 'video/mp4')
    assert.equal((await served.arrayBuffer()).byteLength, fs.statSync(path.join(dir, 'b.mp4')).size)

    const stills = await post({ ...base, id: 'stills', options: [{ label: 'A', video: 'a.mp4' }, { label: 'B', video: 'still.mp4' }] })
    assert.notEqual(stills.code, 0)
    assert.match(stills.out, /video B: it plays 2 frames a second/)

    const noTry = await post({ ...base, id: 'notry', options: [{ label: 'A', video: 'a.mp4', pane: { app: 3999, path: '/q' } }, { label: 'B', video: 'b.mp4' }] })
    assert.notEqual(noTry.code, 0)
    assert.match(noTry.out, /option A: pane.try is 1 to 5 plain steps/)

    const empty = await post({ ...base, id: 'empty', options: [{ label: 'A', note: 'x' }, { label: 'B', video: 'b.mp4' }] })
    assert.notEqual(empty.code, 0)
    assert.match(empty.out, /option A: give it a video file, its live pane, or both/)

    const five = await post({ ...base, id: 'five', options: ['A', 'B', 'C', 'D', 'E'].map(label => ({ label, video: 'a.mp4' })) })
    assert.notEqual(five.code, 0)
    assert.match(five.out, /a variants card needs 2 to 4 options/)

    const old = await post({ ...base, id: 'old', options: [{ label: 'A', pane: { app: 3999, path: '/a' } }, { label: 'B', pane: { url: 'http://localhost:3999/b' } }] })
    assert.equal(old.code, 0, old.out)
    assert.equal((await fetch(`${api}/api/video/old/0`)).status, 404)
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})
