import { Video, useVideos, inner } from '../../src/kit.js'

const shown = (card, view) => { const app = view?.app && card.videos.some(v => v.pane); return card.videos.map((v, i) => ({ v, i })).filter(x => !app || x.v.pane) }

function panes(card, view) {
  const all = shown(card, view), n = all.length, gap = 12, w = (inner.w - gap * (n - 1)) / n
  return all.map(({ v }, k) => ({ key: `${v.pane && view?.app ? 'app' : 'video'} ${v.label}`, ...inner, x: inner.x + k * (w + gap), w }))
}

function View({ card, view }) {
  const { live, register } = useVideos()
  const boxes = panes(card, view)
  return shown(card, view).map(({ v, i }, k) => (
    <Video key={`${v.label}-${v.file}-${v.mtime || ''}`} card={card} v={v} i={i} box={boxes[k]} ver={`${v.file}:${v.mtime || ''}`} register={register} live={live} />
  ))
}

export default {
  kind: 'video',
  does: 'Watch a video',
  icon: <><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" /><path d="m6.2 5.3 3.1 3.9" /><path d="m12.4 3.4 3.1 4" /><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></>,
  color: { bg: 'var(--rose-bg)', fg: 'var(--rose)' },
  View,
  panes,
  modes: card => card.videos.some(v => v.pane),
}
