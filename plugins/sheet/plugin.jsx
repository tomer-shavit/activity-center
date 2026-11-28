import { useEffect, useMemo, useRef, useState } from 'react'
import { HEAD, BODY, PAD, setView } from '../../src/kit.js'

const ROW_H = 36, PAGE = 100
const stop = e => e.stopPropagation()
const widthOf = name => /part|title/i.test(name) ? 340 : /office|agency|type|set-aside/i.test(name) ? 220 : /link/i.test(name) ? 90 : 130

function View({ card, view }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(null)
  const [data, setData] = useState({ columns: [], total: 0, all: 0, pages: {} })
  const [top, setTop] = useState(0)
  const [err, setErr] = useState(null)
  const box = useRef(null)
  const key = `${card.id}|${card.updatedAt}|${q}|${sort?.name || ''}|${sort?.dir || ''}`
  const load = page => {
    const p = new URLSearchParams({ offset: page * PAGE, limit: PAGE, q, ...(sort ? { sort: sort.name, dir: sort.dir } : {}) })
    return fetch(`/api/sheet/${encodeURIComponent(card.id)}?${p}`).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j })
  }
  useEffect(() => {
    let gone = false
    load(0).then(j => { if (gone) return; setErr(null); setData({ ...j, pages: { 0: j.rows } }); setTop(0); if (box.current) box.current.scrollTop = 0 }).catch(e => !gone && setErr(e.message))
    return () => { gone = true }
  }, [key])
  const first = Math.floor(top / ROW_H), last = first + 28
  useEffect(() => {
    let gone = false
    for (const page of new Set([Math.floor(first / PAGE), Math.floor(last / PAGE)])) {
      if (data.pages[page] || page * PAGE >= data.total) continue
      load(page).then(j => !gone && setData(d => ({ ...d, pages: { ...d.pages, [page]: j.rows } }))).catch(e => !gone && setErr(e.message))
    }
    return () => { gone = true }
  }, [first, last, data.total, key, Object.keys(data.pages).length])
  const widths = useMemo(() => data.columns.map(widthOf), [data.columns])
  const width = widths.reduce((a, b) => a + b, 64)
  const shown = []
  for (let i = first; i <= Math.min(last, data.total - 1); i++) shown.push({ i, row: data.pages[Math.floor(i / PAGE)]?.[i % PAGE] })
  const flip = name => setSort(s => s?.name !== name ? { name, dir: 'asc' } : s.dir === 'asc' ? { name, dir: 'desc' } : null)
  const pick = row => setView(card.id, { row: view.row?.row === row.n ? null : { row: row.n, text: Object.fromEntries(data.columns.map((c, i) => [c, row.cells[i]])) } })
  return (
    <div className="sheet" data-scroll style={{ left: PAD, top: HEAD + PAD, width: `calc(100% - ${PAD * 2}px)`, height: BODY - PAD * 2 }} onPointerDown={stop} onWheel={stop}>
      <div className="sheet-top">
        <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={stop} placeholder="Search every column" aria-label="Search every column" />
        <span>{data.total === data.all ? `${data.all.toLocaleString()} rows` : `${data.total.toLocaleString()} of ${data.all.toLocaleString()} rows`}</span>
        {err && <span className="sheet-pick">{err}</span>}
      </div>
      <div className="sheet-scroll" ref={box} onScroll={e => setTop(e.currentTarget.scrollTop)}>
        <div style={{ width, height: ROW_H * (data.total + 1), position: 'relative' }}>
          <div className="sheet-row sheet-head" style={{ width }}>
            <span style={{ width: 64 }}>#</span>
            {data.columns.map((c, i) => <button key={c} style={{ width: widths[i] }} onClick={() => flip(c)}>{c}{sort?.name === c ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}</button>)}
          </div>
          {shown.map(({ i, row }) => (
            <div key={i} className={`sheet-row ${row && view.row?.row === row.n ? 'on' : ''}`} style={{ width, position: 'absolute', top: ROW_H * (i + 1) }} onClick={() => row && pick(row)}>
              <span style={{ width: 64 }}>{row?.n ?? ''}</span>
              {data.columns.map((c, j) => {
                const v = row?.cells[j] ?? ''
                return <span key={c} style={{ width: widths[j] }} title={v}>{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer" onClick={stop}>Open</a> : v}</span>
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default {
  kind: 'sheet',
  does: 'Read a table',
  icon: <><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></>,
  color: { bg: 'var(--green-bg)', fg: 'var(--green)' },
  View,
  about: (card, view) => view.row ? { label: `Row ${view.row.row}`, elements: [view.row], clear: () => setView(card.id, { row: null }) } : { hint: 'Reply. Click a row to talk about it.' },
}
