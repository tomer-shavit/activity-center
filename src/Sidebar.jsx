import { Icon } from './Icon.jsx'
import logo from './icon.png'
import { useState, useEffect, useRef } from 'react'
import { useCenter, useFocus, focusOf, readHash, MEGA_ORDER, lanesOf, cardsOf, waitingCards, openLanes, laneState, setSayTo, onNext, useHolds, unanswered, pressOrHold } from './store.js'
import { Thread, Who, Guard } from './Card.jsx'
import { fly, toggleCardFull, enterPageFull, setTool, shapeEl } from './canvas.js'
import { otherPane } from './Video.jsx'
import { PLUGINS } from './plugins.js'
import { CardAction } from './Blocks.jsx'

const kindStyle = k => PLUGINS[k]?.color && { background: PLUGINS[k].color.bg, color: PLUGINS[k].color.fg }
const panelW = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--panel-w')) || 480
const RANK = { 'needs-you': 0, stuck: 1, working: 2, quiet: 3, done: 4, closed: 5 }

export function Sidebar() {
  const s = useCenter()
  const focus = useFocus()
  const holdMap = useHolds()
  const waiting = unanswered(waitingCards(s), holdMap)
  const [tab, setTab] = useState('waiting')
  const [list, setList] = useState(false)
  const [focusLane, setFocusLane] = useState(null)
  const [shut, setShut] = useState(() => { try { return localStorage.getItem('center-side') === 'closed' } catch { return false } })
  const [full, setFull] = useState(() => document.body.dataset.full === '1')
  const [fullOpen, setFullOpen] = useState(false)
  useEffect(() => {
    const o = new MutationObserver(() => { const f = document.body.dataset.full === '1'; setFull(f); if (!f) setFullOpen(false) })
    o.observe(document.body, { attributes: true, attributeFilter: ['data-full'] })
    return () => o.disconnect()
  }, [])
  const closed = full ? !fullOpen : shut
  const opening = useRef(false)
  useEffect(() => { if (!closed && opening.current) requestAnimationFrame(() => document.querySelector('.sidebar .side-body textarea[data-key="r"]')?.focus({ preventScroll: true })); opening.current = false }, [closed])
  useEffect(() => { try { localStorage.setItem('center-side', shut ? 'closed' : 'open') } catch {} }, [shut])
  useEffect(() => { document.body.dataset.side = closed ? 'closed' : ''; if (window.centerAt) fly(window.centerAt) }, [closed])
  const [width, setWidth] = useState(() => { try { return Math.max(360, Math.min(Number(localStorage.getItem('center-side-w')) || panelW(), 960, innerWidth - 240)) } catch { return panelW() } })
  const [dragging, setDragging] = useState(false)
  useEffect(() => { document.body.style.setProperty('--side-w', `${width}px`); if (!dragging && window.centerAt) fly(window.centerAt, 300) }, [width, dragging])
  const resize = e => {
    e.preventDefault()
    const handle = e.currentTarget, start = e.clientX, from = width
    const max = () => Math.max(360, Math.min(960, innerWidth - 240))
    let next = from
    try { handle.setPointerCapture(e.pointerId) } catch {}
    setDragging(true); document.body.classList.add('side-dragging')
    const move = ev => { next = Math.round(Math.min(max(), Math.max(360, from + ev.clientX - start))); setWidth(next) }
    const up = () => {
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up)
      setDragging(false); document.body.classList.remove('side-dragging')
      try { localStorage.setItem('center-side-w', String(next)) } catch {}
    }
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up)
  }
  const at = waiting.findIndex(w => w.id === focus)
  const last = useRef(-1)
  if (at >= 0) last.current = at
  const go = c => { setFocusLane(null); setTool('select'); setSayTo('agent'); fly(c.id); setList(false) }
  const step = d => {
    if (!waiting.length) return
    const L = focus && last.current >= 0 ? last.current : -1
    const i = at >= 0 ? at + d : L >= 0 ? (d > 0 ? L : L - 1) : (d > 0 ? 0 : -1)
    const c = waiting[(i % waiting.length + waiting.length) % waiting.length]
    go(c)
    return c
  }
  const stepNow = useRef(step); stepNow.current = step
  useEffect(() => onNext(id => id === focusOf() && stepNow.current(1)), [])
  const holds = Object.values(holdMap)
  const away = holds.filter(h => h.error && h.cardId !== focus && s.cards.some(c => c.id === h.cardId && c.status === 'needs-you' && !c.archived)).pop()
  const all = openLanes(s).length
  const card = s.cards.find(c => c.id === focus && !c.archived)
  const lane = !card && focusLane && s.lanes[focusLane]
  const pickLane = l => { fly(`lane:${l.agent}`); setFocusLane(l.agent); setList(false) }
  useEffect(() => { if (focus) { setFocusLane(null); setList(false) } }, [focus])
  useEffect(() => {
    const NAMES = { ' ': 'space' }
    const STEP = { arrowright: 1, k: 1, n: 1, arrowleft: -1, j: -1, t: -1 }
    let switching = false
    const mine = b => { const card = document.querySelector(`.shape[data-id="${CSS.escape(focusOf() || '')}"]`); return card?.contains(b) ? 2 : b.closest('.shape') ? 0 : 1 }
    const keyed = () => [...document.querySelectorAll('[data-key]')].filter(b => !b.disabled && (document.fullscreenElement || document.body).contains(b) && b.getClientRects().length && !b.closest('[inert]') && mine(b)).sort((x, y) => mine(y) - mine(x))
    let timer = null, layer = null, holding = null
    const press = pressOrHold()
    const release = () => { const h = holding; holding = null; if (h) press.up(() => h.click(), () => h.dispatchEvent(new Event('holdend'))) }
    const hide = () => { clearTimeout(timer); timer = null; layer?.remove(); layer = null }
    const show = () => {
      layer = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'key-hints' }))
      const seen = new Set()
      for (const b of keyed()) {
        const k = b.dataset.key.split(' ').find(x => !x.startsWith('arrow')), r = b.getBoundingClientRect()
        if (!k || seen.has(k)) continue
        seen.add(k)
        Object.assign(layer.appendChild(Object.assign(document.createElement('kbd'), { textContent: (k.length > 1 ? k[0].toUpperCase() + k.slice(1) : k.toUpperCase()) + (b.dataset.hold ? ` · hold ${b.dataset.hold}` : '') })).style, { left: `${r.right}px`, top: `${r.top}px` })
      }
    }
    let leftBox = false
    const key = e => {
      if (e.key === 'Control') { if (!e.repeat && !timer && !layer) timer = setTimeout(show, 300); return }
      hide()
      const left = leftBox
      leftBox = false
      if (e.key === 'Escape' && e.target.matches?.('[data-key]')) { leftBox = true; return e.target.blur() }
      if (left && e.key === 'Escape' && e.target === document.body && !document.fullscreenElement && !document.querySelector('[aria-modal]')) return document.querySelector('.side-toggle[aria-label="Close the panel"]')?.click()
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('[aria-modal]')) return
      const k = NAMES[e.key] || e.key.toLowerCase(), b = keyed().find(x => x.dataset.key.split(' ').includes(k))
      if (b?.hasAttribute('data-hold')) { e.preventDefault(); holding = b; press.down(() => b.dispatchEvent(new Event('holdstart'))) }
      else if (b) { e.preventDefault(); b.matches('textarea') ? b.focus() : b.click() }
      else if (k === 'o' && otherPane(focusOf() || window.centerAt)) e.preventDefault()
      else if (k === 'f') { e.preventDefault(); toggleCardFull(window.centerAt) }
      else if (document.fullscreenElement && STEP[k]) {
        e.preventDefault()
        if (switching) return
        const was = document.fullscreenElement, c = stepNow.current(STEP[k])
        if (!c || was === document.documentElement) return
        const own = shapeEl(c.id)?.querySelector('[data-full]')
        switching = true
        document.exitFullscreen().then(() => own ? own.requestFullscreen() : enterPageFull()).catch(() => {}).finally(() => { switching = false })
      }
    }
    const up = e => { if (e.key === 'Control') hide(); if (holding && (NAMES[e.key] || e.key.toLowerCase()) === holding.dataset.key.split(' ')[0]) release() }
    const away = () => { hide(); release() }
    addEventListener('keydown', key, true); addEventListener('keyup', up); addEventListener('blur', away); addEventListener('pointerdown', hide, true)
    return () => { away(); removeEventListener('keydown', key, true); removeEventListener('keyup', up); removeEventListener('blur', away); removeEventListener('pointerdown', hide, true) }
  }, [])
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !s.loaded) return
    started.current = true
    const id = readHash()
    if (waiting.length && !focus && !id.startsWith('lane:') && !s.cards.some(c => c.id === id && !c.archived)) go(waiting[0])
  }, [s])
  return (
    <><aside className={`sidebar ${closed ? 'shut' : ''} ${dragging ? 'dragging' : ''}`} onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
      {!closed && <div className={`side-resize ${dragging ? 'on' : ''}`} onPointerDown={resize} onDoubleClick={() => { setWidth(panelW()); try { localStorage.removeItem('center-side-w') } catch {} }} role="separator" aria-orientation="vertical" aria-label="Drag to resize the panel" title="Drag to resize. Double-click to reset." />}
      <button className="side-toggle" data-key="s" onClick={() => { opening.current = closed; full ? setFullOpen(!fullOpen) : setShut(!shut) }} aria-label={closed ? 'Open the panel' : 'Close the panel'} title={closed ? 'Open the panel (S)' : 'Close the panel (S)'}><Icon name={closed ? 'side-open' : 'side-close'} /></button>
      <div className="side-body" inert={closed ? '' : undefined}>
      <div className="side-top">
        <button className={`mini-open ${list ? 'on' : ''}`} data-key="l" onClick={() => setList(!list)} aria-label="All work" title="All work (L)"><Icon name="menu" /></button>
        {card && !list
          ? <span className="side-title" title={card.title}><span className="kind-dot" style={kindStyle(card.kind)}><Icon paths={PLUGINS[card.kind]?.icon} size={16} /></span><span>{card.title}</span></span>
          : <span className="side-pos">{list ? 'All work' : lane ? lane.task || lane.agent : <><img className="side-logo" src={logo} alt="" />Activity Center</>}</span>}
      </div>
      {list ? <>
        <div className="tabs">
          <button data-key={tab === 'waiting' ? undefined : 'w'} className={tab === 'waiting' ? 'on' : ''} onClick={() => setTab('waiting')}>Waiting <i>{waiting.length}</i></button>
          <button data-key={tab === 'all' ? undefined : 'w'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All work <i>{all}</i></button>
        </div>
        <div className="list">
          {tab === 'waiting' && waiting.map(c => (
            <button key={c.id} className={`row ${c.id === focus ? 'here' : ''}`} onClick={() => go(c)}>
              <span className="row-icon" style={kindStyle(c.kind)}><Icon paths={PLUGINS[c.kind]?.icon} size={18} /></span>
              <span className="row-text"><span className="row-title">{c.title}</span><span className="row-sub">{PLUGINS[c.kind]?.does}</span></span>
            </button>
          ))}
          {tab === 'waiting' && !waiting.length && <div className="empty">You're clear.</div>}
          {tab === 'all' && <AllWork s={s} card={card} focusLane={focusLane} go={go} pickLane={pickLane} />}
        </div>
      </> : card ? <Guard key={card.id} at={card.updatedAt}><Thread card={card} messages={s.messages.filter(m => m.cardId === card.id || card.earlier.some(e => e.id === m.cardId))} /></Guard>
        : lane ? <div className="lane-panel"><div className="thread-head"><span>{lane.task || lane.agent}</span></div><Who card={{ agent: lane.agent, mega: lane.mega }} /><div className="lane-say">Nothing waits on you here.</div></div>
        : <><div className="side-empty">{waiting.length ? <>Press <b>Start</b> to see the first thing that waits on you.</> : "Nothing waits on you."}</div>{!waiting.length && <div className="list"><AllWork s={s} card={card} focusLane={focusLane} go={go} pickLane={pickLane} /></div>}</>}
      </div>
    </aside>
    <div className="full-nav" onPointerDown={e => e.stopPropagation()}>
      {card && <Guard at={card.updatedAt}><CardAction card={card} yes={card.status === 'needs-you' && !PLUGINS[card.kind]?.asks && !PLUGINS[card.kind]?.picks} /></Guard>}
      {away && <><button className="btn ghost undo-away" onClick={() => { const c = s.cards.find(x => x.id === away.cardId); if (c) go(c) }}>{`${away.label || 'Answer'} not sent. Open it`}</button><i className="nav-rule" /></>}
      <span className="nav-waiting" tabIndex={waiting.length ? 0 : -1}>
        <span className="full-nav-pos">{at >= 0 ? `${at + 1} of ${waiting.length} waiting` : waiting.length ? `${waiting.length} waiting on you` : "You're clear"}</span>
        {waiting.length > 0 && <span className="nav-pop"><span className="nav-pop-list">
          {waiting.map((c, i) => <button key={c.id} className={`row ${c.id === focus ? 'here' : ''}`} onClick={() => go(c)}>
            <span className="row-icon" style={kindStyle(c.kind)}><Icon paths={PLUGINS[c.kind]?.icon} size={16} /></span>
            <span className="row-text"><span className="row-title">{c.title}</span><span className="row-sub">{i + 1} · {s.lanes[c.agent]?.task || c.agent}</span></span>
          </button>)}
        </span></span>}
      </span>
      <button className="btn ghost" data-key="j t" onClick={() => step(-1)} disabled={!waiting.length} aria-label="Back" title="Back (J)">‹</button>
      <button className="btn primary" data-key="k n" onClick={() => step(1)} disabled={!waiting.length} title="Next (K)">{at < 0 && !(focus && last.current >= 0) ? 'Start' : 'Next'} ›</button>
    </div>
    </>
  )
}

function AllWork({ s, card, focusLane, go, pickLane }) {
  return MEGA_ORDER(s).map(mega => {
    const lanes = lanesOf(s, mega).map(l => ({ l, ...laneState(s, l) })).sort((a, b) => RANK[a.st] - RANK[b.st])
    const count = st => lanes.filter(x => x.st === st).length
    return <div key={mega} className="group">
      <div className="group-head"><span className="group-name">{mega}</span><span className="group-sum">{[['needs-you', 'need you'], ['stuck', 'stuck'], ['working', 'working'], ['quiet', 'quiet'], ['done', 'ready']].filter(([k]) => count(k)).map(([k, w]) => `${count(k)} ${w}`).join(' · ')}</span></div>
      {lanes.map(({ l, st, when }) => (
        <button key={l.agent} className={`row ${(card ? card.agent === l.agent : l.agent === focusLane) ? 'here' : ''}`} onClick={() => { const c = cardsOf(s, l.agent).find(x => x.status === 'needs-you'); c ? go(c) : pickLane(l) }}>
          <i className={`dot st-${st}`} />
          <span className="row-text"><span className="row-title">{l.task || l.agent}</span><span className="row-sub">{[l.line, when].filter(Boolean).join(' · ')}</span></span>
        </button>
      ))}
    </div>
  })
}
