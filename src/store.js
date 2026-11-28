import { useSyncExternalStore } from 'react'
import { setView, remarkNotes, clearRemarks } from './view.js'

let state = { lanes: {}, cards: [], messages: [] }
const subs = new Set()
export const center = {
  get: () => state,
  set(next) { state = { ...next, loaded: true }; subs.forEach(f => f()) },
  sub(f) { subs.add(f); return () => subs.delete(f) },
}
export const useCenter = () => useSyncExternalStore(center.sub, center.get)
useCenter.peek = center.get

let focusId = null
const focusSubs = new Set()
export const focusOf = () => focusId
export function setFocus(id) { focusId = id; focusSubs.forEach(f => f()) }
export const onFocus = f => { focusSubs.add(f); return () => focusSubs.delete(f) }
export const useFocus = () => useSyncExternalStore(f => { focusSubs.add(f); return () => focusSubs.delete(f) }, () => focusId)

const sayText = new Map()
const saySubs = new Set()
export function setSay(id, next) { sayText.set(id, typeof next === 'function' ? next(sayText.get(id) || '') : next); saySubs.forEach(f => f()) }
export const useSay = id => useSyncExternalStore(f => { saySubs.add(f); return () => saySubs.delete(f) }, () => sayText.get(id) || '')
const sayPics = new Map(), noPics = []
export function setSayPics(id, next) { sayPics.set(id, typeof next === 'function' ? next(sayPics.get(id) || noPics) : next); saySubs.forEach(f => f()) }
export const useSayPics = id => useSyncExternalStore(f => { saySubs.add(f); return () => saySubs.delete(f) }, () => sayPics.get(id) || noPics)

let sayTo = 'agent'
const toSubs = new Set()
export const getSayTo = () => sayTo
export function setSayTo(to) { sayTo = to; toSubs.forEach(f => f()) }
export const useSayTo = () => useSyncExternalStore(f => { toSubs.add(f); return () => toSubs.delete(f) }, () => sayTo)
let seen = (() => { try { const v = JSON.parse(localStorage.getItem('center-seen') || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } })()
const seenSubs = new Set()
export const useSeen = (cardId, view) => useSyncExternalStore(f => { seenSubs.add(f); return () => seenSubs.delete(f) }, () => seen[`${cardId}:${view}`] || 0)
export function markSeen(cardId, view, at) {
  const k = `${cardId}:${view}`
  if (!at || (seen[k] || 0) >= at) return
  seen = { ...seen, [k]: at }
  try { localStorage.setItem('center-seen', JSON.stringify(seen)) } catch {}
  seenSubs.forEach(f => f())
}
export const megaOfCard = (s, card) => { const m = card && (s.lanes[card.agent]?.mega ?? card.mega); return m && !m.startsWith('solo-') && m !== card.agent ? m : null }

let draftNote = null
const draftSubs = new Set()
export function setDraftNote(next) { draftNote = typeof next === 'function' ? next(draftNote) : next; draftSubs.forEach(f => f()) }
export const useDraftNote = () => useSyncExternalStore(f => { draftSubs.add(f); return () => draftSubs.delete(f) }, () => draftNote)

export const readHash = () => { try { return decodeURIComponent(location.hash.slice(1)) } catch { return location.hash.slice(1) } }
export const notesOf = (s, cardId) => s.messages.filter(m => m.cardId === cardId && m.from === 'person' && m.pane && m.pane !== 'body' && m.region && m.at > (s.cards.find(c => c.id === cardId)?.marksClearedAt || 0)).map((m, i) => ({ ...m, n: i + 1 }))

const piles = {}
const noteSends = {}
export async function sendNotes(cardId) {
  while (piles[cardId]) await piles[cardId].catch(() => null)
  const notes = remarkNotes(cardId)
  if (!notes.length) return
  const body = { cardId, notes: notes.map(([, n]) => n) }, sig = JSON.stringify(body)
  if (noteSends[cardId]?.sig !== sig) noteSends[cardId] = { sig, sendId: crypto.randomUUID() }
  piles[cardId] = send('/api/notes', { ...body, sendId: noteSends[cardId].sendId }).then(() => { delete noteSends[cardId]; clearRemarks(cardId, notes.map(([k]) => k)) }).finally(() => delete piles[cardId])
  return piles[cardId]
}
export async function post(path, body) {
  if (path === '/api/notes') return sendNotes(body.cardId)
  const said = path === '/api/messages' && body.cardId
  if (said) { dropHolds(body.cardId); await sendNotes(body.cardId) }
  const j = await send(path, body)
  if (said) for (const [key, h] of Object.entries(holds)) if (h.cardId === body.cardId && h.error) setHold(key)
  return j
}
async function send(path, body) {
  body.sendId ??= crypto.randomUUID()
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => null)
  if (!r || r.status >= 502) throw new Error('offline')
  const j = await r.json().catch(() => { throw new Error('offline') })
  if (!r.ok) throw new Error(j.error)
  return j
}

const nextSubs = new Set()
export const onNext = f => { nextSubs.add(f); return () => nextSubs.delete(f) }
export const goNext = cardId => { if (!document.activeElement?.matches('textarea, input, select, [contenteditable], iframe')) nextSubs.forEach(f => f(cardId)) }

export const HOLD = 1500
export function pressOrHold(after = 250) {
  let timer = null, held = false
  return {
    down(onHold) { clearTimeout(timer); held = false; timer = setTimeout(() => { timer = null; held = true; onHold() }, after) },
    up(onTap, onRelease) { if (timer) { clearTimeout(timer); timer = null; onTap() } else if (held) { held = false; onRelease() } },
  }
}
let holds = {}
const holdSubs = new Set()
const setHold = (key, h) => { const { [key]: _, ...rest } = holds; holds = h ? { ...rest, [key]: h } : rest; holdSubs.forEach(f => f()) }
const onHolds = f => { holdSubs.add(f); return () => holdSubs.delete(f) }
export const useHolds = () => useSyncExternalStore(onHolds, () => holds)
export const useHold = key => useSyncExternalStore(onHolds, () => holds[key])
export const holdsNow = () => holds
export const unanswered = (cards, hs) => { const held = new Set(Object.values(hs).filter(h => h.timer || h.busy).map(h => h.cardId)); return cards.filter(c => !held.has(c.id)) }
export function dropHolds(cardId) {
  for (const [key, h] of Object.entries(holds)) if (h.cardId === cardId && h.timer) { clearTimeout(h.timer); setHold(key) }
}
export function hold(key, message, onSent, path = '/api/messages', label) {
  const fire = () => {
    setHold(key, { cardId: message.cardId, label, busy: true })
    post(path, message).then(() => { setHold(key); onSent?.() }, e => setHold(key, { cardId: message.cardId, label, error: e.message === 'offline' ? 'Not sent. The Activity Center did not answer. Try again.' : `Not sent. ${e.message}` }))
  }
  setHold(key, { cardId: message.cardId, message, onSent, path, label, timer: setTimeout(fire, HOLD) })
}
globalThis.addEventListener?.('pagehide', () => {
  for (const [key, h] of Object.entries(holds)) if (h.timer) { clearTimeout(h.timer); setHold(key); fetch(h.path, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(h.message) }); h.onSent?.() }
})

export const eraseNote = (cardId, id) => post(`/api/messages/${encodeURIComponent(id)}/erase`, {}).then(
  () => setView(cardId, { eraseErr: null }),
  e => setView(cardId, { eraseErr: e.message === 'offline' ? 'Not erased. The Activity Center server is not answering.' : `Not erased: ${e.message}` }))

export const frames = new Map()
export const framePaths = new Map()
const pathSubs = new Set()
export function onFramePath(f) { pathSubs.add(f); return () => pathSubs.delete(f) }
const touchSubs = new Set()
export function onFrameTouch(f) { touchSubs.add(f); return () => touchSubs.delete(f) }
if (typeof window !== 'undefined') window.addEventListener('message', e => {
  const d = e.data
  if (!d || !['where', 'touched', 'zoom', 'key'].includes(d.center)) return
  for (const [key, el] of frames) {
    if (el?.contentWindow !== e.source) continue
    if (d.center === 'where') { framePaths.set(key, d.path); pathSubs.forEach(f => f(key)) }
    if (d.center === 'touched') { if (d.by !== 'wheel') setFocus(key.slice(0, key.indexOf(':'))); touchSubs.forEach(f => f(key)) }
    if (d.center === 'key' && el === document.activeElement && /^[a-z0-9[\]]$/i.test(d.key) && (new RegExp(`^http://p\\d+\\.ac\\.localhost:${__FRAME_PORT__}$`).test(e.origin) || !/^[y0-9]$/i.test(d.key)) && !dispatchEvent(new KeyboardEvent('keydown', { key: d.key, cancelable: true }))) el.blur()
    if (d.center === 'zoom') { const r = el.getBoundingClientRect(), k = r.width / el.offsetWidth; window.zoomAt?.(r.left + d.x * k, r.top + d.y * k, d.dy) }
  }
})

if (typeof window !== 'undefined') addEventListener('blur', () => setTimeout(() => {
  for (const [key, el] of frames) if (el && el === document.activeElement) setFocus(key.slice(0, key.indexOf(':')))
}))

const frameOrigin = el => el.src ? new URL(el.src).origin : '*'
export function probe(key, rect) {
  const el = frames.get(key)
  if (!el?.contentWindow) return Promise.resolve(null)
  const nonce = Math.random().toString(36).slice(2)
  return new Promise(resolve => {
    const done = e => { if (e.data?.center === 'probed' && e.data.nonce === nonce) { removeEventListener('message', done); resolve(e.data) } }
    addEventListener('message', done)
    el.contentWindow.postMessage({ center: 'probe', nonce, rect }, frameOrigin(el))
    setTimeout(() => { removeEventListener('message', done); resolve(null) }, 700)
  })
}

export async function lookAt(key, rect) {
  const seen = await probe(key, rect).catch(() => null)
  return { page: seen ? { path: seen.path, scrollY: seen.scrollY, text: seen.text } : (framePaths.get(key) ? { path: framePaths.get(key) } : null), elements: seen?.elements || null }
}
export function pointsIn(host, r) {
  return [...(host?.querySelectorAll('[data-point]') || [])]
    .filter(n => { const b = n.getBoundingClientRect(); return b.right >= r.left && b.left <= r.right && b.bottom >= r.top && b.top <= r.bottom })
    .map(n => ({ node: n.dataset.point, text: n.dataset.text }))
}

export function pinsOf(view) {
  const m = view.spot && center.get().messages.find(x => x.id === view.spot.msg)
  if (!m?.steps) return {}
  const out = {}
  m.steps.forEach((st, i) => { if (typeof st.point === 'string') (out[st.point] ||= []).push(i + 1) })
  return out
}

export function stepAt(card, view, id) {
  const said = center.get().messages.filter(m => m.cardId === card.id && m.steps).reverse()
  const m = [said.find(x => x.id === view.spot?.msg), ...said].find(x => x?.steps.some(st => st.point === id))
  return m ? { msg: m.id, i: m.steps.findIndex(st => st.point === id), point: id, fromNode: true } : null
}

export const openLanes = s => Object.values(s.lanes).filter(l => l.status !== 'closed')
export const MEGA_ORDER = s => openLanes(s).reduce((acc, l) => (acc.includes(l.mega) ? acc : [...acc, l.mega]), [])
export function lanesOf(s, mega) {
  return openLanes(s).filter(l => l.mega === mega).sort((a, b) => a.createdAt - b.createdAt)
}
const ON_CENTER = new Set(['needs-you', 'agent-working'])
export const cardsOf = (s, agent) => s.cards.filter(c => c.agent === agent && !c.archived && (ON_CENTER.has(c.status) || c.id === focusId)).sort((a, b) => a.createdAt - b.createdAt)
export function waitingCards(s) {
  const out = []
  for (const mega of MEGA_ORDER(s)) for (const lane of lanesOf(s, mega)) for (const c of cardsOf(s, lane.agent)) if (c.status === 'needs-you') out.push(c)
  return out
}

function ask(key, msg, reply, ms = 15000) {
  const el = frames.get(key)
  if (!el?.contentWindow) return Promise.resolve(null)
  const nonce = Math.random().toString(36).slice(2)
  return new Promise(resolve => {
    const done = e => { if (e.data?.center === reply && e.data.nonce === nonce) { removeEventListener('message', done); resolve(e.data) } }
    addEventListener('message', done)
    el.contentWindow.postMessage({ ...msg, nonce }, frameOrigin(el))
    setTimeout(() => { removeEventListener('message', done); resolve(null) }, ms)
  })
}
export const runSteps = (key, steps) => ask(key, { center: 'steps', steps }, 'stepped', 30000)
export const snap = key => ask(key, { center: 'snapshot' }, 'snapped').then(r => r?.snap || null)

export function diffSnaps(base, cur) {
  if (!base || !cur) return null
  const flag = (s, other) => {
    const keys = new Set(other.els.map(e => e.k)), all = other.els.map(e => e.t || '').join('\n')
    const fresh = s.els.map(e => !keys.has(e.k))
    const texts = s.els.map(() => [])
    s.els.forEach((e, i) => { if (e.k.startsWith('X:')) for (let p = e.p; p >= 0; p = s.els[p].p) texts[p].push(i) })
    const hit = s.els.map((e, i) => {
      if (!fresh[i]) return false
      if (e.k.startsWith('X:')) return true
      return texts[i].length ? texts[i].every(j => fresh[j]) : !(e.t && all.includes(e.t))
    })
    const out = []
    s.els.forEach((e, i) => {
      if (!hit[i]) return
      for (let p = e.p; p >= 0; p = s.els[p].p) if (hit[p]) return
      if (e.w * e.h > s.w * s.h * 0.4) return
      out.push({ x: e.x / s.w, y: e.y / s.h, w: e.w / s.w, h: e.h / s.h, text: e.t })
    })
    return out.slice(0, 12)
  }
  return { added: flag(cur, base), removed: flag(base, cur) }
}

const LIVE_MS = 3 * 60e3
export function presenceOf(s, card) {
  const lane = s.lanes[card.agent], p = s.presence || {}
  const at = n => p[n] || { seen: 0, listening: false }
  const worker = at(card.agent), mega = at(card.mega)
  const listening = worker.listening || mega.listening
  const last = Math.max(worker.seen, mega.seen)
  return { lane, listening, live: listening || Date.now() - last < LIVE_MS, last }
}
export function laneState(s, l) {
  const w = s.presence?.[l.agent] || { seen: 0, listening: false }
  const live = w.listening || Date.now() - w.seen < LIVE_MS
  return { st: l.status === 'working' && !live ? 'quiet' : l.status, when: live ? 'active now' : `last heard ${ago(Math.max(w.seen, l.updatedAt || 0))}` }
}
export function ago(t) {
  const m = Math.round((Date.now() - t) / 60e3)
  return !t ? 'never' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}
