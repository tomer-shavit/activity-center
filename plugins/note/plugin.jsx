import { Text, CARD_W, HEAD, PAD } from '../../src/kit.js'

const stop = e => e.stopPropagation()

export default {
  kind: 'note',
  does: 'Read a note',
  icon: <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M16 13H8" /><path d="M16 17H8" /></>,
  View: ({ card }) => <div className="note-body" data-scroll onPointerDown={stop} style={{ left: PAD * 2, top: HEAD + PAD * 2, width: CARD_W - PAD * 4 }}><Text text={card.body || card.title} /></div>,
}
