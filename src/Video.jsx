import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTool, useNoteMode, shapeEl } from './canvas.js'
import { useCenter, notesOf, onFrameTouch } from './store.js'
import { useView, setView, useWaitingNotes } from './view.js'
import { Pane } from './Pane.jsx'
import { Icon } from './Icon.jsx'
import { ModeSwitch } from './Blocks.jsx'
import { Tip, keysOf } from './Keys.jsx'

const stop = e => e.stopPropagation()
const hostOf = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

const shownOf = (card, view) => (card.videos || []).map((v, i) => i).filter(i => !(view.app && card.videos.some(v => v.pane)) || card.videos[i].pane)
export const focusedPane = (card, view) => { const shown = shownOf(card, view); return shown.length < 2 ? null : shown.includes(view.videoAt || 0) ? view.videoAt || 0 : shown[0] }

export function otherPane(cardId) {
  const reels = [...(shapeEl(cardId)?.querySelectorAll('.reel[data-i]') || [])]
  if (reels.length < 2) return false
  const next = reels[(reels.findIndex(r => r.classList.contains('focused')) + 1) % reels.length]
  setView(cardId, { videoAt: Number(next.dataset.i) })
  if (document.fullscreenElement?.classList.contains('reel')) document.exitFullscreen().then(() => next.requestFullscreen()).catch(() => {})
  return true
}

export function Video({ card, v, i, box, ver, register, live, lead }) {
  const s = useCenter()
  const view = useView(card.id)
  const noteMode = useNoteMode()
  const el = useRef(null)
  const wrap = useRef(null)
  const [full, setFull] = useState(false)
  const [, resized] = useState(0)
  useEffect(() => { const f = () => setFull(document.fullscreenElement === wrap.current); const r = () => resized(n => n + 1); document.addEventListener('fullscreenchange', f); addEventListener('resize', r); return () => { document.removeEventListener('fullscreenchange', f); removeEventListener('resize', r) } }, [])
  const goFull = () => full ? document.exitFullscreen() : wrap.current?.requestFullscreen().catch(() => {})
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const [state, setState] = useState('loading')
  const [muted, setMuted] = useState(false)
  const [fast, setFast] = useState(false)
  const playBtn = useRef(null)
  useEffect(() => {
    const b = playBtn.current, e = () => el.current
    if (!b) return
    const start = () => { const v = e(); if (!v || state !== 'ready') return; v.playbackRate = 2; setFast(true); if (v.paused) v.play().catch(() => null) }
    const end = () => { const v = e(); if (v) v.playbackRate = 1; setFast(false) }
    b.addEventListener('holdstart', start); b.addEventListener('holdend', end)
    return () => { b.removeEventListener('holdstart', start); b.removeEventListener('holdend', end) }
  }, [state])
  const pane = `video ${v.label}`
  const focusAt = focusedPane(card, view), ring = focusAt === i
  const keys = full || focusAt === null || ring
  const mode = v.pane && view.app ? 'app' : 'video'
  useEffect(() => { if (mode === 'app') el.current?.pause() }, [mode])
  useEffect(() => register(i, () => el.current?.pause()), [i])
  useEffect(() => onFrameTouch(k => { if (k === `${card.id}:app ${v.label}` && focusAt !== null && !ring) setView(card.id, { videoAt: i }) }), [card.id, v.label, focusAt, ring, i])
  useEffect(() => { if (view.seek?.pane === pane && el.current) { el.current.pause(); el.current.currentTime = view.seek.time; setT(view.seek.time); setView(card.id, { seek: null }) } }, [view.seek])
  const toggle = () => { const e = el.current; if (!e || state !== 'ready') return; e.paused ? e.play().catch(() => null) : e.pause() }
  const seek = to => { if (el.current) { el.current.currentTime = to; setT(to) } }
  const sent = notesOf(s, card.id)
  const notes = [...sent, ...useWaitingNotes(card.id, sent.length)].filter(m => m.pane === pane && m.time != null)
  const src = `http://v${hostOf(`${card.id}/${i}`)}.ac.localhost:${__API_PORT__}/api/video/${encodeURIComponent(card.id)}/${i}?v=${encodeURIComponent(ver)}`
  useLayoutEffect(() => { setState('loading'); setT(0); setDur(0); setPlaying(false) }, [src])
  const fullBtn = <button className="video-btn" data-key={ring || full ? 'f' : undefined} onClick={goFull} aria-label={full ? 'Exit full screen' : 'Full screen'} ><Icon name={full ? 'minimize' : 'maximize'} /><Tip label={full ? 'Exit full screen' : 'Full screen'} keys={ring || full ? keysOf('full') : []} /></button>
  const pick = v.pane && full && <ModeSwitch cardId={card.id} app={mode === 'app'} />
  const at = full ? { x: 0, y: 0, w: innerWidth, h: innerHeight } : box
  return (
    <div ref={wrap} data-i={i} data-key={focusAt !== null && !ring && !full ? 'o' : undefined} onClick={e => { if (e.target === wrap.current && focusAt !== null && !ring) setView(card.id, { videoAt: i }) }} className={`reel ${mode === 'app' ? 'reel-app' : ''} ${playing ? 'playing' : ''} ${ring ? 'focused' : ''}`} onPointerDownCapture={() => { if (focusAt !== null && !ring) setView(card.id, { videoAt: i }); if (noteMode) el.current?.pause() }}>
      {mode === 'app' && (
        <Pane frameKey={`${card.id}:app ${v.label}`} version={v.label} pane={v.pane} box={at} live={live} head={<>
          {!v.unnamed && <span className="head-label">{v.label}</span>}{full && lead}{pick}
          {v.pane.try?.length > 0 ? <ol className="try-it"><b>Try it</b>{v.pane.try.map((t, k) => <li key={k}>{t}</li>)}</ol> : <span className="try-it" />}
          {fullBtn}
        </>} />
      )}
      <Pane frameKey={`${card.id}:${pane}`} box={at} time={t} hidden={mode === 'app'}>
        <video className="video" ref={el} src={src} preload="metadata" playsInline muted={muted}
          onLoadedMetadata={e => { setDur(e.currentTarget.duration || 0); setState('ready') }}
          onError={() => setState('failed')}
          onTimeUpdate={e => setT(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        {state === 'ready' && <button className="video-hit" onPointerDown={stop} onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{!playing && <span className="big-play"><Icon name="play" size={34} /></span>}</button>}
        {fast && <span className="speed-mark" aria-live="polite">2x</span>}
        {state === 'loading' && <div className="pane-loading"><div className="spinner" /></div>}
        {state === 'failed' && <div className="pane-empty video-failed">This video does not play here. Download it to watch.</div>}
        <div className="video-top" onPointerDown={stop}>
          {!v.unnamed && <span className="video-label">{v.label}</span>}
          {full && lead}{pick}
        </div>
        <div className="video-controls" onPointerDown={stop}>
          <button ref={playBtn} className="play" data-key={keys && mode === 'video' ? 'space' : undefined} data-hold="2x" onClick={toggle} disabled={state !== 'ready'} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} /></button>
          <div className="scrub">
            <input type="range" min={0} max={dur || 1} step={0.01} value={t} onChange={e => seek(Number(e.target.value))} aria-label={`${v.label} position`} />
            <div className="scrub-fill" style={{ width: `${dur ? (t / dur) * 100 : 0}%` }} />
            {dur > 0 && notes.map(m => (
              <button key={m.id} className={`scrub-note ${m.waiting ? 'waiting' : ''} ${view.hotNote === m.id ? 'hot' : ''}`} style={{ left: `${(m.time / dur) * 100}%` }} title={m.text}
                onMouseEnter={() => setView(card.id, { hotNote: m.id })} onMouseLeave={() => setView(card.id, { hotNote: null })}
                onClick={() => { el.current?.pause(); seek(m.time) }}>{m.n}</button>
            ))}
          </div>
          <span className="clock">{clock(t)} <i>/ {clock(dur)}</i></span>
          <button data-key={keys && mode === 'video' ? 'm' : undefined} className={`video-btn ${muted ? '' : 'on'}`} onClick={() => setMuted(x => !x)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} title={muted ? 'Sound off' : 'Sound on'}>
            <Icon name={muted ? 'mute' : 'volume'} />
          </button>
          <a className="video-btn" href={`${src}&download=1`} download aria-label="Download" title="Download"><Icon name="download" /></a>
          {fullBtn}
        </div>
      </Pane>
    </div>
  )
}

export function useVideos() {
  const tool = useTool()
  const pausers = useRef([])
  useEffect(() => { if (tool === 'draw') pausers.current.forEach(p => p?.()) }, [tool])
  return { live: tool === 'select', register: (k, f) => { pausers.current[k] = f } }
}
