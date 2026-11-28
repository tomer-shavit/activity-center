import { useCenter, useFocus } from './store.js'
import { fly, useCanvas, around } from './canvas.js'

const KINDS = [['needs-you', 'Waiting on you'], ['agent-working', 'Agent on it']]

export function Minimap() {
  const s = useCenter()
  const focus = useFocus()
  const boxes = useCanvas(c => c.boxes)
  const cards = Object.fromEntries(s.cards.map(c => [c.id, c]))
  const shown = boxes.filter(x => x.type === 'card' && cards[x.cardId] && !cards[x.cardId].archived)
  if (!shown.length) return null
  const b = around(shown), all = { x: b.x - 200, y: b.y - 200, w: b.w + 400, h: b.h + 400 }
  const count = st => shown.filter(x => cards[x.cardId].status === st).length
  return (
    <div className="minimap" onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
      <svg viewBox={`${all.x} ${all.y} ${all.w} ${all.h}`} preserveAspectRatio="xMidYMid meet">
        {shown.map(x => {
          const c = cards[x.cardId]
          return <rect key={x.id} className={`mm st-${c.status} ${c.id === focus ? 'here' : ''}`} x={x.x} y={x.y} width={x.w} height={x.h} rx={40} onClick={() => fly(x.id)}><title>{c.title}</title></rect>
        })}
      </svg>
      <div className="mm-sum"><b>{count('needs-you')}</b> of {shown.length} for you</div>
      <div className="mm-legend">
        {KINDS.filter(([st]) => count(st)).map(([st, label]) => <span key={st}><i className={`mm-dot st-${st}`} />{label}<b>{count(st)}</b></span>)}
      </div>
    </div>
  )
}
