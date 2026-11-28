export const CARD_W = 1600, HEAD = 76, BODY = 760, PAD = 16
export const CARD_H = HEAD + BODY
export const INSPECT_W = 460
export const APP_W = 1440
export const LANE_LABEL_W = 520, LANE_PAD = 48, LANE_GAP = 120, CARD_GAP = 64, MEGA_GAP = 280, MEGA_HEAD = 180

function shelves(items, gap, target) {
  let x = 0, y = 0, row = 0, w = 0
  const placed = items.map(i => {
    if (x > 0 && x + i.w > target) { x = 0; y += row + gap; row = 0 }
    const at = { ...i, x, y }
    x += i.w + gap; row = Math.max(row, i.h); w = Math.max(w, at.x + i.w)
    return at
  })
  return { placed, w, h: y + row }
}

const reach = b => Math.max(b.w, b.h * 1.6)

function pack(items, gap) {
  let best = shelves(items, gap, Infinity)
  items.forEach((_, from) => {
    let sum = -gap
    for (const i of items.slice(from)) {
      sum += i.w + gap
      const next = shelves(items, gap, sum)
      if (reach(next) < reach(best)) best = next
    }
  })
  return best
}

export function arrange(megas) {
  const blocks = megas.map(({ mega, lanes }) => {
    const tiles = lanes.map(({ agent, cards }) => {
      const cols = Math.ceil(Math.sqrt(cards.length)), rows = cols && Math.ceil(cards.length / cols)
      return { agent, cards, cols, w: cols ? LANE_LABEL_W + cols * CARD_W + (cols - 1) * CARD_GAP + LANE_PAD : LANE_LABEL_W + LANE_PAD, h: rows ? rows * CARD_H + (rows - 1) * CARD_GAP + LANE_PAD * 2 : 360 }
    })
    const inside = pack(tiles, LANE_GAP)
    return { mega, tiles: inside.placed, w: Math.max(inside.w, LANE_LABEL_W + CARD_W + LANE_PAD), h: MEGA_HEAD + inside.h }
  })
  return pack(blocks, MEGA_GAP).placed.flatMap(b => [
    { type: 'mega', mega: b.mega, x: b.x, y: b.y, w: b.w, h: MEGA_HEAD - 20 },
    ...b.tiles.flatMap(t => {
      const x = b.x + t.x, y = b.y + MEGA_HEAD + t.y
      return [{ type: 'lane', agent: t.agent, x, y, w: t.w, h: t.h },
        ...t.cards.map((cardId, i) => ({ type: 'card', cardId, x: x + LANE_LABEL_W + (i % t.cols) * (CARD_W + CARD_GAP), y: y + LANE_PAD + Math.floor(i / t.cols) * (CARD_H + CARD_GAP), w: CARD_W, h: CARD_H }))]
    }),
  ])
}

export const inner = { x: PAD, y: HEAD + PAD, w: CARD_W - PAD * 2, h: BODY - PAD * 2 }
export const strip = { x: inner.x, y: inner.y + 64, w: inner.w, h: inner.h - 64 }
export const toMain = (card, m) => !!(m.by || (m.from === 'person' && m.to && m.to !== card.agent))
export const unseenElsewhere = (card, messages, main, seenAt = 0) => messages.some(m => toMain(card, m) !== main && m.from !== 'person' && m.at > seenAt)
export function newTasks(text) {
  const t = text || '', at = t.search(/(?:^|\s)\/new(?=[\s:]|$)/i)
  if (at < 0) return null
  const tasks = t.slice(at).split(/(?:^|\s)\/new(?=[\s:]|$):?/i).slice(1).map(p => p.trim().replace(/[\s,;:]+(also|and)?$/i, '').trim()).filter(Boolean)
  return tasks.length ? { lead: t.slice(0, at).trim(), rest: t.slice(at).trim(), tasks } : null
}
export const localPort = url => Number(/^http:\/\/(?:localhost|127\.0\.0\.1):(\d+)(?:[/?#]|$)/.exec(typeof url === 'string' ? url : '')?.[1]) || 0
