import test from 'node:test'
import assert from 'node:assert/strict'

const card = (id, x, y) => ({ id, type: 'card', cardId: id, x, y, w: 100, h: 100 })
const saved = { 'activity-center-strokes': JSON.stringify([{ id: 'old', at: 1, card: 'a', pts: [[10, 10], [50, 50]] }]) }
globalThis.localStorage = { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v } }
globalThis.document = { body: { dataset: { focus: '1' } } }
globalThis.innerWidth = 1000; globalThis.innerHeight = 800; globalThis.cancelAnimationFrame = () => {}
const { canvas, setBoxes, setCam, toScreen, startStroke, growStroke, endStroke, eraseAt, undoStroke, mark, dropStrokes, placed, strokeBox, hits, setTool, toggleFull } = await import('../src/canvas.js')

const never = () => 0
const draw = (...pts) => { const id = startStroke({ x: pts[0][0], y: pts[0][1] }); growStroke(id, pts.slice(1).map(([x, y]) => ({ x, y }))); endStroke(id); return id }
const at = id => placed(canvas().strokes.find(k => k.id === id))
const reset = () => { dropStrokes(canvas().strokes.map(k => k.id)); setBoxes([], never) }

test('after a reload, a saved drawing shows on its card wherever the card now is', () => {
  setBoxes([card('b', 0, 0), card('a', 0, 300)], never)
  assert.deepEqual(at('old'), [[10, 310], [50, 350]])
})

test('a drawing moves with its card, and a drawing on an empty Activity Center stays put', () => {
  reset()
  setBoxes([card('a', 0, 0), card('b', 200, 0)], never)
  const on = draw([10, 10], [50, 50]), off = draw([500, 500], [520, 520])
  const moved = setBoxes([card('a', 0, 300), card('b', 200, 0)], never)
  assert.deepEqual(moved.get('a'), { dx: 0, dy: 300 })
  assert.deepEqual(at(on), [[10, 310], [50, 350]])
  assert.deepEqual(at(off), [[500, 500], [520, 520]])
  assert.deepEqual(JSON.parse(saved['activity-center-strokes']).map(k => [k.card ?? null, k.pts[0]]), [['a', [10, 10]], [null, [500, 500]]])
})

test('a drawing goes when its card goes, or when the card changed after it was drawn', () => {
  reset()
  setBoxes([card('a', 0, 0), card('b', 200, 0)], never)
  draw([10, 10], [50, 50])
  const b = draw([210, 10], [250, 50])
  setBoxes([card('b', 200, 0)], never)
  assert.deepEqual(canvas().strokes.map(k => k.id), [b])
  setBoxes([card('b', 200, 0)], () => Date.now() + 1000)
  assert.deepEqual(canvas().strokes, [])
})

test('the eraser removes only the drawing it touches, and undo takes back the last stroke, then the erase', () => {
  reset()
  setBoxes([card('a', 0, 1000)], never)
  const a = draw([0, 1000], [100, 1000]), b = draw([0, 200], [100, 200])
  mark()
  eraseAt({ x: 50, y: 1004 })
  assert.deepEqual(canvas().strokes.map(k => k.id), [b])
  draw([0, 400], [100, 400])
  undoStroke()
  assert.deepEqual(canvas().strokes.map(k => k.id), [b])
  undoStroke()
  assert.deepEqual(canvas().strokes.map(k => k.id), [a, b])
  assert.ok(hits(strokeBox(canvas().strokes[1]), { x: 90, y: 150, w: 100, h: 100 }))
})

test('the card a person looks at stays where it is on screen when the Activity Center rearranges', () => {
  reset()
  setBoxes([card('a', 0, 0), card('b', 200, 0)], never)
  setCam({ x: 0, y: 150, z: 2 })
  const spot = id => toScreen(canvas().boxes.find(b => b.id === id))
  const nearest = spot('b')
  setBoxes([card('a', 0, 0), card('new', 200, 0), card('b', 200, 400)], never)
  assert.deepEqual(spot('b'), nearest)
  globalThis.centerAt = 'a'
  const focused = spot('a')
  setBoxes([card('new', 0, 0), card('a', 700, 50), card('b', 200, 400)], never)
  assert.deepEqual(spot('a'), focused)
  setBoxes([card('new', 0, 0), card('a', 700, 50), card('b', 900, 900)], never)
  assert.deepEqual(spot('a'), focused)
  globalThis.centerAt = null
})

test('the tool is one of use the app, pin a note, draw and erase, so a note is never pinned while drawing', () => {
  for (const tool of ['note', 'draw', 'eraser', 'select']) { setTool(tool); assert.equal(canvas().tool, tool) }
  setTool('note')
  setTool('pen')
  assert.equal(canvas().tool, 'note')
  setTool('select')
})

test('a page that cannot go full screen leaves the full screen layout at once, and one that can stays in it', async () => {
  globalThis.window = globalThis
  for (const requestFullscreen of [() => Promise.reject(new Error('denied')), undefined]) {
    document.documentElement = { requestFullscreen }
    toggleFull()
    assert.equal(document.body.dataset.full, '1')
    await new Promise(setImmediate)
    assert.equal(document.body.dataset.full, '')
  }
  document.documentElement = { requestFullscreen: async () => {} }
  toggleFull()
  await new Promise(setImmediate)
  assert.equal(document.body.dataset.full, '1')
})
