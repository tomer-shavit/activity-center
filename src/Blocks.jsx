import { useEffect, useRef, useState } from 'react'
import { CARD_W, HEAD, PAD, newTasks } from './geometry.js'
import { snap, diffSnaps, onFrameTouch, post, hold, dropHolds, useHold, HOLD, goNext, useSayTo, setSayTo, getSayTo, useSay, setSay, useSayPics, setSayPics, sendNotes } from './store.js'
import { setView, useRemarks, setRemark, clearRemarks, remarkNotes } from './view.js'
import { Pane } from './Pane.jsx'
import { Icon } from './Icon.jsx'

const stop = e => e.stopPropagation()
let piling = false
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const MAX_IMAGE = 10e6
export const isLive = p => !!(p?.app || p?.url)

const ITEM = /^\s*(\d+[.)]|[-•*])\s+/
const LINK = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]]/g
const ALONE = /^(?:(.{1,60}?):?\s+)?(https?:\/\/\S*[^\s.,;:!?)\]])[.,;:!?)\]]*$/
function nameOf(u) {
  const m = u.match(/github\.com\/[^/]+\/[^/]+\/(pull|issues)\/(\d+)/)
  if (m) return `${m[1] === 'pull' ? 'Pull request' : 'Issue'} ${m[2]}`
  try { const x = new URL(u); return x.host + (x.pathname + x.hash).replace(/\/$/, '') } catch { return u }
}
const Link = ({ href, children, className }) => <a className={className} href={href} title={href} target="_blank" rel="noreferrer" onClick={stop}>{children}</a>
function linked(text) {
  if (typeof text !== 'string') return text
  const out = []; let at = 0
  for (const m of text.matchAll(LINK)) { out.push(text.slice(at, m.index), <Link key={m.index} href={m[0]}>{nameOf(m[0])}</Link>); at = m.index + m[0].length }
  return at ? [...out, text.slice(at)] : text
}

export function Text({ badge, lead, text }) {
  const blocks = []
  for (const line of (text || '').split('\n')) {
    if (!line.trim()) { blocks.push(null); continue }
    const alone = line.trim().match(ALONE), li = line.match(ITEM)
    if (alone) {
      const last = blocks.findLast(Boolean), link = { href: alone[2], label: alone[1] || nameOf(alone[2]) }
      if (last?.links) { last.links.push(link); blocks.length = blocks.lastIndexOf(last) + 1 } else blocks.push({ links: [link] })
    }
    else blocks.push(li ? { mark: li[1].replace(/^[-•*]$/, '•'), text: line.slice(li[0].length) } : { text: line })
  }
  if (lead) blocks.unshift({ text: <b>{lead}.</b> })
  const first = blocks.find(b => b && !b.links)
  if (badge) first ? first.text = <>{badge}{first.text}</> : blocks.unshift({ text: badge })
  return <div className="prose">{blocks.map((b, i) => !b ? (blocks[i - 1] ? <span key={i} className="prose-gap" /> : null)
    : b.links ? <p key={i} className="prose-links">{b.links.map((l, j) => <Link key={j} href={l.href} className="link-btn">{l.label}<Icon name="open" size="1em" /></Link>)}</p>
    : b.mark ? <p key={i} className="prose-li"><span>{b.mark}</span><span>{linked(b.text)}</span></p> : <p key={i}>{linked(b.text)}</p>)}</div>
}

export function Switch({ options, onPick, small }) {
  return (
    <div className={small ? 'seg small' : 'seg'} onPointerDown={small ? stop : undefined}>
      {options.map(o => <button key={o.key} title={o.title} data-key={o.hotkey} className={`${o.on ? 'on' : ''} ${o.picked ? 'picked' : ''}`} onClick={() => onPick(o.key)}>{o.label}</button>)}
    </div>
  )
}

export function ToSwitch({ cue }) {
  const to = useSayTo()
  return (
    <span className="to-switch" role="radiogroup" aria-label="Send to" title="Switch with Tab">
      {[['agent', 'Sub-agent'], ['mega', 'Main agent']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={to === k} className={to === k ? 'on' : ''} onMouseDown={e => e.preventDefault()} onClick={() => setSayTo(k)}>{l}{cue && to !== k && <i className="cue" aria-label="New answer" />}</button>)}
      <kbd>Tab</kbd>
    </span>
  )
}

export const flipTo = e => {
  if (e.key !== 'Tab' || e.metaKey || e.ctrlKey || e.altKey) return false
  e.preventDefault(); setSayTo(getSayTo() === 'agent' ? 'mega' : 'agent'); return true
}

export const ModeSwitch = ({ cardId, app }) => <Switch small options={[{ key: 'video', label: 'Video', on: !app, hotkey: app ? 'a' : undefined }, { key: 'app', label: 'App', on: app, hotkey: app ? undefined : 'a' }]} onPick={k => setView(cardId, { app: k === 'app' })} />

export const Toolbar = ({ children }) => <div className="strip" style={{ top: HEAD + PAD, left: PAD, width: CARD_W - PAD * 2 }} onPointerDown={stop}>{children}</div>

export function BeforeAfter({ card, side, children }) {
  return (
    <Toolbar>
      <Switch options={['before', 'after'].map(k => ({ key: k, label: k === 'after' ? 'After' : 'Before', on: side === k, hotkey: side === k ? undefined : 'b' }))} onPick={k => setView(card.id, { flip: k })} />
      {card.story?.[side] && <span className="looks-note story">{card.story[side]}</span>}
      {children}
    </Toolbar>
  )
}

export function Answer({ id, label, message, onSent, to, next }) {
  const h = useHold(id)
  const held = !!h?.timer
  return <>{h?.error && <span className="head-err" role="alert">{h.error}</span>}<button data-key="y" className={`yes-btn${held ? ' held' : ''}`} style={{ '--hold': `${HOLD}ms` }} onPointerDown={stop} disabled={!!h?.busy} onClick={() => { if (held) return dropHolds(message.cardId); hold(id, message, next ? () => { onSent?.(); goNext(message.cardId) } : onSent, to, label) }} aria-label={held ? `Undo ${label}` : label}><span aria-hidden={held}>{label}</span><span aria-hidden={!held}>Undo</span></button></>
}

export function CardAction({ card, yes }) {
  useRemarks(card.id)
  const notes = remarkNotes(card.id)
  if (!notes.length && !yes) return null
  return <>{notes.length
    ? <Answer key="notes" id={`${card.id}:notes`} to="/api/notes" label={`Send ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`} message={{ cardId: card.id, notes: notes.map(([, n]) => n) }} onSent={() => clearRemarks(card.id, notes.map(([k]) => k))} />
    : <Answer next key="yes" id={`${card.id}:yes`} label={card.action || 'Yes'} message={{ cardId: card.id, text: card.action ? `Yes, ${card.action.toLowerCase()}` : 'Yes' }} />}<i className="nav-rule" /></>
}

export function SidePanel({ id, card, label, at, count, onStep, children }) {
  const remarks = useRemarks(card?.id)
  return (
    <aside className="inspect" onPointerDown={stop} onWheel={stop}>
      <div className="inspect-body" key={id}>{children}</div>
      {card && label && <textarea className="remark" rows={2} placeholder="Note on this" aria-label={`Note on ${label}`} value={remarks[id]?.text || ''} onKeyDown={stop} onChange={e => { dropHolds(card.id); setRemark(card.id, id, { label, text: e.target.value }) }} />}
      {count > 1 && <div className="inspect-foot">
        <div className="inspect-steps"><button data-key="[" disabled={at === 0} onClick={() => onStep(at - 1)} aria-label="Back" title="Back ([)">‹</button><span>{at + 1} of {count}</span><button data-key="]" disabled={at === count - 1} onClick={() => onStep(at + 1)} aria-label="Next" title="Next (])">›</button></div>
      </div>}
    </aside>
  )
}

export function ChangeNote({ d, onAgain }) {
  if (d === null) return <span className="diff-note muted"><span className="spinner small" />Finding what changed…</span>
  if (d === false) return <span className="diff-note">Could not read this screen<button className="link" onClick={onAgain}>Look again</button></span>
  const n = d.added.length + d.removed.length
  if (!n) return <span className="diff-note">No visible change on this screen<button className="link" onClick={onAgain}>Look again</button></span>
  return <span className="diff-note"><i className="lg added" />{d.added.length} new<i className="lg removed" />{d.removed.length} gone<button className="link" onClick={onAgain}>Look again</button></span>
}

export function Compare({ box, base, cur, showing, live, hot, marks, onDiff, again }) {
  const [ready, setReady] = useState({})
  const [diff, setDiff] = useState(null)
  const [touched, setTouched] = useState({})
  const mark = k => { setReady(r => ({ ...r, [k]: true })); setTouched(t => ({ ...t, [k]: false })) }
  useEffect(() => onFrameTouch(k => setTouched(t => t[k] ? t : { ...t, [k]: true })), [])
  useEffect(() => setTouched({}), [again])
  useEffect(() => { setDiff(null); onDiff?.(null) }, [cur.key, base.key, again])
  useEffect(() => {
    if (!ready[base.key] || !ready[cur.key]) return
    let gone = false
    const once = () => Promise.all([snap(base.key), snap(cur.key)]).then(([b, c]) => diffSnaps(b, c))
    const empty = d => !d || !(d.added.length + d.removed.length)
    once().then(d => empty(d) ? new Promise(r => setTimeout(r, 1500)).then(once) : d).then(d => { if (gone) return; setDiff(d); onDiff?.(d ?? false) })
    return () => { gone = true }
  }, [ready[base.key], ready[cur.key], cur.key, base.key, again])
  return (
    <>
      <Pane key={base.key} frameKey={base.key} pane={base.pane} box={box} live={live && showing === 'base'} hidden={showing !== 'base'} onReady={mark} touched={touched[base.key] && diff?.removed?.length > 0}
        diff={showing === 'base' && !touched[base.key] ? diff?.removed : null} diffKind="removed" hot={hot} marks={showing === 'base' ? marks.base : []} />
      <Pane key={cur.key} frameKey={cur.key} pane={cur.pane} box={box} live={live && showing === 'cur'} hidden={showing !== 'cur'} onReady={mark} touched={touched[cur.key] && diff?.added?.length > 0}
        diff={showing === 'cur' && !touched[cur.key] ? diff?.added : null} diffKind="added" hot={hot} marks={showing === 'cur' ? marks.cur : []} />
    </>
  )
}

export function Composer({ id, cardId, hint, about, note, make, mega, cue, hotkey = 'r', onEscape, keep }) {
  const text = useSay(id), setText = next => setSay(id, next)
  const toMega = useSayTo() === 'mega' && !!mega
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const pics = useSayPics(id), setPics = next => setSayPics(id, next)
  useRemarks(cardId)
  const waitingN = remarkNotes(cardId).length
  const [over, setOver] = useState(false)
  const pick = useRef(null)
  const addPics = files => {
    const ok = [...files].filter(f => IMAGE_TYPES.includes(f.type))
    if (files.length && !ok.length) return setErr('Only PNG, JPEG, GIF or WebP pictures.')
    const big = ok.find(f => f.size > MAX_IMAGE)
    if (big) return setErr(`${big.name || 'That picture'} is over 10 MB.`)
    setErr(pics.length + ok.length > 4 ? 'At most 4 pictures in one message.' : null)
    for (const f of ok.slice(0, 4 - pics.length)) { const r = new FileReader(); r.onload = () => setPics(p => [...p, r.result].slice(0, 4)); r.readAsDataURL(f) }
  }
  const deliver = async body => {
    for (let i = 0; ; i++) {
      try { await (body ? post('/api/messages', body) : sendNotes(cardId)); setErr(null); return true }
      catch (e) { setErr(e.message === 'offline' ? 'Not sent yet. The Activity Center server is not answering. Trying again.' : `Not sent: ${e.message}`); if (e.message !== 'offline') return false; await new Promise(r => setTimeout(r, Math.min(8000, 1000 * 2 ** i))) }
    }
  }
  async function send(now) {
    const t = text.trim(), sent = pics, typed = !!(t || sent.length)
    const pile = keep && !now && !toMega && !sent.length
    if (!typed && (keep && !now || !waitingN)) return
    if (piling && !pile) return
    const back = () => { setText(x => x || t); setPics(p => p.length ? p : sent) }
    setBusy(true); setText(''); setPics([])
    if (!pile) piling = true
    try {
      const mine = typed ? await make(t, sent.length ? sent : undefined) : null
      if (mine && toMega) mine.body.to = mega
      if (pile) { keep(mine.body); mine.after?.(); setSayTo('agent'); return }
      if (!(await deliver(mine?.body))) return back()
      if (mine) mine.after?.(); else if (keep) onEscape?.()
      if (mine && mega && newTasks(t)) setSayTo('mega')
      else if (keep) setSayTo('agent')
    } finally { setBusy(false); if (!pile) piling = false }
  }
  const waiting = waitingN ? `${waitingN} ${waitingN === 1 ? 'note goes' : 'notes go'} with this` : ''
  return (
    <div className={`composer ${over ? 'over' : ''}`} onDragOverCapture={e => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); e.stopPropagation(); setOver(true) }} onDragLeaveCapture={() => setOver(false)}
      onDropCapture={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); setOver(false); addPics(e.dataTransfer.files) }}>
      {pics.length > 0 && <div className="composer-pics">{pics.map((u, i) => <span key={i} className="composer-pic"><img src={u} alt="" /><button onClick={() => { setErr(null); setPics(p => p.filter((_, j) => j !== i)) }} aria-label="Remove picture" title="Remove picture">×</button></span>)}</div>}
      {about?.label && <div className="about"><span>{about.label}</span>{about.clear && <button onClick={about.clear} aria-label="Stop talking about this" title="Stop talking about this">×</button>}</div>}
      <textarea data-key={hotkey || undefined} autoFocus={!hotkey} value={text} rows={2} onChange={e => setText(e.target.value)} onPaste={e => { e.stopPropagation(); const f = [...e.clipboardData.files], t = e.clipboardData.getData('text/plain'); if (f.length && (!t || f.some(x => t.includes(x.name)))) { e.preventDefault(); addPics(f) } }} onKeyDown={e => { e.stopPropagation(); if (mega && flipTo(e)) return; if (e.key === 'Escape' && onEscape) return onEscape(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) send(e.metaKey || e.ctrlKey) } }}
        placeholder={toMega ? (keep ? 'Note for the main agent' : 'Tell the main agent. /new starts a new task') : hint} />
      <div className="composer-row">
        <button className="clip" onClick={() => pick.current?.click()} aria-label="Add a picture" title="Add a picture"><Icon name="clip" size={18} /></button>
        <input ref={pick} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={e => { addPics(e.target.files); e.target.value = '' }} />
        {mega && <ToSwitch cue={cue} />}
        <div className={`composer-hint ${err || note ? 'err' : ''}`}>{err || note || (busy ? 'Sending…' : keep ? '' : waiting)}</div>
        {keep && !toMega && !pics.length && <button className="send" onClick={() => !busy && send(false)} disabled={busy || (!text.trim() && !pics.length)} aria-label="Add note" title="Add note (Enter)"><Icon name="plus" size={18} /></button>}
        <button className="send" onClick={() => !busy && send(true)} disabled={busy || (!text.trim() && !pics.length && !waitingN)} aria-label="Send" title={keep ? 'Send now (⌘ Enter)' : 'Send'}><Icon name="send" size={18} /></button>
      </div>
    </div>
  )
}
