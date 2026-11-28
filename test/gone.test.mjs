import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

test('a card leaves the Activity Center once no agent of it is connected, and stays while its manager listens or it waits on or was just answered by the person', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_GONE_MINUTES: '0.01', CENTER_SWEEP_SECONDS: '1', CENTER_THREAD: '' }
  const ab = (...args) => spawn(path.join(root, 'bin/activity-center'), args, { env })
  const send = card => new Promise(r => { const p = ab('post', '-'); p.on('close', r); p.stdin.end(JSON.stringify({ question: 'Is this right?', ...card })) })
  const post = async ({ status, ...card }) => { await send(card); if (status && status !== 'needs-you') await send({ ...card, status }) }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const listen = ab('listen', '--mega', 'Here')
    await post({ id: 'dead', mega: 'Left', agent: 'w1', kind: 'note', title: 'Nobody works on this', status: 'fyi' })
    await post({ id: 'live', mega: 'Here', agent: 'w2', kind: 'note', title: 'Its manager listens', status: 'fyi' })
    await post({ id: 'asks', mega: 'Left', agent: 'w3', kind: 'note', title: 'Waits on the person', status: 'needs-you' })
    await post({ id: 'answered', mega: 'Left', agent: 'w4', kind: 'note', title: 'The person answered it' })
    await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId: 'answered', text: 'yes' }) })
    let s
    for (const end = Date.now() + 20000; Date.now() < end; await new Promise(r => setTimeout(r, 500))) {
      s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
      if (!s.cards.some(c => c.id === 'dead')) break
    }
    await new Promise(r => setTimeout(r, 1500))
    s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    listen.kill()
    assert.deepEqual(s.cards.map(c => c.id).sort(), ['answered', 'asks', 'live'])
    assert.equal(s.lanes.w1.status, 'closed')
    assert.notEqual(s.lanes.w2.status, 'closed')
    assert.notEqual(s.lanes.w3.status, 'closed')
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a merged pull request takes a solo session card off the Activity Center only when it waits for nothing but the merge, and a card that asks the person something stays', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  fs.mkdirSync(path.join(dir, 'bin'))
  fs.writeFileSync(path.join(dir, 'bin/gh'), `#!/bin/sh\n[ -f ${path.join(dir, 'merged')} ] && echo MERGED || echo OPEN\n`, { mode: 0o755 })
  const env = { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_SWEEP_SECONDS: '1', CENTER_THREAD: '' }
  const send = card => new Promise(r => { const p = spawn(path.join(root, 'bin/activity-center'), ['post', '-'], { env }); p.on('close', r); p.stdin.end(JSON.stringify({ question: 'Is this right?', ...card })) })
  const post = async ({ status, ...card }) => { await send(card); if (status && status !== 'needs-you') await send({ ...card, status }) }
  const pr = 'https://github.com/o/r/pull/1'
  const shown = { kind: 'timeline', events: [{ id: 'e1', at: '2026-01-01T00:00:00Z', who: 'Dana', what: 'Merged it' }] }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    await post({ id: 'answered', mega: 'solo-b', agent: 'solo-b', ...shown, title: 'The person wrote here', pr, status: 'fyi' })
    await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/messages`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://ac.localhost:${env.CENTER_UI_PORT}` }, body: JSON.stringify({ cardId: 'answered', text: 'wait' }) })
    await post({ id: 'worker', mega: 'M', agent: 'w1', ...shown, title: 'A worker waits on the person', pr })
    await post({ id: 'solo', mega: 'solo-a', agent: 'solo-a', ...shown, title: 'Solo work merged', pr, endsOnMerge: true })
    await post({ id: 'ask', mega: 'solo-d', agent: 'solo-d', kind: 'decision', title: 'Deploy this?', question: 'Deploy this merged change?', options: [{ label: 'Deploy' }, { label: 'Not now' }], pr })
    await post({ id: 'waits', mega: 'solo-c', agent: 'solo-c', kind: 'note', title: 'Still waits on the person' })
    await post({ id: 'merged', mega: 'solo-c', agent: 'solo-c', ...shown, title: 'Merged', pr, endsOnMerge: true })
    await post({ id: 'asked', mega: 'solo-e', agent: 'solo-e', ...shown, title: 'Merged. Deploy now?', pr, endsOnMerge: true })
    await new Promise(r => { const p = spawn(path.join(root, 'bin/activity-center'), ['say', '--card', 'asked', '--text', 'Deploy now?', '--needs-you'], { env }); p.on('close', r) })
    await post({ id: 'plain', mega: 'solo-f', agent: 'solo-f', ...shown, title: 'Pick one look', pr })
    await post({ id: 'reposted', mega: 'solo-g', agent: 'solo-g', ...shown, title: 'Merge me', pr, endsOnMerge: true })
    await post({ id: 'reposted', mega: 'solo-g', agent: 'solo-g', ...shown, title: 'Deploy now?', pr })
    await post({ id: 'w-merge', mega: 'M2', agent: 'w2', ...shown, title: 'Worker merge', pr, endsOnMerge: true })
    await post({ id: 'w-fyi', mega: 'M2', agent: 'w2', kind: 'note', title: 'Worker note', status: 'fyi' })
    fs.writeFileSync(path.join(dir, 'merged'), '')
    let s
    for (const end = Date.now() + 20000; Date.now() < end; await new Promise(r => setTimeout(r, 500))) {
      s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
      if (!s.cards.some(c => c.id === 'solo')) break
    }
    await new Promise(r => setTimeout(r, 1500))
    s = await fetch(`http://127.0.0.1:${env.CENTER_PORT}/api/state`).then(r => r.json())
    assert.deepEqual(s.cards.map(c => c.id).sort(), ['answered', 'ask', 'asked', 'plain', 'reposted', 'w-fyi', 'waits', 'worker'])
    assert.equal(s.lanes.w2.status, 'working')
    assert.equal(s.lanes['solo-a'].status, 'closed')
    assert.equal(s.lanes['solo-c'].status, 'needs-you')
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})
