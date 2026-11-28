import { useState } from 'react'
import { Pane, Video, useVideos, Compare, ChangeNote, Toolbar, Switch, isLive, setView, post, strip, goNext } from '../../src/kit.js'

function lookOf(card, view) {
  const opts = card.options
  const shown = opts.some(o => o.label === view.shown) ? view.shown : (card.picked || opts[0].label)
  return { shown, opt: opts.find(o => o.label === shown) || opts[0], today: !!(view.today && card.today) }
}

function panes(card, view) {
  const shown = view.today ? 'today' : (view.shown || card.picked || card.options[0].label)
  const o = card.options.find(o => o.label === shown)
  return [{ key: o?.video && !view.today ? `${o.pane && view.app ? 'app' : 'video'} ${o.label}` : `option ${shown}`, ...strip }]
}

function View({ card, live, hot, view }) {
  const [d, setD] = useState(null)
  const [again, setAgain] = useState(0)
  const opts = card.options
  const { shown, opt, today } = lookOf(card, view)
  const i = opts.indexOf(opt), cur = today ? -1 : i
  const box = strip
  const choose = () => card.picked !== shown && post('/api/messages', { cardId: card.id, verdict: `pick:${shown}`, text: '' }).then(() => goNext(card.id))
  const reels = useVideos()
  const looks = small => <Switch small={small} options={opts.map((o, i) => ({ hotkey: [i < 9 && String(i + 1), i === cur - 1 && 'arrowleft', i === cur + 1 && 'arrowright'].filter(Boolean).join(' ') || undefined, key: o.label, label: String(i + 1), title: o.note, on: o.label === shown && !today, picked: card.picked === o.label }))} onPick={k => setView(card.id, { shown: k, today: false })} />
  return (
    <>
      {opt.video && today && <Pane key="today" frameKey={`${card.id}:option today`} pane={card.today} box={box} live={live} hot={hot} />}
      {opt.video && !today && <Video key="opt" card={card} v={{ label: shown, file: opt.video, pane: opt.pane, unnamed: true }} i={i} box={box} ver={`${opt.video}:${opt.mtime || ''}`} register={reels.register} live={live} lead={looks(true)} />}
      {opt.video ? null : card.today
        ? <Compare box={box} base={{ key: `${card.id}:option today`, pane: card.today }} cur={{ key: `${card.id}:option ${shown}`, pane: opt.pane }}
            showing={today ? 'base' : 'cur'} live={live} hot={hot} onDiff={setD} again={again}
            marks={{ base: [], cur: (card.marks || []).filter(m => m.pane === `option ${shown}`) }} />
        : <Pane key={`opt-${shown}`} frameKey={`${card.id}:option ${shown}`} version={shown} pane={opt.pane} box={box} live={live} hot={hot}
            marks={(card.marks || []).filter(m => m.pane === `option ${shown}`)} />}
      <Toolbar>
        {looks()}
        <span className="looks-note">{today ? 'How it looks today' : opt.note}</span>
        {card.today && !today && !opt.video && isLive(card.today) && isLive(opt.pane) && <ChangeNote d={d} onAgain={() => setAgain(a => a + 1)} />}
        {card.today && <button data-key="0" className={`today-btn ${today ? 'on' : ''}`} onClick={() => setView(card.id, { today: !today })}>{today ? `Back to look ${i + 1}` : 'Show today'}</button>}
        <button className="btn primary pick" onClick={choose}>{card.picked === shown ? `✓ Picked ${i + 1}` : today ? `Pick ${i + 1}` : 'Pick this one'}</button>
      </Toolbar>
    </>
  )
}

export default {
  kind: 'variants',
  picks: true,
  does: 'Pick a look',
  icon: <><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></>,
  color: { bg: 'var(--violet-bg)', fg: 'var(--violet)' },
  View,
  panes,
  seeNote: m => m.pane === 'option today' ? { today: true }
    : m.pane.startsWith('option ') ? { shown: m.pane.slice(7), today: false }
    : /^(video|app) /.test(m.pane) ? { shown: m.pane.replace(/^\S+ /, ''), today: false } : {},
  modes: (card, view) => { const { opt, today } = lookOf(card, view); return !!(!today && opt.video && opt.pane) },
}
