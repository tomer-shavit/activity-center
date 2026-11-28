import dagre from 'dagre'
import { useMemo } from 'react'
import { SidePanel } from '../../src/kit.js'

const MIN_W = 230, PAD_X = 18, PAD_Y = 17, LINE = 22, NODE_TEXT = 250, EDGE_LINE = 19, EDGE_TEXT = 200
const VIEW_W = 1060, VIEW_H = 600
const ruler = typeof document !== 'undefined' && document.createElement('canvas').getContext('2d')
const widthOf = (text, px) => {
  if (!ruler) return text.length * px * .58
  ruler.font = `600 ${px}px ${getComputedStyle(document.body).fontFamily}`
  return ruler.measureText(text).width * 1.04
}
const wrap = (text, px, max) => {
  const lines = []
  for (const word of String(text).split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && widthOf(`${last} ${word}`, px) <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}
const block = (texts, px, max, line) => {
  const all = texts.map(t => wrap(t, px, max))
  return { w: Math.max(...all.flat().map(l => widthOf(l, px))), h: Math.max(...all.map(l => l.length)) * line }
}
const pathOf = pts => `M${pts[0].x},${pts[0].y}` + (pts.length < 3
  ? ` L${pts[1].x},${pts[1].y}`
  : pts.slice(1, -1).map((p, i) => { const n = pts[i + 2], end = i === pts.length - 3 ? n : { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 }; return ` Q${p.x},${p.y} ${end.x},${end.y}` }).join(''))

export function layoutBoth(before, after) {
  const [tb, lr] = ['TB', 'LR'].map(dir => layoutIn(dir, before, after))
  const fit = l => Math.min(VIEW_W / l.width, VIEW_H / l.height)
  return fit(lr) > fit(tb) ? lr : tb
}
function layoutIn(rankdir, before, after) {
  const g = new dagre.graphlib.Graph(); g.setGraph({ rankdir, nodesep: 40, ranksep: 30, marginx: 20, marginy: 20 }); g.setDefaultEdgeLabel(() => ({}))
  const labels = new Map(); for (const n of [...before.nodes, ...after.nodes]) labels.set(n.id, [...labels.get(n.id) || [], n.label])
  for (const [id, texts] of labels) { const t = block(texts, 17, NODE_TEXT, LINE); g.setNode(id, { width: Math.max(MIN_W, t.w + PAD_X * 2), height: t.h + PAD_Y * 2 }) }
  const edges = new Map(); for (const e of [...before.edges || [], ...after.edges || []]) if (labels.has(e.from) && labels.has(e.to)) edges.set(`${e.from}>${e.to}`, [...edges.get(`${e.from}>${e.to}`) || [], e])
  for (const same of edges.values()) {
    const texts = same.map(e => e.label).filter(Boolean)
    const t = texts.length ? block(texts, 15, EDGE_TEXT, EDGE_LINE) : { w: 0, h: 0 }
    g.setEdge(same[0].from, same[0].to, texts.length ? { width: t.w + 16, height: t.h + 8, labelpos: 'c' } : {})
  }
  dagre.layout(g)
  const pos = {}; for (const id of g.nodes()) pos[id] = g.node(id)
  const route = {}; for (const e of g.edges()) route[`${e.v}>${e.w}`] = g.edge(e)
  return { pos, route, rankdir, width: g.graph().width, height: g.graph().height }
}

const nodeState = (n, other, side) => {
  const o = other.nodes.find(x => x.id === n.id)
  if (!o) return side === 'after' ? 'added' : 'removed'
  return o.label !== n.label ? 'changed' : 'same'
}
const edgeState = (e, other, side) => (other.edges || []).some(x => x.from === e.from && x.to === e.to)
  ? ((other.edges || []).find(x => x.from === e.from && x.to === e.to).label !== e.label ? 'changed' : 'same')
  : side === 'after' ? 'added' : 'removed'

export function Diagram({ graph, other, side, layout, spot, open, pins = {}, onNode, onPick }) {
  const { pos, route, width, height } = layout
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={`diagram ${spot && graph.nodes.some(x => x.id === spot) ? 'spotting' : ''}`} preserveAspectRatio="xMidYMid meet">
      <defs>{['same', 'added', 'removed', 'changed'].map(s => <marker key={s} id={`arrow-${side}-${s}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" className={`arrowhead ${s}`} /></marker>)}</defs>
      {(graph.edges || []).map(e => {
        const r = route[`${e.from}>${e.to}`]; if (!r) return null
        const s = edgeState(e, other, side)
        const lines = e.label ? wrap(e.label, 15, EDGE_TEXT) : []
        return <g key={`${e.from}>${e.to}`} className={`edge ${s}`}>
          <path d={pathOf(r.points)} markerEnd={`url(#arrow-${side}-${s})`} />
          {lines.length > 0 && <rect x={r.x - r.width / 2 + 5} y={r.y - r.height / 2 + 2} width={r.width - 10} height={r.height - 4} />}
          {lines.length > 0 && <text textAnchor="middle">{lines.map((l, i) => <tspan key={i} x={r.x} y={r.y + 5 + (i - (lines.length - 1) / 2) * EDGE_LINE}>{l}</tspan>)}</text>}
        </g>
      })}
      {graph.nodes.map(n => {
        const p = pos[n.id], s = nodeState(n, other, side)
        const lines = wrap(n.label, 17, NODE_TEXT)
        return <g key={n.id} data-point={n.id} data-text={n.label} className={`node ${s} ${spot === n.id ? 'spot' : ''} ${open === n.id ? 'open' : ''}`} transform={`translate(${p.x - p.width / 2},${p.y - p.height / 2})`}
          onPointerDown={e => e.stopPropagation()} onMouseEnter={() => onNode?.(n.id)} onClick={() => onPick?.(n.id)}>
          <rect width={p.width} height={p.height} />
          <text textAnchor="middle">{lines.map((l, i) => <tspan key={i} x={p.width / 2} y={p.height / 2 + 6 + (i - (lines.length - 1) / 2) * LINE}>{l}</tspan>)}</text>
          {s !== 'same' && <text className="node-state" x={p.width - 8} y={14} textAnchor="end">{s}</text>}
          {(pins[n.id] || []).map((k, j) => <g key={k} className={`spot-n ${spot === n.id ? 'on' : ''}`} transform={`translate(${-12 + j * 30},-12)`}><circle r="13" cx="13" cy="13" /><text x="13" y="18" textAnchor="middle">{k}</text></g>)}
        </g>
      })}
    </svg>
  )
}

const STATES = { added: ['ok', 'Added'], removed: ['bad', 'Goes away'], changed: ['warn', 'Changed'] }
const labelOf = (graph, id) => graph.nodes.find(n => n.id === id)?.label
function Links({ title, edges, end, graph, other, side, onPick }) {
  const shown = edges.filter(e => labelOf(graph, e[end]))
  if (!shown.length) return null
  return (
    <section>
      <h4>{title}</h4>
      {shown.map(e => (
        <button key={`${e.from}>${e.to}`} className={`inspect-link ${edgeState(e, other, side)}`} onClick={() => onPick(e[end])}>
          <b>{labelOf(graph, e[end])}</b>{e.label && <span>{e.label}</span>}
        </button>
      ))}
    </section>
  )
}

export function NodeDetail({ card, graph, other, side, id, steps = [], onPick }) {
  if (!graph.nodes.length) return <SidePanel><p className="inspect-was">{side === 'after' ? 'Nothing is left after.' : 'Nothing was here before.'}</p></SidePanel>
  const at = Math.max(0, graph.nodes.findIndex(n => n.id === id))
  const node = graph.nodes[at]
  const state = STATES[nodeState(node, other, side)]
  const was = state?.[1] === 'Changed' && labelOf(other, node.id)
  const edges = graph.edges || []
  return (
    <SidePanel id={`${side}:${node.id}`} card={card} label={node.label} at={at} count={graph.nodes.length} onStep={i => onPick(graph.nodes[i].id)}>
      <div className="inspect-who">{side === 'after' ? 'After' : 'Before'}{state && <span className={`inspect-tone ${state[0]}`}>{state[1]}</span>}</div>
      <h3>{node.label}</h3>
      {was && <p className="inspect-was">{side === 'after' ? 'Before' : 'After'}: {was}</p>}
      {node.detail && <p>{node.detail}</p>}
      {steps.length > 0 && (
        <section>
          <h4>In the walkthrough</h4>
          {steps.map(st => <div key={st.n} className="d-item"><span className="step-n">{st.n}</span>{st.text}</div>)}
        </section>
      )}
      <Links title="Gets from" edges={edges.filter(e => e.to === node.id)} end="from" graph={graph} other={other} side={side} onPick={onPick} />
      <Links title="Goes to" edges={edges.filter(e => e.from === node.id)} end="to" graph={graph} other={other} side={side} onPick={onPick} />
    </SidePanel>
  )
}

export function useLayout(card) { return useMemo(() => layoutBoth(card.before, card.after), [card.before, card.after]) }
