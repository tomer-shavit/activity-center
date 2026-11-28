import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { APP_W } from './geometry.js'
import { localPort } from './geometry.js'
import { messageCan } from './states.js'
import { useNoteMode } from './canvas.js'
import { frames, framePaths, onFramePath, runSteps, useCenter, useDraftNote, setDraftNote, notesOf, eraseNote, lookAt, pointsIn, setSayTo, megaOfCard, useSay, setSay, setSayPics, dropHolds } from './store.js'
import { Composer } from './Blocks.jsx'
import { useView, setView, useWaitingNotes, setRemark } from './view.js'

export const appSrc = pane => `http://p${pane.app}.ac.localhost:${__FRAME_PORT__}/.activity-center/enter?next=${encodeURIComponent(pane.path ?? '/')}`
const usePath = key => useSyncExternalStore(f => onFramePath(k => k === key && f()), () => framePaths.get(key))
const stop = e => e.stopPropagation()
const PINCH = `<script>addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();parent.postMessage({center:'zoom',dy:e.deltaY,x:e.clientX,y:e.clientY},'*')}},{passive:false,capture:true});addEventListener('keydown',e=>{const t=e.composedPath()[0];if(e.isTrusted&&!e.defaultPrevented&&!e.isComposing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.repeat&&/^[a-z0-9\\[\\]]$/i.test(e.key)&&!t.isContentEditable&&!t.closest?.('input,textarea,select,[role=grid],[role=listbox],[role=combobox],[role=textbox],[role=menu]'))parent.postMessage({center:'key',key:e.key},'*')})</script>`

function Notes({ frameKey, box, scale, time }) {
  const cut = frameKey.indexOf(':'), cardId = frameKey.slice(0, cut), paneKey = frameKey.slice(cut + 1)
  const s = useCenter()
  const on = useNoteMode()
  const hot = useView(cardId).hotNote
  const g = useDraftNote()
  const draft = on && g?.frameKey === frameKey ? g : null
  const setDraft = n => setDraftNote(typeof n === 'function' ? d => d && n(d) : n && { ...n, frameKey })
  const all = notesOf(s, cardId)
  const mega = megaOfCard(s, s.cards.find(c => c.id === cardId))
  const typed = useSay('note')
  const close = () => { setDraft(null); setSay('note', ''); setSayPics('note', []); setSayTo('agent') }
  const near = m => m.pane === paneKey && (time == null || m.time == null || Math.abs(m.time - time) < 2)
  const notes = all.filter(near)
  const waiting = useWaitingNotes(cardId, all.length)
  const keep = ({ text, pane, region, time, page, elements }) => { dropHolds(cardId); setRemark(cardId, crypto.randomUUID(), { text, pane, region, time: time ?? null, page: page ?? null, elements: elements ?? null }) }
  const drop = e => {
    if (typed.trim() && g?.frameKey === frameKey) return
    const r = e.currentTarget.getBoundingClientRect()
    const nodes = pointsIn(e.currentTarget.parentElement, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY })
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    const seen = nodes.length ? Promise.resolve({ page: null, elements: nodes }) : lookAt(frameKey, { x: x * APP_W - 30, y: y * box.h / scale - 30, w: 60, h: 60 })
    setSayTo('agent')
    setDraft({ x, y, seen, time: time == null ? undefined : +time.toFixed(2) })
  }
  const make = async (text, images) => {
    const d = draft
    return { body: { cardId, text, images, pane: paneKey, region: { x: +d.x.toFixed(3), y: +d.y.toFixed(3), w: 0, h: 0 }, time: d.time, ...(await d.seen) }, after: () => setDraftNote(n => n === d ? null : n) }
  }
  return (
    <>
      {on && <div className="note-catch" onPointerDown={stop} onClick={drop} />}
      {notes.map(m => {
        const r = m.region, x = r.x + r.w / 2, y = r.y + r.h / 2
        return (
          <div key={m.id} className={`note-pin ${hot === m.id ? 'hot' : ''} ${x > 0.7 ? 'left' : ''}`} style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            onPointerDown={stop} onClick={() => document.body.dataset.tool === 'eraser' && eraseNote(cardId, m.id)} onMouseEnter={() => setView(cardId, { hotNote: m.id })} onMouseLeave={() => setView(cardId, { hotNote: null })}>
            <span className="note-n">{m.n}</span>
            <span className="note-text">{m.text}</span>
            {messageCan(m, 'erase') && <button className="note-x" aria-label={`Erase note ${m.n}`} title="Erase note" onClick={e => { e.stopPropagation(); eraseNote(cardId, m.id) }}>×</button>}
          </div>
        )
      })}
      {waiting.filter(near).map(m => (
        <div key={m.id} className={`note-pin waiting ${m.region.x > 0.7 ? 'left' : ''}`} style={{ left: `${m.region.x * 100}%`, top: `${m.region.y * 100}%` }} onPointerDown={stop} onClick={() => { if (document.body.dataset.tool === 'eraser') { dropHolds(cardId); setRemark(cardId, m.id, null) } }}>
          <span className="note-n">{m.n}</span>
          <span className="note-text">{m.text}</span>
          <button className="note-x" aria-label={`Remove note ${m.n}`} title="Remove note" onClick={() => { dropHolds(cardId); setRemark(cardId, m.id, null) }}>×</button>
        </div>
      ))}
      {draft && (() => {
        const right = (1 - draft.x) * box.w, left = draft.x * box.w, flip = right < 502 && left > right
        return (
        <div className={`note-pin draft ${flip ? 'left' : ''} ${draft.y * box.h + 260 > box.h ? 'up' : ''}`} style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%` }} onPointerDown={stop}>
          <span className="note-n">{all.length + waiting.length + 1}</span>
          <div className="note-box" style={{ width: Math.max(220, Math.min(460, (flip ? left : right) - 42)) }}>
            <Composer id="note" cardId={cardId} hint="Note for the sub-agent" mega={mega} make={make} keep={keep} hotkey={null} onEscape={close} />
          </div>
        </div>
        )
      })()}
    </>
  )
}

export function Pane({ frameKey, pane, box: outer, marks = [], live, hot, version, children, head, hidden, onReady, diff, diffKind, touched, time }) {
  const ref = useRef(null)
  const bar = useRef(null)
  const [barH, setBarH] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [reload, setReload] = useState(0)
  const path = usePath(frameKey)
  useLayoutEffect(() => {
    if (!head || !bar.current) return setBarH(0)
    const o = new ResizeObserver(() => setBarH(bar.current?.offsetHeight || 0)); o.observe(bar.current); return () => o.disconnect()
  }, [!!head])
  const box = { ...outer, h: outer.h - barH }
  const scale = box.w / APP_W
  useEffect(() => { frames.set(frameKey, ref.current); return () => frames.delete(frameKey) }, [frameKey, reload, version])
  useEffect(() => setLoaded(false), [reload, version])
  const off = pane?.app && path && pane.path && path !== pane.path
  const local = !pane?.app && localPort(pane?.url)
  const src = /^\d+$/.test(String(pane?.app ?? '')) ? appSrc(pane) : local ? pane.url.replace(/^http:\/\/[^/?#]+/, `http://p${local}.ac.localhost:${__FRAME_PORT__}`) : /^https?:\/\//i.test(pane?.url || '') ? pane.url : undefined
  const reset = (off || touched) && <button className="pane-reset" onPointerDown={stop} onClick={() => setReload(r => r + 1)}>{off ? "↺ Back to the agent's screen" : '↺ Show what changed'}</button>
  return (
    <div className={`pane ${hidden ? 'hidden' : ''}`} style={{ left: outer.x, top: outer.y, width: outer.w, height: outer.h }}>
      {head && <div className="pane-head" ref={bar} onPointerDown={stop} onWheel={stop}>{head}{reset}</div>}
      {!head && reset}
      <div className="pane-view" style={{ top: barH }}>
        {children}
        {!children && !pane && <div className="pane-empty">Nothing to show</div>}
        {pane?.image && <img src={pane.image} className="pane-img" />}
        {(src || pane?.html) && (
          <iframe key={`${reload}-${version}`} ref={ref} src={src} srcDoc={src ? undefined : pane.html + PINCH} sandbox={/^\d+$/.test(String(pane?.app ?? '')) || local ? undefined : src ? 'allow-scripts allow-forms allow-popups allow-same-origin' : 'allow-scripts'} onLoad={async () => { setLoaded(true); if (pane?.steps?.length) await runSteps(frameKey, pane.steps); onReady?.(frameKey) }}
            style={{ width: APP_W, height: box.h / scale, transform: `scale(${scale})`, pointerEvents: live ? 'all' : 'none' }} />
        )}
        {(src || pane?.html) && !loaded && <div className="pane-loading"><div className="spinner" /></div>}
        {diff?.map((d, i) => (
          <div key={`d${i}`} className={`diff ${diffKind}`} style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.w * 100}%`, height: `${d.h * 100}%` }}>
            {i === 0 && <span className="diff-tag">{diffKind === 'added' ? 'New here' : 'Gone after'}</span>}
          </div>
        ))}
        {marks.map(m => (
          <div key={m.id} className={`mark ${hot === m.id ? 'hot' : ''} ${m.x + m.w > 0.75 ? 'end' : ''}`} style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}>
            <span className="mark-pin">{m.id}</span>{m.label && <span className="mark-label">{m.label}</span>}
          </div>
        ))}
        {!hidden && <Notes frameKey={frameKey} box={box} scale={scale} time={time} />}
      </div>
    </div>
  )
}
