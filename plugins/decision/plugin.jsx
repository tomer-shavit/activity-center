import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CARD_W, HEAD, BODY, PAD, post, useNoteMode, goNext, hold, dropHolds, useHold, HOLD } from '../../src/kit.js'

const stop = e => e.stopPropagation()

function ConfirmSend({ option, landed, onYes, onClose }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [leaving, setLeaving] = useState(false)
  const cancel = useRef(null), yes = useRef(null), shownText = useRef(null), openedAt = useRef(performance.now())
  const sending = useRef(false)
  const leave = () => { if (!sending.current) setLeaving(true) }
  useEffect(() => {
    cancel.current.focus()
    const keys = e => {
      e.stopPropagation()
      if (e.type !== 'keydown') return
      if (e.key === 'Escape') { e.preventDefault(); leave() }
      if (e.key === 'Tab') {
        e.preventDefault()
        const stops = [shownText.current, cancel.current, yes.current].filter(el => !el.disabled)
        const at = stops.indexOf(document.activeElement)
        ;(at < 0 ? cancel.current : stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]).focus()
      }
    }
    window.addEventListener('keydown', keys, true)
    window.addEventListener('keyup', keys, true)
    return () => { window.removeEventListener('keydown', keys, true); window.removeEventListener('keyup', keys, true) }
  }, [])
  useEffect(() => { if (landed) setLeaving(true) }, [landed])
  const confirm = async () => {
    if (busy || leaving || performance.now() - openedAt.current < 400) return
    sending.current = true; setBusy(true); setErr(null)
    try { await onYes(); sending.current = false; leave() }
    catch (e) { sending.current = false; setErr(e.message === 'offline' ? 'The Activity Center did not answer, so this may not have saved. Try again. It cannot send twice.' : `Not approved. ${e.message}`); setBusy(false) }
  }
  return createPortal(
    <div className={`confirm-back ${leaving ? 'leaving' : ''}`} onClick={e => e.target === e.currentTarget && leave()} onPointerDown={stop} onWheel={stop} onKeyDown={stop} onAnimationEnd={e => leaving && e.target === e.currentTarget && onClose()}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-to">
        <h2 id="confirm-title">Are you sure?</h2>
        <div id="confirm-to" ref={shownText} tabIndex={0}>
          <div className="confirm-label">This sends a message to</div>
          <ul>{option.sendsTo.map(t => <li key={t} dir="auto">{t}</li>)}</ul>
          <div className="confirm-message" dir="auto">{option.message}</div>
        </div>
        {err && <div className="confirm-err" role="alert">{err}</div>}
        <div className="confirm-actions">
          <button ref={cancel} className="btn ghost" disabled={busy} onClick={leave}>Cancel</button>
          <button ref={yes} className="btn primary" disabled={busy} onClick={confirm}>{busy ? 'Approving…' : 'Yes, send it'}</button>
        </div>
      </div>
    </div>,
    document.fullscreenElement || document.body,
  )
}

function View({ card }) {
  const note = useNoteMode()
  const [ask, setAsk] = useState(null)
  const shown = o => ({ question: card.question, title: o.title, notice: o.notice, sendsTo: o.sendsTo, message: o.message })
  const asking = ask && card.options.find(o => o.label === ask.label && JSON.stringify(shown(o)) === ask.shown)
  useEffect(() => { if (ask && !asking) setAsk(null) }, [ask, asking])
  const pick = (label, confirmed) => post('/api/messages', { cardId: card.id, verdict: `pick:${label}`, text: '', confirmed }).then(() => goNext(card.id))
  const held = useHold(`pick:${card.id}`)
  const name = o => `Option ${card.options.indexOf(o) + 1}`
  const choose = o => {
    if (held?.timer) { dropHolds(card.id); if (held.label === name(o)) return }
    if (note || held?.busy || card.picked === o.label || !getSelection().isCollapsed) return
    if (o.sendsTo) setAsk({ label: o.label, shown: JSON.stringify(shown(o)) })
    else hold(`pick:${card.id}`, { cardId: card.id, verdict: `pick:${o.label}`, text: '' }, () => goNext(card.id), undefined, name(o))
  }
  return (
    <div className="decision" style={{ left: PAD * 2, top: HEAD + PAD * 2, width: CARD_W - PAD * 4, height: BODY - PAD * 4 }} onPointerDown={stop}>
      <div className="question">{card.question}</div>
      <div className={`options ${card.picked ? 'has-pick' : ''}`}>
        {card.options.map((o, i) => (
          <button key={o.label} data-key={i < 9 ? String(i + 1) : undefined} className={`option ${card.recommend === o.label ? 'rec' : ''} ${card.picked === o.label ? 'picked' : ''} ${held?.timer && held.label === name(o) ? 'held' : ''}`} style={{ '--hold': `${HOLD}ms` }} onClick={() => choose(o)}>
            <span className="option-letter">{card.picked === o.label ? '✓' : i + 1}</span>
            <span className="option-title">{o.title || o.label}</span>
            {o.notice && <span className="option-notice">{o.notice}</span>}
            {held?.timer && held.label === name(o) ? <span className="rec-tag">Undo</span> : card.recommend === o.label && <span className="rec-tag">Agent recommends</span>}
            {held?.error && held.label === name(o) && <span className="option-notice" role="alert">{held.error}</span>}
          </button>
        ))}
      </div>
      {asking && <ConfirmSend key={asking.label} option={asking} landed={card.picked === asking.label} onYes={() => pick(asking.label, shown(asking))} onClose={() => setAsk(null)} />}
    </div>
  )
}

export default {
  kind: 'decision',
  does: 'Make a call',
  icon: <><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>,
  color: { bg: 'var(--warn-bg)', fg: 'var(--warn)' },
  asks: true,
  View,
}
