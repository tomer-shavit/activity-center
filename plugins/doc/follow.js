import { marked } from 'marked'

const plain = s => s.replace(/[#*_`>|\[\]]/g, ' ').replace(/\s+/g, ' ').trim()

export function partsOf(text) {
  const tokens = marked.lexer(text)
  let start = 0, section = ''
  return tokens.flatMap(t => {
    const at = start
    start += t.raw.length
    if (t.type === 'space') return []
    if (t.type === 'heading') section = t.text
    const words = plain(t.text || t.raw)
    return [{ start: at, raw: t.raw, text: t.raw.trimEnd(), section, label: words.length > 60 ? `${words.slice(0, 59)}…` : words || 'This part', tokens: Object.assign([t], { links: tokens.links }) }]
  })
}

function near(a, b) {
  const least = Math.min(a.length, b.length)
  let head = 0, tail = 0
  while (head < least && a[head] === b[head]) head++
  while (tail < least - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  return least > 0 && (head + tail) * 2 >= least
}

export function follow(before, ids, after, fresh) {
  const n = before.length, m = after.length
  const run = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) run[i][j] = before[i] === after[j] ? run[i + 1][j + 1] + 1 : Math.max(run[i + 1][j], run[i][j + 1])
  const out = new Array(m)
  const gap = (i0, i1, j0, j1) => {
    const even = i1 - i0 === j1 - j0
    for (let i = i0, j = j0; i < i1 && !even; i++) {
      let k = j
      while (k < j1 && !near(before[i], after[k])) k++
      if (k < j1) { out[k] = ids[i]; j = k + 1 }
    }
    for (let j = j0; j < j1; j++) out[j] ??= even ? ids[i0 + j - j0] : fresh()
  }
  let i = 0, j = 0, i0 = 0, j0 = 0
  while (i < n && j < m) {
    if (before[i] === after[j]) { gap(i0, i, j0, j); out[j] = ids[i]; i++; j++; i0 = i; j0 = j }
    else if (run[i + 1][j] >= run[i][j + 1]) i++
    else j++
  }
  gap(i0, n, j0, m)
  return out
}
