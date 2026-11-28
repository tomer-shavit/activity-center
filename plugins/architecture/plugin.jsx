import { useEffect } from 'react'
import { Pane, BeforeAfter, PAD, INSPECT_W, strip, setView, useCenter, pinsOf, stepAt } from '../../src/kit.js'
import { Diagram, NodeDetail, useLayout } from './Diagram.jsx'

const panes = (card, view) => [{ key: view.flip, ...strip, w: strip.w - INSPECT_W - PAD }]

function View({ card, view }) {
  const [box] = panes(card, view)
  const layout = useLayout(card)
  const side = view.flip
  const other = side === 'after' ? card.before : card.after
  const showNode = id => {
    const spot = view.spot?.point !== id && stepAt(card, view, id)
    if (spot) setView(card.id, { spot })
  }
  const stepped = view.spot && !view.spot.fromNode && !view.spot.hover && view.spot.point
  useEffect(() => { if (card[side].nodes.some(n => n.id === stepped)) setView(card.id, { node: stepped }) }, [view.spot])
  const open = (card[side].nodes.find(n => n.id === view.node) || card[side].nodes[0])?.id
  const pickNode = id => { const spot = stepAt(card, view, id); setView(card.id, spot ? { node: id, spot } : { node: id }) }
  const said = view.spot && useCenter.peek().messages.find(m => m.id === view.spot.msg)
  const steps = said?.steps ? said.steps.map((st, i) => ({ n: i + 1, text: st.text, point: st.point })).filter(st => st.point === open) : []
  return (
    <>
      <BeforeAfter card={card} side={side} />
      <div className="arch" data-full><Pane key="diagram" frameKey={`${card.id}:${side}`} box={box}><Diagram graph={card[side]} other={other} side={side} layout={layout} spot={typeof view.spot?.point === 'string' ? view.spot.point : null} open={open} pins={pinsOf(view)} onNode={showNode} onPick={pickNode} /></Pane>
        <div className="inspect-slot" style={{ left: box.x + box.w + PAD, top: box.y, width: INSPECT_W, height: box.h }}><NodeDetail card={card} graph={card[side]} other={other} side={side} id={open} steps={steps} onPick={pickNode} /></div></div>
    </>
  )
}

export default {
  kind: 'architecture',
  does: 'See how it works',
  icon: <><rect width="8" height="8" x="3" y="3" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect width="8" height="8" x="13" y="13" rx="2" /></>,
  color: { bg: 'var(--teal-bg)', fg: 'var(--teal)' },
  View,
  panes,
  seeNote: m => (m.pane === 'before' || m.pane === 'after') && { flip: m.pane },
  seeStep: (card, view, spot, stay) => !stay && typeof spot.point === 'string' && !card[view.flip]?.nodes?.some(n => n.id === spot.point) ? { flip: view.flip === 'after' ? 'before' : 'after' } : {},
}
