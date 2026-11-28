import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { follow, partsOf } from '../plugins/doc/follow.js'

const root = path.resolve(import.meta.dirname, '..')
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

test('a person and an agent write one document on a doc card', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-center-'))
  const file = path.join(dir, 'story.md')
  fs.writeFileSync(file, '# Story\n\nFirst part.\n\nSecond part.\n')
  const env = { ...process.env, CENTER_PORT: String(await freePort()), CENTER_FRAME_PORT: String(await freePort()), CENTER_UI_PORT: String(await freePort()), CENTER_FILE: path.join(dir, 'center.json'), CENTER_THREAD: '' }
  const server = spawn('node', ['server.mjs'], { cwd: root, env })
  const api = `http://127.0.0.1:${env.CENTER_PORT}/api`
  const json = r => r.json().then(body => ({ status: r.status, body }))
  const post = (at, body) => fetch(`${api}/${at}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(json)
  const card = { mega: 'M', agent: 'w1', kind: 'doc', title: 'The story', question: 'Is this the story?' }
  try {
    await new Promise(r => server.stdout.on('data', d => String(d).includes('activity center api') && r()))
    const noFile = await post('cards', { ...card, id: 'n', file: path.join(dir, 'missing.md') })
    assert.equal(noFile.status, 400)
    assert.match(noFile.body.error, /\.md file/)
    assert.equal((await post('cards', { ...card, id: 'd', file })).status, 200)

    const first = await fetch(`${api}/doc/d`).then(json)
    assert.equal(first.body.text, '# Story\n\nFirst part.\n\nSecond part.\n')
    assert.deepEqual((await fetch(`${api}/doc/d?at=${first.body.at}`).then(json)).body, { same: true })

    const start = first.body.text.indexOf('First part.')
    const mine = await post('doc/d', { start, was: 'First part.\n', now: 'First part, by the person.\n' })
    assert.equal(mine.status, 200)
    assert.equal(fs.readFileSync(file, 'utf8'), '# Story\n\nFirst part, by the person.\n\nSecond part.\n')

    fs.writeFileSync(file, '# Story\n\nFirst part, by the agent.\n\nSecond part.\n')
    const late = await post('doc/d', { start, was: 'First part, by the person.\n', now: 'Mine again.\n' })
    assert.equal(late.status, 409)
    assert.equal(fs.readFileSync(file, 'utf8'), '# Story\n\nFirst part, by the agent.\n\nSecond part.\n')
    assert.match((await fetch(`${api}/doc/d`).then(json)).body.text, /by the agent/)

    fs.writeFileSync(file, '# Story\n\nAdded above.\n\nFirst part, by the agent.\n\nSecond part.\n\nSecond part.\n')
    const shifted = await post('doc/d', { start, was: 'First part, by the agent.\n', now: 'Mine after all.\n' })
    assert.equal(shifted.status, 200)
    assert.equal(fs.readFileSync(file, 'utf8'), '# Story\n\nAdded above.\n\nMine after all.\n\nSecond part.\n\nSecond part.\n')
    const twice = await post('doc/d', { start: 0, was: 'Second part.\n', now: 'Which one?\n' })
    assert.equal(twice.status, 409)

    fs.writeFileSync(file, '# Story\n\nAdded.\n\nShip it. Not Mine after all.\n')
    const inside = await post('doc/d', { start: 9, was: 'Mine after all.\n', now: 'Typed over.\n' })
    assert.equal(inside.status, 409)
    assert.equal(fs.readFileSync(file, 'utf8'), '# Story\n\nAdded.\n\nShip it. Not Mine after all.\n')
  } finally { server.kill() }
})

test('a part keeps its name when the document changes around it', () => {
  let n = 3
  const fresh = () => ++n
  assert.deepEqual(follow(['head', 'first', 'second'], [1, 2, 3], ['head', 'new', 'first', 'second'], fresh), [1, 4, 2, 3])
  assert.deepEqual(follow(['head', 'first', 'second'], [1, 2, 3], ['head', 'first, reworded', 'second'], fresh), [1, 2, 3])
  assert.deepEqual(follow(['head', 'first', 'second'], [1, 2, 3], ['head', 'second'], fresh), [1, 3])
  assert.deepEqual(follow([], [], ['head'], fresh), [5])
  const texts = md => partsOf(md).map(p => p.text)
  assert.deepEqual(follow(texts('# Story\n\nFirst part.\n\nSecond part.\n'), [1, 2, 3], texts('# Story\n\nFirst part.\n\nSecond part.\n\nThird part.\n'), fresh), [1, 2, 3, 6])
  assert.deepEqual(follow(texts('First part.\n\n## End\n'), [1, 2], texts('First part.\n\n## End\n\nMore.\n'), fresh), [1, 2, 7])
  assert.deepEqual(follow(texts('Head.\n\nFirst part of the story.\n'), [1, 2], texts('Head.\n\nNew on top.\n\nFirst part of the story, reworded.\n'), fresh), [1, 8, 2])
  assert.deepEqual(follow(texts('Head.\n\nOne long part.\n'), [1, 2], texts('Head.\n\nOne long\n\npart.\n'), fresh), [1, 2, 9])
})
