import fs from 'node:fs'

export const help = '"file": "/absolute/path/data.csv"   the person browses, searches and sorts every row on the card, and talks about the row they pick.'
export const shown = ['file']
export const files = c => typeof c.file === 'string' ? [{ of: c, key: 'file' }] : []
const isFile = f => fs.lstatSync(f, { throwIfNoEntry: false })?.isFile()
export function check(b) {
  if (typeof b.file === 'string' && fs.lstatSync(b.file, { throwIfNoEntry: false })?.isSymbolicLink()) return `${b.file} is a symbolic link. Give the path of the file itself`
  if (!(typeof b.file === 'string' && b.file.startsWith('/') && b.file.endsWith('.csv') && isFile(b.file))) return 'a sheet card needs file: an absolute path to a .csv file'
}

function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
    else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return { columns: rows[0] || [], rows: rows.slice(1) }
}
const isNumber = v => v.trim() !== '' && Number.isFinite(Number(v))
const compareCells = (a, b) => isNumber(a) && isNumber(b) ? Number(a) - Number(b) : a.localeCompare(b, undefined, { numeric: true })
const sheets = new Map()
function sheetOf(file) {
  const at = fs.statSync(file).mtimeMs, hit = sheets.get(file)
  if (hit?.at === at) return hit
  const parsed = parseCsv(fs.readFileSync(file, 'utf8')), sheet = { at, ...parsed, rows: parsed.rows.map((cells, i) => ({ n: i + 1, cells, hay: cells.join(' ').toLowerCase() })) }
  sheets.set(file, sheet); return sheet
}

export const routes = {
  GET(card, { q, send }) {
    if (!card || !isFile(card.file)) return send(404, { error: 'no sheet on that card' })
    const sheet = sheetOf(card.file), words = (q.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean)
    let rows = words.length ? sheet.rows.filter(r => words.every(w => r.hay.includes(w))) : sheet.rows
    const by = sheet.columns.indexOf(q.get('sort') || '')
    if (by >= 0) { const dir = q.get('dir') === 'desc' ? -1 : 1; rows = [...rows].sort((a, b) => dir * compareCells(a.cells[by] ?? '', b.cells[by] ?? '')) }
    const offset = Math.max(0, Number(q.get('offset')) || 0), limit = Math.min(200, Number(q.get('limit')) || 100)
    return send(200, { columns: sheet.columns, total: rows.length, all: sheet.rows.length, offset, rows: rows.slice(offset, offset + limit).map(({ n, cells }) => ({ n, cells })) })
  },
}
