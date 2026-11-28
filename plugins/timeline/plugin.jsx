import { useEffect, useMemo, useRef } from 'react'
import { HEAD, BODY, PAD, SidePanel, setView, pinsOf, stepAt } from '../../src/kit.js'

const stop = e => e.stopPropagation()
const TONES = { bad: 'Problem', warn: 'Worth a look', ok: 'As expected' }
const DEFAULT_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const PINNED = 100
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR
function sinceText(ms) {
  if (ms === 0) return 'same moment'
  if (ms < SECOND) return `+${ms} ms`
  if (ms < MINUTE) return `+${Math.round(ms / SECOND)} s`
  if (ms < HOUR) return `+${Math.round(ms / MINUTE)} min`
  if (ms < DAY) return `+${Math.round(ms / HOUR)} h`
  const days = Math.round(ms / DAY)
  return `+${days} ${days === 1 ? 'day' : 'days'}`
}

function laidOut(events, timeZone) {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  const sorted = events.map((e, i) => ({ ...e, ms: Date.parse(e.at), i })).sort((a, b) => a.ms - b.ms || a.i - b.i)
  return sorted.map((e, n) => {
    const before = sorted[n - 1], date = new Date(e.ms)
    return { ...e, n: n + 1, day: day.format(date), clock: clock.format(date), utc: date.toISOString().slice(11, 19), since: before ? sinceText(e.ms - before.ms) : null }
  })
}

const zoneName = timeZone => {
  const offset = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value
  return `${timeZone.split('/').pop().replaceAll('_', ' ')}, ${offset}`
}

function Timeline({ card, selected, pins = {}, onPick }) {
  const timeZone = card.timeZone || DEFAULT_ZONE
  const events = useMemo(() => laidOut(card.events, timeZone), [card.events, timeZone])
  const lanes = useMemo(() => [...new Set(events.map(e => e.who))], [events])
  const at = Math.max(0, events.findIndex(e => e.id === selected))
  const event = events[at]
  const list = useRef(null)
  useEffect(() => {
    const box = list.current, row = box?.querySelector('.tl-row.on')
    if (!row) return
    const scale = box.getBoundingClientRect().height / box.offsetHeight || 1
    const top = (row.getBoundingClientRect().top - box.getBoundingClientRect().top) / scale, bottom = top + row.offsetHeight
    if (top < PINNED) box.scrollBy({ top: top - PINNED, behavior: 'smooth' })
    else if (bottom > box.clientHeight) box.scrollBy({ top: bottom - box.clientHeight, behavior: 'smooth' })
  }, [event.id])
  const step = by => { const next = events[at + by]; if (next) onPick(next.id) }
  const keys = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowDown' ? 1 : -1) }
  }
  const columns = { gridTemplateColumns: `150px repeat(${lanes.length}, minmax(140px, 1fr))` }
  return (
    <div className="tl" data-scroll tabIndex={-1} style={{ left: PAD, top: HEAD + PAD, width: `calc(100% - ${PAD * 2}px)`, height: BODY - PAD * 2 }} onPointerDown={stop} onWheel={stop} onKeyDown={keys}>
      <div className="tl-main">
        <div className="tl-list" ref={list}>
          <div className="tl-row tl-head" style={columns}>
            <span className="tl-zone">Time<i>{zoneName(timeZone)}</i></span>
            {lanes.map(who => <span key={who} title={who}>{who}</span>)}
          </div>
          {events.map((e, n) => (
            <div key={e.id} className="tl-span">
              {e.day !== events[n - 1]?.day && <div className="tl-day">{e.day}</div>}
              <div className={`tl-row ${e.id === event.id ? 'on' : ''}`} style={columns} onClick={() => onPick(e.id)}>
                <span className="tl-time">{e.clock}{e.since && <i>{e.since}</i>}</span>
                {lanes.map(who => (
                  <span key={who} className="tl-cell">
                    {who === e.who && (
                      <button className={`tl-event ${e.tone || ''}`} data-id={e.id} title={e.what} aria-pressed={e.id === event.id}>
                        {(pins[e.id] || []).map(k => <span key={k} className="step-n">{k}</span>)}
                        {e.tone && <i className={`tl-dot ${e.tone}`} />}
                        <span>{e.what}</span>
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <SidePanel id={event.id} card={card} label={event.what} at={at} count={events.length} onStep={i => onPick(events[i].id)}>
        <div className="tl-when">{event.clock}<span>{event.day} · {event.utc} UTC</span></div>
        <div className="inspect-who">{event.who}{event.tone && <span className={`inspect-tone ${event.tone}`}>{TONES[event.tone]}</span>}</div>
        <h3>{event.what}</h3>
        {event.detail && <p>{event.detail}</p>}
        {event.proof?.length > 0 && (
          <section>
            <h4>Proof</h4>
            {event.proof.map((p, i) => <div key={i} className="d-item"><span className="check">✓</span>{p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.text}</a> : p.text}</div>)}
          </section>
        )}
      </SidePanel>
    </div>
  )
}

function View({ card, view }) {
  const spotted = view.spot?.point
  const first = card.events.reduce((a, e) => Date.parse(e.at) < Date.parse(a.at) ? e : a).id
  const picked = card.events.some(e => e.id === view.event)
  useEffect(() => { if (card.events.some(e => e.id === spotted)) setView(card.id, { event: spotted }) }, [view.spot])
  useEffect(() => { if (!picked) setView(card.id, { event: first }) }, [picked, first])
  const pick = id => { const spot = stepAt(card, view, id); setView(card.id, spot ? { event: id, spot } : { event: id }) }
  return <Timeline card={card} selected={view.event} pins={pinsOf(view)} onPick={pick} />
}

function about(card, view) {
  const e = card.events.find(x => x.id === view.event)
  return e && { label: e.what, elements: [{ event: e.id, at: e.at, who: e.who, text: e.what }] }
}

export default {
  kind: 'timeline',
  does: 'See what happened',
  icon: <><path d="M6 3v18" /><circle cx="6" cy="7" r="2.5" fill="currentColor" /><circle cx="6" cy="16" r="2.5" fill="currentColor" /><path d="M12 7h9" /><path d="M12 16h6" /></>,
  color: { bg: 'var(--pink-bg)', fg: 'var(--pink)' },
  View,
  about,
  seeStep: (card, view, spot) => !spot.hover && {},
}
