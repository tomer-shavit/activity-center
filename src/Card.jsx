import { Component, Fragment, useEffect, useRef, useState } from 'react'
import { HEAD, BODY, APP_W, toMain, unseenElsewhere } from './geometry.js'
import { delivery, messageCan, wakeOf } from './states.js'
import { Icon } from './Icon.jsx'
import { useCenter, frames, lookAt, pointsIn, presenceOf, ago, notesOf, eraseNote, setFocus, megaOfCard, useSayTo, setSayTo, getSayTo, useSeen, markSeen } from './store.js'
import { useView, setView, viewOf } from './view.js'
import { ModeSwitch, Text, Composer } from './Blocks.jsx'
import { PLUGINS, panesOf } from './plugins.js'
import { canvas, boxOf, hits, around, strokeBox, toScreen, shapeEl, sentStrokes, useTool, fly, toggleCardFull } from './canvas.js'
import { Tip, keysOf, ariaOf } from './Keys.jsx'
import { focusedPane } from './Video.jsx'

const web = u => /^https?:\/\//i.test(u || '')

const STATUS = { 'needs-you': 'Your turn', 'agent-working': 'Agent is on it', approved: 'Approved', fyi: 'Just so you know' }
const stop = e => e.stopPropagation()

function Details({ card, open, setHot }) {
  const sec = (title, items, render) => items?.length ? <section><h4>{title}</h4>{items.map(render)}</section> : null
  return (
    <div className={`details ${open ? 'open' : ''}`} style={{ top: HEAD, height: BODY }} onPointerDown={stop} onWheel={stop}>
      {sec('What changed', card.changed, (c, i) => (
        <div key={i} className="d-item" onMouseEnter={() => c.mark && setHot(c.mark)} onMouseLeave={() => setHot(null)}>
          {c.mark ? <span className="pin-num">{c.mark}</span> : <span className="bullet" />}{c.text}
        </div>))}
      {sec('Still left', card.left, (t, i) => <div key={i} className="d-item"><span className="bullet warn" />{t?.text ?? t}</div>)}
      {sec('Chose without you', card.decided, (t, i) => <div key={i} className="d-item"><span className="bullet" />{t?.text ?? t}</div>)}
      {sec('Proof', card.proof, (p, i) => <div key={i} className="d-item"><span className="check">✓</span>{web(p.url) ? <a href={p.url} target="_blank" rel="noreferrer">{p.text}</a> : p.text}</div>)}
      {web(card.pr) && <a className="d-pr" href={card.pr} target="_blank" rel="noreferrer">Open the code change on GitHub ↗</a>}
    </div>
  )
}

export function Who({ card, task }) {
  const s = useCenter()
  useTick()
  const p = presenceOf(s, card)
  const state = p.listening ? 'on' : p.live ? 'recent' : 'off'
  const head = p.listening ? 'Agent is listening' : p.live ? `Agent was here ${ago(p.last)}` : p.last ? `No agent connected · last seen ${ago(p.last)}` : 'No agent connected'
  return (
    <div className={`who who-${state}`}>
      <i />
      <span className="who-text" title={[task, head, p.lane?.line].filter(Boolean).join('\n')}>{task ? <><b>{task}</b><span>{head}</span></> : <><b>{head}</b>{p.lane?.line && <span>{p.lane.line}</span>}</>}</span>
      {web(p.lane?.thread) && <a className="who-link" href={p.lane.thread} target="_blank" rel="noreferrer">Open agent</a>}
    </div>
  )
}

function useTick() {
  const [, set] = useState(0)
  useEffect(() => { const t = setInterval(() => set(n => n + 1), 30e3); return () => clearInterval(t) }, [])
}

const pics = m => m.images?.length > 0 && <span className="msg-pics">{m.images.map((f, i) => <a key={i} href={`/api/image/${m.id}/${i}`} target="_blank" rel="noreferrer" title="Open full size"><img src={`/api/image/${m.id}/${i}`} alt={f.split('/').pop()} /></a>)}</span>

export function Thread({ card, messages }) {
  const plugin = PLUGINS[card.kind]
  useTick()

  async function where() {
    const cb = boxOf(card.id)
    const strokes = cb ? canvas().strokes.filter(k => hits(strokeBox(k), cb)) : []
    if (!strokes.length) return { strokes }
    const b = around(strokes.map(strokeBox))
    const local = { x: b.x - cb.x, y: b.y - cb.y, w: b.w, h: b.h }
    const cx = local.x + local.w / 2, cy = local.y + local.h / 2
    const panes = panesOf(card, viewOf(card.id))
    const pane = panes.find(p => cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h)
    if (!pane) return { strokes }
    const cl = v => Math.min(1, Math.max(0, v))
    const el = frames.get(`${card.id}:${pane.key}`)
    const tl = toScreen({ x: b.x, y: b.y }), br = toScreen({ x: b.x + b.w, y: b.y + b.h })
    const fr = pane.key.startsWith('app ') && el?.getBoundingClientRect()
    const [x0, y0, x1, y1] = fr
      ? [cl((tl.x - fr.left) / fr.width), cl((tl.y - fr.top) / fr.height), cl((br.x - fr.left) / fr.width), cl((br.y - fr.top) / fr.height)]
      : [cl((local.x - pane.x) / pane.w), cl((local.y - pane.y) / pane.h), cl((local.x + local.w - pane.x) / pane.w), cl((local.y + local.h - pane.y) / pane.h)]
    const region = { x: +x0.toFixed(3), y: +y0.toFixed(3), w: +(x1 - x0).toFixed(3), h: +(y1 - y0).toFixed(3) }
    const key = `${card.id}:${pane.key}`, scale = pane.w / APP_W
    if (pane.key.startsWith('video ')) {
      const el = shapeEl(card.id)?.querySelectorAll('video')[panes.indexOf(pane)]
      return { strokes, pane: pane.key, region, page: null, elements: null, time: el ? +el.currentTime.toFixed(2) : null }
    }
    const host = shapeEl(card.id)
    if (host?.querySelector('[data-point]')) return { strokes, pane: pane.key, region, page: null, elements: pointsIn(host, { left: tl.x, right: br.x, top: tl.y, bottom: br.y }) }
    const fh = fr ? el.offsetHeight : pane.h / scale
    return { strokes, pane: pane.key, region, ...await lookAt(key, { x: x0 * APP_W, y: y0 * fh, w: (x1 - x0) * APP_W, h: (y1 - y0) * fh }) }
  }
  async function make(t, images) {
    setView(card.id, { eraseErr: null })
    const w = await where().catch(() => ({ strokes: [] }))
    const said = plugin?.about?.(card, viewOf(card.id))
    return { body: { cardId: card.id, text: t, images, pane: w.pane, region: w.region, page: w.page, elements: w.elements || said?.elements, time: w.time }, after: () => { sentStrokes(w.strokes.map(k => k.id)); said?.clear?.() } }
  }
  const verdictText = m => { const l = m.verdict.replace(/^pick:/, ''), n = (was(m) ? card.earlier.find(e => e.id === m.cardId)?.labels : card.options?.map?.(o => o.label))?.indexOf(l) ?? -1; return `Picked ${n >= 0 ? n + 1 : l}` }
  const was = m => m.cardId && m.cardId !== card.id
  const s = useCenter()
  const mega = megaOfCard(s, card), main = useSayTo() === 'mega' && !!mega
  const shown = messages.filter(m => toMain(card, m) === main)
  useEffect(() => {
    const last = messages.filter(m => !was(m)).at(-1)
    if (mega && last && toMain(card, last)) setSayTo('mega')
    return () => setSayTo('agent')
  }, [])
  const seenThere = useSeen(card.id, main ? 'agent' : 'mega'), newest = shown.filter(m => !was(m)).at(-1)?.at
  useEffect(() => { if ((getSayTo() === 'mega' && !!mega) === main) markSeen(card.id, main ? 'mega' : 'agent', newest) }, [card.id, main, newest])
  const cue = !!mega && unseenElsewhere(card, messages.filter(m => !was(m)), main, seenThere)
  const own = [...(card.note && !main ? [{ id: 'note', from: 'agent', text: card.note }] : []), ...shown.filter(m => !was(m))], all = [...shown.filter(was), ...own]
  const view = useView(card.id)
  const spot = (m, i, stay, hover) => {
    const at = { msg: m.id, i, point: m.steps[i].point, hover }
    const also = plugin?.seeStep ? plugin.seeStep(card, view, at, stay) : {}
    if (also) setView(card.id, { spot: at, ...also })
  }
  const box = useRef(null)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [all.length, main])
  useEffect(() => {
    const li = view.spot?.fromNode && box.current?.querySelector('.steps li.on')
    if (!li) return
    const b = box.current.getBoundingClientRect(), r = li.getBoundingClientRect()
    if (r.top < b.top || r.bottom > b.bottom) box.current.scrollTop += r.top - b.top - (b.height - r.height) / 2
  }, [view.spot])
  const lastSteps = [...own].reverse().find(m => m.steps)
  const who = presenceOf(s, card)
  const last = own[own.length - 1]
  const pin = Object.fromEntries(notesOf(s, card.id).map(m => [m.id, m.n]))
  const showNote = m => {
    const k = m.pane
    const patch = k.startsWith('app ') ? { app: true } : k.startsWith('video ') && m.time != null ? { app: false, seek: { pane: k, time: m.time } } : m.time != null ? { seek: { pane: k, time: m.time } } : {}
    setView(card.id, { ...patch, ...plugin?.seeNote?.(m), hotNote: m.id })
  }
  useEffect(() => { if (lastSteps && view.spot?.msg !== lastSteps.id) spot(lastSteps, 0, true) }, [lastSteps?.id])
  const about = plugin?.about?.(card, view)
  return (
    <div className="thread" onPointerDown={stop} onWheel={stop}>
      <Who card={card} task={s.lanes[card.agent]?.task || card.agent} />
      <div className="messages" ref={box}>
        {main && !all.length && <div className="thread-empty">Notes to the main agent and its answers show here.</div>}
        {all.map((m, k) => <Fragment key={m.id}>
          {was(m) && m.cardId !== all[k - 1]?.cardId && <div className="thread-was"><span>Earlier card: {card.earlier.find(e => e.id === m.cardId)?.title}</span></div>}
          {!was(m) && k > 0 && was(all[k - 1]) && <div className="thread-was">This card</div>}
          <div className={`msg ${m.from === 'person' ? 'me' : 'agent'} ${pin[m.id] ? 'pinned' : ''} ${view.hotNote === m.id ? 'hot' : ''}`}
            onClick={() => pin[m.id] && getSelection().isCollapsed && showNote(m)} onMouseEnter={() => pin[m.id] && setView(card.id, { hotNote: m.id })} onMouseLeave={() => pin[m.id] && setView(card.id, { hotNote: null })}>
            {pin[m.id] && messageCan(m, 'erase') && <button className="msg-x" aria-label={`Erase note ${pin[m.id]}`} title="Erase note" onClick={e => { e.stopPropagation(); eraseNote(card.id, m.id) }}>×</button>}
            <Text badge={pin[m.id] && <span className="note-n small">{pin[m.id]}</span>} lead={m.verdict && verdictText(m)} text={m.text} />
            {pics(m)}
            {m.steps && <ol className="steps">{m.steps.map((st, i) => {
              const on = view.spot?.msg === m.id && view.spot.i === i
              return <li key={i} className={on ? 'on' : ''} onMouseEnter={() => spot(m, i, false, true)} onClick={() => spot(m, i)}><span className="step-n">{i + 1}</span>{st.text}</li>
            })}</ol>}
            {m.from === 'person' && <span className="meta">{m.newTasks ? `${m.newTasks.length} new ${m.newTasks.length === 1 ? 'task' : 'tasks'} · ${m.megaReadAt ? '✓ main agent has them' : 'sent'}` : m.to ? (m.megaReadAt ? 'to main agent · ✓ it has it' : 'to main agent · sent') : m.agentReadAt ? '✓ agent has it' : m.megaReadAt ? 'manager has it' : 'sent'}</span>}
          </div>
        </Fragment>)}
        {last?.from === 'person' && last.to ? (last.megaReadAt ? null : <div className="pending">{{ failed: `Could not wake the main agent: ${last.wake?.error}`, sent: "Sent to the main agent's thread." }[wakeOf(last)] || 'Waiting for the main agent to pick it up'}</div>) : last?.from === 'person' && (delivery(last) === 'agent-has-it' && who.live
          ? <div className="msg agent typing" title="The agent has your message and is working on it"><i /><i /><i /></div>
          : <div className="pending">{{
            'agent-has-it': 'The agent read it and is not connected now.',
            'agent-wake-failed': `${last.megaReadAt ? 'The manager has it. ' : ''}Could not wake the agent: ${last.wake?.error}`,
            'agent-woken': "Sent to the agent's thread. Waiting for the agent to read it.",
            'manager-has-it': 'The manager has it. The agent has not read it yet.',
            'manager-wake-failed': `Could not wake the manager: ${last.wake?.error}`,
            'manager-woken': "Sent to the manager's thread.",
          }[delivery(last)] || (who.live ? 'Waiting for the agent to pick it up' : 'No agent is connected. Your message waits for one.')}</div>)}
      </div>
      <Composer id={card.id} cardId={card.id} hint={about?.hint || 'Reply, or ask for a change'} about={about} note={view.eraseErr} make={make} mega={mega} cue={cue} />
    </div>
  )
}

export class Guard extends Component {
  state = { error: null, at: undefined }
  static getDerivedStateFromError(error) { return { error } }
  static getDerivedStateFromProps(props, state) { return props.at === state.at ? null : { error: null, at: props.at } }
  render() { return this.state.error ? <div className="card"><div className="card-head" style={{ height: HEAD }}><span className="title">This card could not be shown</span></div><div className="empty">{String(this.state.error.message || this.state.error)}</div></div> : this.props.children }
}

export function Card({ cardId }) {
  const at = useCenter().cards.find(c => c.id === cardId)?.updatedAt
  return <Guard at={at}><CardBody cardId={cardId} /></Guard>
}

function CardBody({ cardId }) {
  const [, redraw] = useState(0)
  useEffect(() => { const back = () => { redraw(n => n + 1); window.centerAt && fly(window.centerAt, 300) }; const on = () => redraw(n => n + 1); window.addEventListener('center-unfull', back); document.addEventListener('fullscreenchange', on); return () => { window.removeEventListener('center-unfull', back); document.removeEventListener('fullscreenchange', on) } }, [])
  const s = useCenter()
  const view = useView(cardId)
  const live = useTool() === 'select'
  const [hot, setHot] = useState(null)
  const card = s.cards.find(c => c.id === cardId)
  if (!card) return null
  const count = (card.changed?.length || 0) + (card.left?.length || 0) + (card.decided?.length || 0) + (card.proof?.length || 0)
  const plugin = PLUGINS[card.kind]
  const twoWays = !!plugin?.modes?.(card, view)
  const title = card.status === 'needs-you' && !plugin?.asks && card.question || card.title
  const full = !!document.fullscreenElement
  const paneKeys = focusedPane(card, view) !== null
  return (
    <div className={`card card-${card.status}`} onPointerDownCapture={() => setFocus(cardId)}>
      <div className="card-head" style={{ height: HEAD }}>
        <span className="kind-dot" style={plugin?.color && { background: plugin.color.bg, color: plugin.color.fg }}><Icon paths={plugin?.icon} /></span>
        <span className="title" title={title} onPointerDown={stop}>{title}</span>
        {twoWays && <ModeSwitch cardId={cardId} app={view.app} />}
        <span className={`status status-${card.status}`}>{STATUS[card.status] || card.status}</span>
        {count > 0 && <button data-key="i" className={`details-btn ${view.details ? 'on' : ''}`} onPointerDown={stop} onClick={() => setView(cardId, { details: !view.details })} aria-keyshortcuts={ariaOf('details')}>Details<Tip label="Details" keys={keysOf('details')} /></button>}
        <button className="icon-btn" data-key={paneKeys ? undefined : 'f'} onPointerDown={stop} onClick={() => toggleCardFull(cardId)} aria-label={full ? 'Exit full screen' : 'Full screen'} aria-keyshortcuts={paneKeys ? undefined : ariaOf('full')}><Icon name={full ? 'minimize' : 'maximize'} /><Tip label={full ? 'Exit full screen' : 'Full screen'} keys={paneKeys ? [] : keysOf('full')} /></button>
      </div>
      {plugin && <plugin.View card={card} view={view} live={live} hot={hot} />}
      <Details card={card} open={view.details} setHot={setHot} />
    </div>
  )
}
