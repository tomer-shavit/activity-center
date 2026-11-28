import { useState } from 'react'
import { BeforeAfter, Compare, ChangeNote, isLive, strip } from '../../src/kit.js'

const panes = (card, view) => [{ key: view.flip, ...strip }]

function View({ card, view, live, hot }) {
  const [box] = panes(card, view)
  const [d, setD] = useState(null)
  const [again, setAgain] = useState(0)
  const side = view.flip
  return (
    <>
      <BeforeAfter card={card} side={side}>{isLive(card.before) && isLive(card.after) && <ChangeNote d={d} onAgain={() => setAgain(a => a + 1)} />}</BeforeAfter>
      <Compare box={box} base={{ key: `${card.id}:before`, pane: card.before }} cur={{ key: `${card.id}:after`, pane: card.after }}
        showing={side === 'after' ? 'cur' : 'base'} live={live} hot={hot} onDiff={setD} again={again}
        marks={{ base: (card.marks || []).filter(m => m.pane === 'before'), cur: (card.marks || []).filter(m => m.pane === 'after') }} />
    </>
  )
}

export default {
  kind: 'ui',
  does: 'Look at a screen',
  icon: <><rect width="20" height="14" x="2" y="3" rx="2" /><line x1="8" x2="16" y1="21" y2="21" /><line x1="12" x2="12" y1="17" y2="21" /></>,
  color: { bg: 'var(--brand-bg)', fg: 'var(--brand)' },
  View,
  panes,
  seeNote: m => (m.pane === 'before' || m.pane === 'after') && { flip: m.pane },
}
