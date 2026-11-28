import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { partsOf } from './follow.js'

export const help = `"file": "/absolute/path/document.md"   a Markdown document the person and the agent write together. The person reads it all, clicks a part to edit it or to leave a note on it.
                Edit the file itself: the card shows the new text within seconds and marks the parts you changed. Read the file again before each edit, the person may have changed it.`
export const shown = ['file']
const isDoc = f => typeof f === 'string' && f.startsWith('/') && f.endsWith('.md') && fs.lstatSync(f, { throwIfNoEntry: false })?.isFile()
export function check(b) {
  if (typeof b.file === 'string' && fs.lstatSync(b.file, { throwIfNoEntry: false })?.isSymbolicLink()) return `${b.file} is a symbolic link. Give the path of the file itself`
  if (!isDoc(b.file)) return 'a doc card needs file: an absolute path to a .md file'
}

const read = file => ({ text: fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'), at: fs.statSync(file).mtimeMs })
const bodyOf = req => new Promise((done, fail) => {
  const chunks = []
  req.on('data', c => chunks.push(c)).on('error', fail).on('end', () => { try { done(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { done(null) } })
})

export const routes = {
  GET(card, { q, send }) {
    if (!card || !isDoc(card.file)) return send(404, { error: 'This document is gone.' })
    return send(200, Number(q.get('at')) === fs.statSync(card.file).mtimeMs ? { same: true } : read(card.file))
  },
  async POST(card, { req, send }) {
    if (!card || !isDoc(card.file)) return send(404, { error: 'This document is gone.' })
    const edit = await bodyOf(req)
    if (!(edit && Number.isInteger(edit.start) && edit.start >= 0 && typeof edit.was === 'string' && typeof edit.now === 'string')) return send(400, { error: 'send {start, was, now}' })
    const { text } = read(card.file)
    const spots = text.startsWith(edit.was, edit.start) ? [edit.start] : partsOf(text).filter(p => p.text === edit.was.trimEnd() && text.startsWith(edit.was, p.start)).map(p => p.start)
    if (!edit.was || spots.length !== 1) return send(409, { error: 'This part changed while you typed.' })
    const [start] = spots
    const next = `${card.file}.${randomUUID()}.tmp`
    fs.writeFileSync(next, text.slice(0, start) + edit.now + text.slice(start + edit.was.length), { flag: 'wx' })
    fs.renameSync(next, card.file)
    return send(200, read(card.file))
  },
}
