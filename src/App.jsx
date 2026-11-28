import { useEffect } from 'react'
import './theme.css'
import './center.css'
import { setFocus, focusOf, onFocus, waitingCards, readHash, center, useCenter, MEGA_ORDER, lanesOf, cardsOf, laneState } from './store.js'
import { arrange } from './geometry.js'
import { Center } from './Center.jsx'
import { setBoxes, boxOf, fly, fit, unfocusLook, useTool, setTool } from './canvas.js'
import { Shortcuts, Tip, keysOf, ariaOf, useShortcutsOpen, setShortcutsOpen } from './Keys.jsx'
import { Card } from './Card.jsx'
import { Minimap } from './Minimap.jsx'
import { Sidebar } from './Sidebar.jsx'
import { Icon } from './Icon.jsx'

const LANE_STATUS = { working: 'Working', 'needs-you': 'Waiting on you', done: 'Done', stuck: 'Stuck', closed: 'Closed' }
function LaneLabel({ agent }) {
  const s = useCenter()
  const l = s.lanes[agent]
  if (!l) return null
  const n = cardsOf(s, agent).length
  const { st } = laneState(s, l)
  return (
    <div className="lane-label">
      <div className="lane-count">{n || 'No'} {n === 1 ? 'card' : 'cards'}</div>
      <div className="lane-task">{l.task || agent}</div>
      <div className={`lane-status st-${st}`}><i />{l.line || LANE_STATUS[l.status] || l.status}</div>
    </div>
  )
}

const ID_OF = { mega: b => `mega:${b.mega}`, lane: b => `lane:${b.agent}`, card: b => b.cardId }
export const layout = s => arrange(MEGA_ORDER(s).map(mega => ({ mega, lanes: lanesOf(s, mega).map(l => ({ agent: l.agent, cards: cardsOf(s, l.agent).map(c => c.id) })) })))
  .map(b => ({ ...b, id: ID_OF[b.type](b) }))

function Sync() {
  useEffect(() => {
    let first = true, es, retry, dead = false
    const draw = s => {
      setBoxes(layout(s), id => s.cards.find(k => k.id === id)?.marksClearedAt || 0)
      if (window.centerAt && !boxOf(window.centerAt)) { const lost = window.centerAt; unfocusLook(); if (focusOf() === lost) setFocus(null) }
    }
    const onmessage = e => {
      const s = JSON.parse(e.data); center.set(s)
      draw(s)
      if (first) {
        first = false
        const id = readHash()
        if (id && boxOf(id)) fly(id, 0)
        else if (!waitingCards(s).length) fit()
        document.body.dataset.ready = '1'
      }
    }
    let heard = Date.now()
    const open = () => {
      heard = Date.now()
      es = new EventSource('/api/events')
      es.onmessage = e => { heard = Date.now(); onmessage(e) }
      es.addEventListener('ping', () => { heard = Date.now() })
      es.onerror = () => { es.close(); if (!dead) { clearTimeout(retry); retry = setTimeout(open, 1000) } }
    }
    open()
    const offFocus = onFocus(() => center.get().loaded && draw(center.get()))
    const watch = setInterval(() => { if (Date.now() - heard > 25e3) { es.close(); clearTimeout(retry); open() } }, 5e3)
    return () => { dead = true; offFocus(); clearTimeout(retry); clearInterval(watch); es.close() }
  }, [])
  return null
}

function Refit() {
  useEffect(() => {
    let t
    const f = () => { clearTimeout(t); t = setTimeout(() => window.centerAt && fly(window.centerAt, 0), 120) }
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [])
  return null
}

function Tools() {
  const tool = useTool()
  useEffect(() => { document.body.dataset.tool = tool }, [tool])
  const help = useShortcutsOpen()
  const tools = [['select', 'Use the app', 'pointer'], ['note', 'Pin a note', 'note'], ['draw', 'Draw', 'pen'], ['eraser', 'Erase', 'eraser']]
  return (
    <div className="tools">
      {tools.map(([id, label, icon]) => (
        <button key={id} className={`tool ${tool === id ? 'on' : ''}`} data-key={keysOf(id)[0].toLowerCase()} onClick={() => setTool(id)} aria-label={label} aria-keyshortcuts={ariaOf(id)}><Icon name={icon} size={20} /><Tip label={label} keys={keysOf(id)} side="left" /></button>
      ))}
      <span className="tools-gap" />
      <button className={`tool ${help ? 'on' : ''}`} onClick={() => setShortcutsOpen(!help)} aria-label="Shortcuts" aria-keyshortcuts={ariaOf('help')}><Icon name="keyboard" size={20} /><Tip label="Shortcuts" keys={keysOf('help')} side="left" /></button>
    </div>
  )
}

if (typeof window !== 'undefined') addEventListener('wheel', e => {
  const side = e.target.closest?.('.sidebar, .tools')
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); if (!side) window.zoomAt?.(e.clientX, e.clientY, e.deltaY) }
  else if (e.target.closest?.('.sidebar, .details, .thread, .inspect, [data-scroll]')) e.stopPropagation()
  else if (!side && !e.target.closest?.('[data-wheel]')) unfocusLook()
}, { passive: false, capture: true })

if (typeof window !== 'undefined') addEventListener('scroll', e => {
  const t = e.target
  if (t === document) { if (scrollX || scrollY) scrollTo(0, 0) }
  else if (t.scrollTop || t.scrollLeft) { if (t.matches?.('.app, .center, #root')) { t.scrollTop = 0; t.scrollLeft = 0 } }
}, true)

const SHAPES = {
  card: b => <Card cardId={b.cardId} />,
  lane: b => <LaneLabel agent={b.agent} />,
  mega: b => <div className="mega-title">{b.mega}</div>,
}

export function App() {
  return (
    <div className="app">
      <Center render={b => SHAPES[b.type](b)} />
      <Sync />
      <Refit />
      <Sidebar />
      <Minimap />
      <Tools />
      <Shortcuts />
    </div>
  )
}
