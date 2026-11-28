import { useSyncExternalStore } from 'react'
import { setFocus, focusOf } from './store.js'

const KEY = 'activity-center-strokes'
export const PEN = 7
const subs = new Set()
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
let past = []
let st = { cam: { x: 0, y: 0, z: 1 }, tool: 'select', boxes: [], strokes: kept() }
const set = patch => { st = { ...st, ...patch }; subs.forEach(f => f()) }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st.strokes)) } catch {} }

export const canvas = () => st
export const onCanvas = f => { subs.add(f); return () => subs.delete(f) }
export const useCanvas = pick => useSyncExternalStore(onCanvas, () => pick(st))
const TOOLS = ['select', 'note', 'draw', 'eraser']
export const useTool = () => useCanvas(s => s.tool)
export const useNoteMode = () => useCanvas(s => s.tool === 'note')
export const setTool = tool => { if (TOOLS.includes(tool)) set({ tool }) }
export const boxOf = id => st.boxes.find(b => b.id === id)
export const shapeEl = id => document.querySelector(`.shape[data-id=${JSON.stringify(id)}]`)
export const hits = (a, b) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y
export function around(boxes) {
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y }
}
export const homeOf = k => k.card ? boxOf(k.card) : { x: 0, y: 0 }
export const placed = k => { const h = homeOf(k); return h ? k.pts.map(([x, y]) => [x + h.x, y + h.y]) : [] }
export const strokeBox = k => around(placed(k).map(([x, y]) => ({ x, y, w: 0, h: 0 })))

let host = null
export const mount = el => { host = el }
export function viewport() {
  const r = host?.getBoundingClientRect()
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: 0, y: 0, w: innerWidth, h: innerHeight }
}
export const toPage = (sx, sy) => { const v = viewport(), c = st.cam; return { x: (sx - v.x) / c.z - c.x, y: (sy - v.y) / c.z - c.y } }
export const toScreen = p => { const v = viewport(), c = st.cam; return { x: (p.x + c.x) * c.z + v.x, y: (p.y + c.y) * c.z + v.y } }

let frame = 0, flight = null
export function setCam(cam, ms = 0) {
  cancelAnimationFrame(frame); flight = null
  if (!ms) return set({ cam })
  const v = viewport(), from = st.cam, t0 = performance.now()
  const f = flight = { a: { x: -from.x, y: -from.y, w: v.w / from.z }, b: { x: -cam.x, y: -cam.y, w: v.w / cam.z } }
  const step = now => {
    const t = Math.min(1, (now - t0) / ms), k = 1 - (1 - t) ** 3, { a, b } = f
    set({ cam: { x: -(a.x + (b.x - a.x) * k), y: -(a.y + (b.y - a.y) * k), z: t === 1 ? cam.z : v.w / (a.w + (b.w - a.w) * k) } })
    if (t === 1) { flight = null; return }
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}
function shift(dx, dy) {
  if (flight) for (const p of [flight.a, flight.b]) { p.x += dx; p.y += dy }
  set({ cam: { ...st.cam, x: st.cam.x - dx, y: st.cam.y - dy } })
}
export function pan(dx, dy) { const c = st.cam; setCam({ x: c.x + dx / c.z, y: c.y + dy / c.z, z: c.z }); unfocusLook() }
export function zoomAt(sx, sy, dy) {
  const v = viewport(), c = st.cam
  const z = Math.min(4, Math.max(0.02, c.z * Math.exp(-Math.max(-40, Math.min(40, dy)) * 0.01)))
  const px = sx - v.x, py = sy - v.y
  setCam({ x: px / z - (px / c.z - c.x), y: py / z - (py / c.z - c.y), z })
  unfocusLook()
}
export function fit() {
  if (!st.boxes.length) return
  const v = viewport(), b = around(st.boxes), inset = Math.min(128, v.w * 0.28)
  const z = Math.min(4, Math.max(0.02, Math.min((v.w - inset) / b.w, (v.h - inset) / b.h)))
  setCam({ x: (v.w / z - b.w) / 2 - b.x, y: (v.h / z - b.h) / 2 - b.y, z })
}

export function fly(id, ms = 500) {
  const b = boxOf(id); if (!b) return
  const card = b.type === 'card'
  const shut = document.body.dataset.side === 'closed', full = document.body.dataset.full === '1'
  const vp = viewport(), roomy = vp.w > 1000
  const left = shut ? (full ? 52 : roomy ? 72 : 16) : roomy ? (document.querySelector('.sidebar')?.offsetWidth || 0) + 36 : 16, right = roomy ? 96 : 16, top = full ? 8 : 16, bottom = 80
  const w = vp.w - left - right, h = vp.h - top - bottom
  const z = Math.min(w / b.w, h / b.h, full ? 4 : 1.2)
  const x = left + (w - b.w * z) / 2, y = top + (h - b.h * z) / 2
  setCam({ x: x / z - b.x, y: y / z - b.y, z }, ms)
  window.centerAt = id
  setFocus(card ? id : null)
  const dim = document.getElementById('dim') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'dim' }))
  dim.textContent = card ? `.shape[data-type="card"]:not([data-id=${JSON.stringify(id)}]){opacity:0 !important;pointer-events:none !important;transition:opacity .3s}` : ''
  document.body.dataset.focus = card ? '1' : ''
  history.replaceState(null, '', `#${id}`)
}
export function unfocusLook() {
  window.centerAt = null
  const dim = document.getElementById('dim'); if (dim) dim.textContent = ''
  document.body.dataset.focus = ''
}
export function enterPageFull() {
  document.body.dataset.full = '1'
  return (document.documentElement.requestFullscreen?.() ?? Promise.reject()).catch(() => { document.body.dataset.full = '' })
}
export function toggleFull() {
  if (document.fullscreenElement) return document.exitFullscreen()
  enterPageFull()
  setTimeout(() => window.centerAt && fly(window.centerAt, 300), 250)
}
export function toggleCardFull(id) {
  if (document.fullscreenElement) return document.exitFullscreen()
  const own = id && shapeEl(id)?.querySelector('[data-full]')
  if (own) return own.requestFullscreen().catch(() => {})
  if (id) window.centerAt = id
  toggleFull()
}

export function setBoxes(next, clearedAt) {
  const old = new Map(st.boxes.map(b => [b.id, b])), now = new Set(next.map(b => b.id))
  const moved = new Map()
  for (const b of next) { const o = old.get(b.id); if (o && (o.x !== b.x || o.y !== b.y)) moved.set(b.id, { dx: b.x - o.x, dy: b.y - o.y }) }
  const strokes = st.strokes.filter(k => !k.card || (now.has(k.card) && clearedAt(k.card) <= k.at))
  const same = JSON.stringify(next) === JSON.stringify(st.boxes), cleared = strokes.length !== st.strokes.length
  const v = viewport(), c = st.cam, far = b => Math.hypot(b.x + b.w / 2 + c.x - v.w / 2 / c.z, b.y + b.h / 2 + c.y - v.h / 2 / c.z)
  const held = moved.get(now.has(globalThis.centerAt) ? globalThis.centerAt : st.boxes.filter(b => b.type === 'card' && now.has(b.id)).sort((a, b) => far(a) - far(b))[0]?.id)
  if (!same || cleared) set({ ...(same ? {} : { boxes: next }), ...(cleared ? { strokes } : {}) })
  if (cleared) { past = []; keep() }
  if (held) shift(held.dx, held.dy)
  return moved
}

export const mark = () => { past = [...past.slice(-49), st.strokes] }
export function startStroke(p) { mark(); const id = crypto.randomUUID(); set({ strokes: [...st.strokes, { id, at: Date.now(), pts: [[p.x, p.y]] }] }); return id }
export function growStroke(id, points) {
  const strokes = st.strokes.map(k => k.id === id ? { ...k, pts: [...k.pts, ...points.map(p => [p.x, p.y])] } : k)
  set({ strokes })
  const k = strokes.find(k => k.id === id)
  if (!k || document.body.dataset.focus === '1') return
  const box = strokeBox(k), cards = st.boxes.filter(b => b.type === 'card')
  if (cards.some(c => c.id === focusOf() && hits(c, box))) return
  const hit = cards.find(c => hits(c, box))
  if (hit) setFocus(hit.id)
}
export function endStroke(id) {
  const k = st.strokes.find(k => k.id === id), box = k && strokeBox(k), c = k && st.boxes.find(b => b.type === 'card' && hits(b, box))
  if (c) set({ strokes: st.strokes.map(x => x === k ? { ...k, card: c.id, pts: k.pts.map(([x, y]) => [x - c.x, y - c.y]) } : x) })
  keep()
}
export function dropStrokes(ids) { if (!ids.length) return; set({ strokes: st.strokes.filter(k => !ids.includes(k.id)) }); keep() }
export function sentStrokes(ids) { dropStrokes(ids); past = [] }
export function undoStroke() {
  while (past.length) { const strokes = past.pop(); if (strokes !== st.strokes) { set({ strokes }); return keep() } }
}
const reach = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(p.x - a[0] - dx * t, p.y - a[1] - dy * t)
}
export function eraseAt(p) {
  const r = PEN / 2 + 8 / st.cam.z
  dropStrokes(st.strokes.filter(k => { const pts = placed(k); return pts.some((a, i) => reach(p, a, pts[i + 1] || a) <= r) }).map(k => k.id))
}

if (typeof window !== 'undefined') {
  window.zoomAt = zoomAt
  addEventListener('storage', e => { if (e.key === KEY) { past = []; set({ strokes: kept() }) } })
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement || document.body.dataset.full !== '1') return
    document.body.dataset.full = ''
    window.dispatchEvent(new Event('center-unfull'))
  })
}
