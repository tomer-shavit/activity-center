import { useEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { HEAD, BODY, PAD, SidePanel, setView } from '../../src/kit.js'
import { remarksOf, setRemark } from '../../src/view.js'
import { follow, partsOf } from './follow.js'

const stop = e => e.stopPropagation()
const POLL = 2000
const KEY = 'center-doc-parts'
const kept = cardId => { try { return JSON.parse(localStorage.getItem(KEY))?.[cardId] } catch {} }
const keep = (cardId, parts) => { try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)), [cardId]: parts })) } catch {} }

function Editor({ part, gone, onSave }) {
  const text = part.text
  const [from, setFrom] = useState(text)
  const [draft, setDraft] = useState(text)
  const [state, setState] = useState(null)
  const dirty = draft !== from, moved = text !== from
  useEffect(() => { if (!dirty && moved) { setFrom(text); setDraft(text) } }, [text, dirty, moved])
  useEffect(() => setState(s => s === 'saving' ? s : null), [part.start, text])
  const take = () => { setFrom(text); setDraft(text); setState(null) }
  const save = () => {
    setState('saving')
    onSave(part, draft.trimEnd() ? draft.trimEnd() + part.raw.slice(text.length) : '').then(() => { setFrom(draft.trimEnd()); setState(null) }, e => setState(e.message))
  }
  return (
    <>
      <textarea className="doc-edit" aria-label="Text of this part" value={draft} onKeyDown={stop} onChange={e => setDraft(e.target.value)} />
      <div className="doc-edit-foot">
        {gone ? <span className="doc-bad">This part is gone.</span> : state === 'saving' ? <span className="spinner small" /> : state ? <span className="doc-bad">{state}</span> : dirty && moved ? <span className="doc-bad">This part changed while you typed.</span> : null}
        {!gone && dirty && moved && <button className="link" onClick={take}>Take new text</button>}
        {!gone && dirty && !moved && <button className="link" onClick={take}>Undo</button>}
        <button className="doc-save" disabled={gone || !dirty || state === 'saving'} onClick={save}>Save</button>
      </div>
    </>
  )
}

function View({ card, view }) {
  const [doc, setDoc] = useState(null)
  const [err, setErr] = useState(null)
  const [changed, setChanged] = useState(() => new Set())
  const seen = useRef(null)
  const ids = useRef([])
  const last = useRef(0)
  const held = useRef(null)
  const page = useRef(null)
  const url = `/api/doc/${encodeURIComponent(card.id)}`
  const take = (next, mine) => {
    const old = seen.current ? null : kept(card.id)
    if (old) { ids.current = old.ids; last.current = old.last }
    const before = old ? old.texts : seen.current ? partsOf(seen.current.text).map(p => p.text) : [], after = partsOf(next.text).map(p => p.text), was = new Map(ids.current.map((id, i) => [id, before[i]]))
    seen.current = next
    ids.current = follow(before, ids.current, after, () => ++last.current)
    keep(card.id, { texts: after, ids: ids.current, last: last.current })
    if (before.length) setChanged(c => new Set([...c, ...ids.current.filter((id, i) => id !== mine && (mine === undefined || was.has(id)) && was.get(id) !== after[i])]))
    setErr(null); setDoc(next)
  }
  useEffect(() => {
    let gone = false
    const load = () => fetch(`${url}?at=${seen.current?.at ?? ''}`).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); if (gone) return; setErr(null); if (!j.same) take(j) }).catch(e => !gone && setErr(e.message))
    load()
    const t = setInterval(load, POLL)
    return () => { gone = true; clearInterval(t) }
  }, [url, card.updatedAt])
  const parts = useMemo(() => doc ? partsOf(doc.text).map((p, i) => ({ ...p, id: ids.current[i], html: DOMPurify.sanitize(marked.parser(p.tokens), { FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'], FORBID_ATTR: ['style', 'class', 'id'], ALLOW_DATA_ATTR: false }) })) : [], [doc])
  const found = parts.findIndex(p => p.id === view.part?.id)
  const gone = found < 0 && !!view.part && !!held.current
  const at = Math.max(0, found)
  const part = gone ? held.current : parts[at]
  if (!gone) held.current = part
  const pick = n => { const p = parts[n]; setChanged(c => { const next = new Set(c); next.delete(p.id); return next }); setView(card.id, { part: { id: p.id, label: p.label, text: p.text } }) }
  useEffect(() => { page.current?.querySelector('.doc-part.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [at])
  const save = (p, now) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ start: p.start, was: p.raw, now }) }).then(async r => {
    const j = await r.json()
    if (!r.ok) throw new Error(j.error)
    const old = ids.current
    take(j, p.id)
    if (!ids.current.includes(p.id)) {
      const n = ids.current.indexOf(old.slice(old.indexOf(p.id) + 1).find(id => ids.current.includes(id))), to = partsOf(j.text).at(n)
      setView(card.id, { part: to ? { id: ids.current.at(n), label: to.label, text: to.text } : null })
    }
    const id = `part-${p.id}`
    if (!remarksOf(card.id)[id]) setRemark(card.id, id, { label: p.label, text: now ? 'I changed this part.' : 'I removed this part.' })
  })
  const open = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); window.open(a.href, '_blank', 'noreferrer') } }
  const box = { left: PAD, top: HEAD + PAD, width: `calc(100% - ${PAD * 2}px)`, height: BODY - PAD * 2 }
  if (!doc) return <div className="doc doc-wait" style={box}>{err ? <span className="doc-bad">{err}</span> : <span className="spinner" />}</div>
  return (
    <div className="doc" data-scroll style={box} onPointerDown={stop} onWheel={stop}>
      <div className="doc-page" ref={page} onClick={open}>
        {err && <p className="doc-bad">{err}</p>}
        {parts.length === 0 && <p className="doc-empty">This document is empty.</p>}
        {parts.map((p, n) => <div key={p.id} className={`doc-part ${!gone && n === at ? 'on' : ''} ${changed.has(p.id) ? 'changed' : ''}`} onClick={() => pick(n)} dangerouslySetInnerHTML={{ __html: p.html }} />)}
      </div>
      {part && (
        <SidePanel id={`part-${part.id}`} card={card} label={part.label} at={at} count={parts.length} onStep={pick}>
          {part.section && <h4>{part.section}</h4>}
          <Editor key={part.id} part={part} gone={gone} onSave={save} />
        </SidePanel>
      )}
    </div>
  )
}

export default {
  kind: 'doc',
  does: 'Write it together',
  icon: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" /><path d="M9 7h7" /><path d="M9 11h5" /></>,
  color: { bg: 'var(--violet-bg)', fg: 'var(--violet)' },
  View,
  about: (card, view) => view.part && { label: view.part.label, elements: [{ part: `part-${view.part.id}`, text: view.part.text }] },
}
