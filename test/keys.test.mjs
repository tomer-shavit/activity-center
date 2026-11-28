import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.localStorage = { getItem: () => null, setItem: () => {} }
const { pressOrHold } = await import('../src/store.js')

test('a short Space press plays or pauses, a held Space plays fast until it is let go', async () => {
  const seen = [], wait = ms => new Promise(r => setTimeout(r, ms))
  const space = pressOrHold(40)
  space.down(() => seen.push('fast'))
  await wait(10)
  space.up(() => seen.push('toggle'), () => seen.push('normal'))
  assert.deepEqual(seen, ['toggle'])
  space.down(() => seen.push('fast'))
  await wait(80)
  assert.deepEqual(seen, ['toggle', 'fast'])
  space.up(() => seen.push('toggle'), () => seen.push('normal'))
  assert.deepEqual(seen, ['toggle', 'fast', 'normal'])
  space.up(() => seen.push('toggle'), () => seen.push('normal'))
  assert.deepEqual(seen, ['toggle', 'fast', 'normal'])
})

test('Yes holds as Undo for 1.5 seconds, then sends and moves on, Undo in that time sends nothing, and a held card leaves the waiting list', async t => {
  const { hold, dropHolds, unanswered, holdsNow } = await import('../src/store.js')
  const sent = [], moved = [], cards = [{ id: 'a' }, { id: 'b' }]
  globalThis.fetch = async (path, init) => { sent.push(JSON.parse(init.body).text); return { ok: true, status: 200, json: async () => ({}) } }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate) }
  hold('a:yes', { cardId: 'a', text: 'Yes' }, () => moved.push('a'), '/api/messages', 'Yes')
  assert.deepEqual(unanswered(cards, holdsNow()).map(c => c.id), ['b'])
  t.mock.timers.tick(1000)
  dropHolds('a')
  t.mock.timers.tick(5000)
  await settle()
  assert.deepEqual([sent, moved], [[], []])
  assert.deepEqual(unanswered(cards, holdsNow()).map(c => c.id), ['a', 'b'])
  hold('a:yes', { cardId: 'a', text: 'Yes' }, () => moved.push('a'), '/api/messages', 'Yes')
  t.mock.timers.tick(1500)
  await settle()
  assert.deepEqual([sent, moved], [['Yes'], ['a']])
  hold('pick:b', { cardId: 'b', verdict: 'pick:1', text: '' }, () => moved.push('b'), '/api/messages', 'Option 1')
  assert.deepEqual(unanswered(cards, holdsNow()).map(c => c.id), ['a'])
  dropHolds('b')
})

test('a key from a look reaches the Activity Center only while that look has focus', async () => {
  const got = [], on = {}
  Object.assign(globalThis, { window: globalThis, __FRAME_PORT__: 4749, document: { activeElement: null }, KeyboardEvent: class { constructor(type, o) { Object.assign(this, { type }, o) } }, dispatchEvent: e => { got.push(e.key); return true } })
  const added = globalThis.addEventListener
  globalThis.addEventListener = (type, f) => { on[type] = f }
  try {
    const { frames } = await import('../src/store.js?focus')
    const look = { contentWindow: {}, blur() {} }, other = { contentWindow: {}, blur() {} }
    frames.set('c1:look 1', look); frames.set('c2:look 1', other)
    const press = key => on.message({ data: { center: 'key', key }, source: look.contentWindow, origin: 'null' })
    press('k')
    document.activeElement = other
    press('s')
    document.activeElement = look
    press('j')
    assert.deepEqual(got, ['j'])
  } finally { globalThis.addEventListener = added; for (const k of ['window', '__FRAME_PORT__', 'document', 'KeyboardEvent', 'dispatchEvent']) delete globalThis[k] }
})
