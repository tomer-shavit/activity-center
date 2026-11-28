import { useSyncExternalStore } from 'react'

const cards = new Map()
const subs = new Set()
const ping = () => subs.forEach(f => f())
const sub = f => (subs.add(f), () => subs.delete(f))


export function viewOf(cardId) { if (!cards.has(cardId)) cards.set(cardId, { flip: 'after', shown: null, details: false, today: false }); return cards.get(cardId) }
export function setView(cardId, patch) { cards.set(cardId, { ...viewOf(cardId), ...patch }); ping() }
export const useView = cardId => useSyncExternalStore(sub, () => viewOf(cardId))

const KEY = 'center-remarks', NONE = {}
let remarks = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } })()
const keepRemarks = next => { remarks = next; try { localStorage.setItem(KEY, JSON.stringify(remarks)) } catch {} ping() }
export const remarksOf = cardId => remarks[cardId] || NONE
export const useRemarks = cardId => useSyncExternalStore(sub, () => remarksOf(cardId))
export const useWaitingNotes = (cardId, sent) => Object.entries(useRemarks(cardId)).filter(([, n]) => n.pane).map(([id, n], k) => ({ ...n, id, n: sent + k + 1, waiting: true }))
export function setRemark(cardId, id, note) {
  const { [id]: gone, ...rest } = remarksOf(cardId), { [cardId]: old, ...others } = remarks
  const mine = note?.text ? { ...rest, [id]: note } : rest
  keepRemarks(Object.keys(mine).length ? { ...others, [cardId]: mine } : others)
}
export const clearRemarks = (cardId, ids) => { const mine = Object.fromEntries(Object.entries(remarksOf(cardId)).filter(([k]) => !ids.includes(k))), { [cardId]: gone, ...others } = remarks; keepRemarks(Object.keys(mine).length ? { ...others, [cardId]: mine } : others) }
export const remarkNotes = cardId => Object.entries(remarksOf(cardId)).filter(([, n]) => n.text.trim()).map(([part, { label, text, ...at }]) => [part, label
  ? { text: `${label}: ${text.trim()}`, elements: [{ part, label }] }
  : { text: text.trim(), ...at }])
