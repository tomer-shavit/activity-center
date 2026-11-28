import { useEffect, useLayoutEffect, useRef } from 'react'
import { canvas, onCanvas, useCanvas, mount, viewport, toPage, pan, startStroke, growStroke, endStroke, eraseAt, mark, hits, homeOf, PEN } from './canvas.js'

const ORDER = { mega: 0, lane: 1, card: 2 }
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function path(pts) {
  if (pts.length === 1) return `M${pts[0][0]} ${pts[0][1]}l0 .01`
  let d = `M${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) d += `Q${pts[i][0]} ${pts[i][1]} ${(pts[i][0] + pts[i + 1][0]) / 2} ${(pts[i][1] + pts[i + 1][1]) / 2}`
  const last = pts[pts.length - 1]
  return `${d}L${last[0]} ${last[1]}`
}

function Strokes() {
  const strokes = useCanvas(s => s.strokes)
  useCanvas(s => s.boxes)
  return <svg className="strokes" strokeWidth={PEN}>{strokes.map(k => { const h = homeOf(k); return h && <path key={k.id} d={path(k.pts)} transform={`translate(${h.x} ${h.y})`} /> })}</svg>
}

export function Center({ render }) {
  const host = useRef(null), layer = useRef(null), drag = useRef(null), repaint = useRef(null)
  const boxes = useCanvas(s => s.boxes)

  useLayoutEffect(() => {
    mount(host.current)
    const paint = () => {
      const { cam, boxes } = canvas(), v = viewport()
      layer.current.style.transform = `scale(${cam.z}) translate(${cam.x}px,${cam.y}px)`
      const seen = { x: -cam.x, y: -cam.y, w: v.w / cam.z, h: v.h / cam.z }, by = new Map(boxes.map(b => [b.id, b]))
      for (const el of layer.current.children) { const b = by.get(el.dataset.id); if (b) el.style.display = hits(b, seen) ? '' : 'none' }
    }
    repaint.current = paint
    paint()
    const off = onCanvas(paint)
    addEventListener('resize', paint)
    return () => { off(); removeEventListener('resize', paint) }
  }, [])
  useLayoutEffect(() => { repaint.current() }, [boxes])

  useEffect(() => {
    const el = host.current
    const wheel = e => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) return
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport().h : 1
      const sideways = e.shiftKey && !MAC && !e.deltaX
      pan(-(sideways ? e.deltaY : e.deltaX) * k, sideways ? 0 : -e.deltaY * k)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const at = e => toPage(e.clientX, e.clientY)
  const down = e => {
    if (drag.current || (e.button !== 0 && e.button !== 1)) return
    const tool = canvas().tool
    if (e.button === 1 || ((tool === 'select' || tool === 'note') && !e.target.closest('.shape[data-type="card"]'))) drag.current = { kind: 'pan', x: e.clientX, y: e.clientY }
    else if (tool === 'draw') drag.current = { kind: 'draw', id: startStroke(at(e)) }
    else if (tool === 'eraser') { drag.current = { kind: 'erase' }; mark(); eraseAt(at(e)) }
    else return
    drag.current.pointer = e.pointerId
    host.current.setPointerCapture(e.pointerId)
  }
  const move = e => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    if (d.kind === 'pan') {
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return
      if (d.moved) pan(e.clientX - d.x, e.clientY - d.y)
      d.moved = true; d.x = e.clientX; d.y = e.clientY
      host.current.dataset.panning = '1'
    }
    else if (d.kind === 'draw') growStroke(d.id, (e.nativeEvent.getCoalescedEvents?.() || [e]).map(at))
    else eraseAt(at(e))
  }
  const up = e => {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    delete host.current.dataset.panning
    if (d.kind === 'draw') endStroke(d.id)
  }

  return (
    <div className="center" ref={host} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div className="center-layer" ref={layer}>
        {[...boxes].sort((a, b) => ORDER[a.type] - ORDER[b.type]).map(b => (
          <div key={b.id} className="shape" data-type={b.type} data-id={b.id} style={{ left: b.x, top: b.y, width: b.w, height: b.h }}>{render(b)}</div>
        ))}
        <Strokes />
      </div>
    </div>
  )
}
