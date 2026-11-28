import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { pipeline } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { newTasks, localPort } from './src/geometry.js'
import { CARD_STATES, LANE_STATES, cardMove, laneMove, messageCan, wakeOf } from './src/states.js'
import { PLUGINS, LISTED, reelsOf, filesOf } from './src/server-plugins.mjs'
import { loadModules } from './src/modules.mjs'

const { tasks, sandbox, wake: waker } = await loadModules().catch(e => { console.error(e.message); process.exit(1) })
const HOME_DIR = `${process.env.HOME}/.activity-center`
const FILE = path.resolve(process.env.CENTER_FILE || `${HOME_DIR}/center.json`)
fs.mkdirSync(path.dirname(FILE), { recursive: true })
const API_PORT = Number(process.env.CENTER_PORT || 4748)
const FRAME_PORT = Number(process.env.CENTER_FRAME_PORT || 4749)
const CENTER = `http://ac.localhost:${process.env.CENTER_UI_PORT || 4747}`
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' }
const videoType = f => VIDEO_TYPES[(f.match(/\.[^./]+$/)?.[0] || '').toLowerCase()]
const MAX_BODY = 60e6
const MAX_CARD = 1e6
const KEEP_MS = 30 * 86400e3
const shownOf = c => JSON.stringify(['kind', 'question', ...PLUGINS[c.kind]?.shown || []].map(k => c[k]))
const IMAGES = path.join(path.dirname(FILE), 'images')
const THEME = `${HOME_DIR}/theme.css`
const VIDEOS = path.join(path.dirname(FILE), 'videos')
const keepFile = given => {
  const file = path.resolve(given)
  if (file.startsWith(VIDEOS + path.sep)) return file
  const st = fs.statSync(file), at = path.join(VIDEOS, createHash('sha256').update(`${file}:${st.size}:${st.mtimeMs}`).digest('hex').slice(0, 16)), kept = path.join(at, path.basename(file))
  if (!fs.existsSync(kept)) { fs.mkdirSync(at, { recursive: true }); fs.copyFileSync(file, `${kept}.part`); fs.renameSync(`${kept}.part`, kept) }
  return kept
}
const pruneFiles = () => {
  const used = new Set(db.cards.flatMap(c => [...reelsOf(c).filter(Boolean).map(r => r.file), ...filesOf(c).map(f => f.of[f.key])].map(f => path.dirname(f))))
  for (const d of fs.readdirSync(VIDEOS, { withFileTypes: true })) if (d.isDirectory() && !used.has(path.join(VIDEOS, d.name))) fs.rmSync(path.join(VIDEOS, d.name), { recursive: true, force: true })
}
const IMAGE_TYPES = { png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8, 0xff], gif: [0x47, 0x49, 0x46, 0x38], webp: [0x52, 0x49, 0x46, 0x46] }
const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const MAX_IMAGE = 10e6
function readImages(list) {
  if (list === undefined) return []
  if (!Array.isArray(list) || list.length > 4) throw fail(400, 'images is a list of at most 4 data URLs')
  return list.map((u, i) => {
    const data = typeof u === 'string' && u.match(/^data:[^;,]*;base64,(.*)$/s)?.[1]
    if (!data) throw fail(400, `image ${i + 1} is not a base64 data URL`)
    const bytes = Buffer.from(data, 'base64')
    if (bytes.length > MAX_IMAGE) throw fail(413, `image ${i + 1} is ${(bytes.length / 1e6).toFixed(1)} MB. The limit is ${MAX_IMAGE / 1e6} MB.`)
    const ext = Object.keys(IMAGE_TYPES).find(k => IMAGE_TYPES[k].every((b, j) => bytes[j] === b) && (k !== 'webp' || bytes.toString('latin1', 8, 12) === 'WEBP'))
    if (!ext) throw fail(415, `image ${i + 1} is not a PNG, JPEG, GIF or WebP picture`)
    return { bytes, ext }
  })
}

const empty = { lanes: {}, cards: [], messages: [], threads: {} }
const isRow = v => !!v && typeof v === 'object' && !Array.isArray(v)
const isRows = v => isRow(v) && Object.values(v).every(isRow)
const own = (rows, name) => Object.hasOwn(rows, name) ? rows[name] : undefined
function load() {
  if (!fs.existsSync(FILE)) return structuredClone(empty)
  try {
    const o = { ...empty, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }
    if (!(isRows(o.lanes) && Array.isArray(o.cards) && o.cards.every(isRow) && Array.isArray(o.messages) && o.messages.every(isRow) && isRow(o.threads))) throw new Error('it is JSON, but not the shape of an Activity Center file')
    return o
  } catch (e) {
    const aside = `${FILE}.broken-${Date.now()}`
    fs.renameSync(FILE, aside)
    console.error(`Activity Center file ${FILE} is not a valid Activity Center file (${e.message}). Kept it at ${aside} and started empty.`)
    return structuredClone(empty)
  }
}
const db = load()
for (const m of db.messages) if (m.readAt) { m.agentReadAt ??= m.readAt; m.megaReadAt ??= m.readAt }
function taskOf(agent) { return String(own(db.lanes, agent)?.task || agent).match(/#(\d+)/)?.[1] }
function sameTask(a, b) { return a === b || (!!taskOf(a) && taskOf(a) === taskOf(b)) }
const closedAt = c => c.archivedAt ?? c.createdAt
const claimed = () => new Set(db.cards.map(c => c.replaces))
function takeOver(card) {
  if (card.replaces !== undefined) return
  const taken = claimed()
  const prev = db.cards.filter(c => c.archived && c.id !== card.id && !taken.has(c.id) && sameTask(c.agent, card.agent) && closedAt(c) <= card.createdAt).sort((x, y) => closedAt(y) - closedAt(x))[0]
  if (prev) card.replaces = prev.id
}
function handOn(old) {
  if (claimed().has(old.id)) return
  const next = db.cards.filter(c => c.replaces === undefined && c.id !== old.id && sameTask(c.agent, old.agent) && c.createdAt > old.createdAt && c.createdAt <= closedAt(old)).sort((x, y) => y.createdAt - x.createdAt)[0]
  if (next) next.replaces = old.id
}
function forget() {
  const old = new Set(db.cards.filter(c => c.archived && Date.now() - closedAt(c) > KEEP_MS).map(c => c.id))
  if (!old.size) return false
  db.cards = db.cards.filter(c => !old.has(c.id))
  for (const m of db.messages.filter(m => old.has(m.cardId))) for (const f of m.images || []) fs.rmSync(f, { force: true })
  db.messages = db.messages.filter(m => !old.has(m.cardId))
  if (fs.existsSync(VIDEOS)) pruneFiles()
  return true
}
const forgot = forget()
for (const [, closes, c] of db.cards.flatMap(c => [[c.createdAt, 0, c], ...(c.archived ? [[closedAt(c), 1, c]] : [])]).sort((x, y) => x[0] - y[0] || x[1] - y[1])) closes ? handOn(c) : takeOver(c)
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 2)); fs.renameSync(FILE + '.tmp', FILE) }
if (forgot) save()
const streams = new Set(), waiters = new Set()
setInterval(() => { for (const r of streams) r.write('event: ping\ndata: 1\n\n') }, 10e3)
const id = () => randomUUID().slice(0, 8)
const seen = {}, listening = {}
const view = () => { const cards = db.cards.filter(c => !c.archived), byId = new Map(db.cards.map(c => [c.id, c]))
  const chain = c => { const out = []; for (let o = byId.get(c.replaces); o?.archived && !out.includes(o); o = byId.get(o.replaces)) out.unshift(o); return out }
  const earlier = new Map(cards.map(c => [c.id, chain(c)])), home = new Set([...cards, ...[...earlier.values()].flat()].map(c => c.id))
  return { ...db, cards: cards.map(c => ({ ...c, earlier: earlier.get(c.id).map(o => ({ id: o.id, title: o.title, labels: o.options?.map(p => p.label) })) })), messages: db.messages.filter(m => !m.cardId || home.has(m.cardId)), presence: Object.fromEntries(Object.keys(seen).map(n => [n, { seen: seen[n], listening: (listening[n] || 0) > 0 }])) } }
function touch(...names) { let fresh = false; for (const n of names) if (n) { if (Date.now() - (seen[n] || 0) > 30e3) fresh = true; seen[n] = Date.now() } return fresh }
function changed() {
  save()
  broadcast()
}
function broadcast() {
  const data = `data: ${JSON.stringify(view())}\n\n`
  for (const res of streams) res.write(data)
  for (const w of [...waiters]) w()
}

function touchLane(agent, mega, patch = {}, event, to) {
  const old = own(db.lanes, agent) || { agent, mega, task: '', status: 'working', createdAt: Date.now() }
  const open = laneMove(old.status, 'touch')
  db.lanes[agent] = { ...old, ...(mega && { mega }), ...patch, status: event ? laneMove(open, event, asksPerson(agent), to) : open, updatedAt: Date.now() }
}

function heardFrom(agent, mega, thread) {
  if (thread && typeof thread === 'string' && agent && own(db.threads, mega) !== thread) db.threads[agent] = thread
}

function recipientOf(m) {
  if (m.to) return m.to
  return db.cards.find(c => c.id === m.cardId)?.agent
}
function forAgent(agent) {
  return db.messages.filter(m => m.from === 'person' && messageCan(m, 'workerReads') && recipientOf(m) === agent)
}
function forMega(mega) {
  const agents = new Set(Object.values(db.lanes).filter(l => l.mega === mega).map(l => l.agent))
  return db.messages.filter(m => m.from === 'person' && messageCan(m, 'managerReads', isSolo(recipientOf(m))) && (agents.has(recipientOf(m)) || recipientOf(m) === mega))
}

function splitNew(m, card) {
  const n = m.from === 'person' && newTasks(m.text), boss = card && (own(db.lanes, card.agent)?.mega ?? card.mega)
  if (!n) return [m]
  if (!card || m.to || !boss || boss === card.agent || isSolo(boss)) return [{ ...m, newTasks: n.tasks }]
  const ask = { ...m, to: boss, text: n.rest, newTasks: n.tasks }
  if (!n.lead) return [ask]
  return [{ ...m, text: n.lead }, { ...ask, id: id(), part: m.id, at: m.at + 1, pane: null, region: null, page: null, elements: null, time: null, images: undefined }]
}
const asksPerson = agent => db.cards.some(c => !c.archived && c.agent === agent && c.status === 'needs-you')
function archive(card, why) {
  card.archived = why; card.archivedAt = Date.now()
  handOn(card)
  const lane = own(db.lanes, card.agent)
  if (lane) lane.status = laneMove(lane.status, db.cards.filter(c => c.agent === card.agent).every(c => c.archived) ? 'close' : 'release', asksPerson(card.agent))
}
const GONE_MS = Number(process.env.CENTER_GONE_MINUTES || 30) * 60e3, startedAt = Date.now()
const gone = n => !(listening[n] > 0) && Date.now() - Math.max(seen[n] || 0, startedAt) > GONE_MS
const wroteLately = card => db.messages.some(m => m.cardId === card.id && m.from === 'person' && m.at > Date.now() - 2 * 3600e3)
const withPerson = card => card.status === 'needs-you' || wroteLately(card)
const isSolo = n => n?.startsWith('solo-') && own(db.lanes, n)?.mega === n
const waitsOnPerson = agent => db.cards.some(c => !c.archived && c.agent === agent && withPerson(c))
function dropGone() {
  let any = false
  for (const card of db.cards.filter(c => !c.archived && !withPerson(c) && gone(c.agent) && gone(own(db.lanes, c.agent)?.mega ?? c.mega))) { archive(card, 'gone'); any = true }
  for (const lane of Object.values(db.lanes).filter(l => l.status !== 'closed' && !waitsOnPerson(l.agent) && gone(l.agent) && gone(l.mega))) { lane.status = laneMove(lane.status, 'close'); any = true }
  return any
}
let sweeping = false
async function sweep() {
  if (sweeping) return
  sweeping = true
  let any = forget() || dropGone()
  for (const card of db.cards.filter(c => c.pr && !c.archived)) {
    const st = await tasks.state(card.pr)
    if (st && st !== card.prState) { card.prState = st; any = true }
    if ((st === 'MERGED' || st === 'CLOSED') && !(card.endsOnMerge ? wroteLately(card) : withPerson(card))) { archive(card, st.toLowerCase()); any = true }
  }
  sweeping = false
  if (any) changed()
}
const sweepSafe = () => sweep().catch(e => { sweeping = false; console.error('sweep failed', e) })
setInterval(sweepSafe, Number(process.env.CENTER_SWEEP_SECONDS || 90) * 1000); setTimeout(sweepSafe, 3000)
function explain(m) {
  const card = db.cards.find(c => c.id === m.cardId)
  const { sendId, ...said } = m
  return { ...said, to: recipientOf(m), card: card && { id: card.id, kind: card.kind, title: card.title, pr: card.pr } }
}

const WAKE_MS = Number(process.env.CENTER_WAKE_SECONDS ?? 20) * 1000
const AB = fileURLToPath(new URL('./bin/activity-center', import.meta.url))
const wakeTimers = {}
function megaOf(m) {
  const card = db.cards.find(c => c.id === m.cardId)
  return card ? own(db.lanes, card.agent)?.mega ?? card.mega : own(db.lanes, m.to)?.mega ?? m.to
}
function laterWake(mega, delay = WAKE_MS) {
  if (!waker) return
  const at = Date.now() + delay
  if (wakeTimers[mega]?.at <= at) return
  clearTimeout(wakeTimers[mega]?.t)
  wakeTimers[mega] = { at, t: setTimeout(() => { delete wakeTimers[mega]; wake(mega) }, delay) }
}
const recent = t => t > Date.now() - 15 * 60e3
const onCenter = m => m.from === 'person' && !db.cards.find(c => c.id === m.cardId)?.archived
const wakeable = m => onCenter(m) && recent(m.at) && messageCan(m, 'wake')
const workerDueAt = m => onCenter(m) && messageCan(m, 'wakeWorker') && recent(m.megaReadAt) ? m.megaReadAt + WAKE_MS : null
function wakeText(ms, read, intro, head = `The person wrote on the Activity Center and no agent read it within ${WAKE_MS / 1000} seconds.`) {
  const lines = [`${head} ${intro}`, '']
  for (const cardId of new Set(ms.map(m => m.cardId))) {
    const card = db.cards.find(c => c.id === cardId)
    lines.push(card ? `Card ${card.id}: ${card.title}\nKind: ${card.kind}. Agent: ${card.agent}. PR: ${card.pr || 'none'}` : 'Messages on no card')
    lines.push('The person wrote:')
    for (const m of ms.filter(m => m.cardId === cardId)) {
      if (m.newTasks) lines.push(`[${m.newTasks.length} new ${m.newTasks.length === 1 ? 'task' : 'tasks'}: open each one as its own task and start a worker on it]`, ...m.newTasks.map((t, i) => `New task ${i + 1}: ${t}`), 'Their note:')
      lines.push([m.to && m.cardId && !m.newTasks && '[for you, the manager, not the worker: do it yourself]', m.verdict && `[${m.verdict}]`, m.confirmed && `[confirmed for ${m.confirmed.sendsTo.join(', ')}: ${JSON.stringify(m.confirmed.message)}]`, m.pane && `[on ${m.pane}]`, m.text].filter(Boolean).join(' '))
      for (const f of m.images || []) lines.push(`Image: ${f}`)
    }
    if (card) lines.push(`Answer on the card: ${AB} say --card "${card.id}" --text "..."`)
    lines.push('')
  }
  if (ms.some(m => m.images?.length)) lines.push('Open each image file and look at it before you answer.')
  lines.push(`First read their words with every detail: ${read}`, 'When it prints [], another turn already took these words. Do nothing more.')
  return lines.join('\n')
}
function sendWake(ms, to, who, thread, text) {
  const at = Date.now()
  const off = process.env.CENTER_WAKE === 'off'
  for (const m of ms) m.wake = off ? { at, to, error: 'this Activity Center wakes no agent' } : thread ? { at, to, thread } : { at, to, error: `no agent thread is known for ${who}` }
  changed()
  if (off || !thread) return console.error(`wake: ${ms[0].wake.error}`)
  let timer
  const late = new Promise((r, j) => { timer = setTimeout(() => j(new Error('the wake did not finish within 60 seconds, so it may or may not have arrived')), 60e3) })
  Promise.race([Promise.resolve().then(() => waker.send({ thread, text })), late]).then(() => null, e => String(e?.message || e || 'the wake module gave no reason')).then(why => {
    clearTimeout(timer)
    if (why) console.error(`wake to ${thread} failed: ${why}`)
    for (const m of ms) { Object.assign(m.wake, why ? { error: why } : { sentAt: Date.now() }) }
    changed()
  })
}
function wake(mega) {
  const mine = db.messages.filter(m => megaOf(m) === mega)
  const fresh = mine.filter(wakeable)
  const dueAt = [...mine.map(workerDueAt).filter(Boolean), ...(fresh.length ? [Math.max(...fresh.map(m => m.at)) + WAKE_MS] : [])]
  const isDue = t => t - Date.now() < 50
  const later = dueAt.filter(t => !isDue(t))
  if (later.length) laterWake(mega, Math.min(...later) - Date.now())
  const forWorker = mine.filter(m => workerDueAt(m) && isDue(workerDueAt(m)))
  for (const agent of new Set(forWorker.map(recipientOf))) {
    const ms = forWorker.filter(m => recipientOf(m) === agent)
    sendWake(ms, 'agent', `"${agent}"`, own(db.threads, agent), wakeText(ms, `${AB} inbox --agent "${agent}"`,
      `The Activity Center woke this thread, the worker "${agent}". Answer on the card.`,
      `The person wrote on the Activity Center. Your manager "${mega}" took it, and you did not read it within ${WAKE_MS / 1000} seconds.`))
  }
  if (!fresh.length || !isDue(Math.max(...fresh.map(m => m.at)) + WAKE_MS)) return
  const solo = isSolo(mega)
  if (own(db.threads, mega) && !solo) return sendWake(fresh, 'mega', `"${mega}"`, own(db.threads, mega), wakeText(fresh, `${AB} inbox --mega "${mega}"`,
    `The Activity Center woke this thread, the manager "${mega}". Send each message to its worker, except one marked for you: do that one yourself. When that worker's thread is gone, answer on the card yourself or start a new worker with this context.`))
  for (const agent of new Set(fresh.map(recipientOf))) {
    const ms = fresh.filter(m => recipientOf(m) === agent)
    sendWake(ms, 'agent', `"${mega}" or "${agent}"`, own(db.threads, agent), wakeText(ms, `${AB} inbox --agent "${agent}"`,
      solo ? `The Activity Center woke this thread, "${agent}". Answer on the card.` : `The Activity Center woke this thread, the worker "${agent}", because no thread is known for its manager "${mega}". Answer on the card.`))
  }
}
for (const m of db.messages) if (wakeOf(m) === 'sending') m.wake.error = 'the Activity Center restarted during the send, so it may not have arrived'
for (const mega of new Set(db.messages.filter(m => wakeable(m) || workerDueAt(m)).map(megaOf))) laterWake(mega, 0)

const fail = (status, message) => Object.assign(new Error(message), { status })
const TOO_BIG = 'Put large content in a file and give its path: videos, documents, models and tables are paths, not content.'
const body = (req, max = MAX_CARD) => new Promise((r, j) => {
  const chunks = []; let size = 0
  req.on('data', d => { size += d.length; if (size > max) { req.removeAllListeners('data'); req.resume(); return j(fail(413, `body is over ${max / 1e6} MB. ${TOO_BIG}`)) } chunks.push(d) })
  req.on('end', () => {
    if (size > max) return
    const s = Buffer.concat(chunks).toString('utf8')
    let o
    try { o = s ? JSON.parse(s) : {} } catch (e) { return j(fail(400, `body is not valid JSON: ${e.message}`)) }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return j(fail(400, 'body must be a JSON object'))
    for (const k of ['id', 'agent', 'mega', 'card', 'cardId', 'to']) if (typeof o[k] === 'number') o[k] = String(o[k])
    r(o)
  })
})
function unread(mega) {
  const got = mega ? forMega(mega) : []
  return got.length ? { mega, n: got.length, cards: [...new Set(got.map(m => m.cardId).filter(Boolean))] } : null
}
const send = (res, code, obj, mega) => {
  const u = unread(mega)
  res.writeHead(code, { 'content-type': 'application/json', ...(u && { 'x-center-unread': encodeURIComponent(JSON.stringify(u)) }) }); res.end(JSON.stringify(obj))
}

const motions = new Map()
function motion(file) {
  const st = fs.statSync(file), key = `${file}:${st.size}:${st.mtimeMs}`
  if (!motions.has(key)) motions.set(key, new Promise(r => execFile('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', 'mpdecimate,showinfo', '-f', 'null', '-'], { timeout: 60000, maxBuffer: 64 << 20 }, (e, out, log) => {
    const d = log.match(/Duration: (\d+):(\d+):([\d.]+)/)
    const frames = (log.match(/pts_time:/g) || []).length
    const secs = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0
    const rate = Number(log.match(/([\d.]+) fps/)?.[1] || 0)
    r(secs > 0 ? { frames, secs, rate, changes: frames / secs } : null)
  })))
  return motions.get(key)
}
function checkReel(r) {
  if (typeof r.file !== 'string' || !r.file.startsWith('/') || !videoType(r.file)) return `${r.name}: file must be an absolute path to an .mp4, .m4v, .mov or .webm file`
  if (!fs.statSync(r.file, { throwIfNoEntry: false })?.isFile()) return `${r.name}: no file at ${r.file}`
  if (fs.lstatSync(r.file).isSymbolicLink()) return `${r.name}: ${r.file} is a symbolic link. Give the path of the file itself`
  if (r.pane !== undefined && !(r.pane && typeof r.pane === 'object' && (r.pane.app || r.pane.url))) return `${r.name}: pane must be the live app the video shows, { app, path } or { url }`
  if (r.pane && !(Array.isArray(r.pane.try) && r.pane.try.length >= 1 && r.pane.try.length <= 5 && r.pane.try.every(t => typeof t === 'string' && t && t.length <= 120))) return `${r.name}: pane.try is 1 to 5 plain steps, each at most 120 characters, telling the person what to click and what to check in the app`
}
async function stillVideo(b) {
  for (const v of reelsOf(b).filter(Boolean)) {
    const moving = await motion(v.file)
    if (moving && (moving.rate < 24 || moving.changes < 1)) return `video ${v.label}: it plays ${moving.rate} frames a second and changes ${moving.frames} times in ${moving.secs.toFixed(0)} seconds. Record the screen as a real video of at least 24 frames a second, not stills put together`
  }
}
const asks = t => typeof t === 'string' && /[\p{L}\p{N}][^?؟]*[?؟]/u.test(t.replace(/\S+:\/\/\S*[^\s?؟]/g, 'link'))
const NO_ASK = 'The Activity Center is only for what the person must answer. Give the card a "question": the one thing they must answer, with a "?". With nothing to ask them, post no card and say it in your chat.'
const WEB = /^https?:\/\//i
const NAME = /^[^\x00-\x1f\x7f'"`$;|&<>\\]{1,80}$/
const badName = (v, what) => v === undefined ? undefined
  : typeof v !== 'string' || !NAME.test(v) ? `${what} must be 1 to 80 characters with no quotes, backticks, line breaks, $, ;, |, &, <, > or \\. Send a plain name, such as "Raise prices 5%".`
  : v in Object.prototype || /^\.+$/.test(v) ? `${what} "${v}" is a reserved name. Send another name.` : undefined
const takenRow = (agent, mega) => { const l = own(db.lanes, agent); return l && l.status !== 'closed' && l.mega !== mega ? `the row "${agent}" is open under the manager "${l.mega}", and two agents cannot share a row. Send another agent name, or send mega "${l.mega}".` : undefined }
const badLink = (v, at = 'card') => {
  if (!v || typeof v !== 'object') return
  for (const [k, x] of Object.entries(v)) {
    if (['url', 'pr', 'thread'].includes(k) && x != null && !(typeof x === 'string' && WEB.test(x))) return `${at}.${k}: a link must start with http:// or https://`
    if (k === 'image' && x != null && !(typeof x === 'string' && (WEB.test(x) || /^data:image\/(png|jpeg|gif|webp);base64,/i.test(x)))) return `${at}.${k}: a picture must be an http:// or https:// link`
    if (k === 'app' && x != null && !(Number.isInteger(Number(x)) && /^\d+$/.test(String(x)) && Number(x) >= 1 && Number(x) <= 65535)) return `${at}.${k}: app must be the port of a running app, a whole number`
    const deep = badLink(x, Array.isArray(v) ? at : `${at}.${k}`)
    if (deep) return deep
  }
}
function validCard(b) {
  if (!b.agent || !b.mega || !b.title) return 'agent, mega and title are required'
  if (![b.agent, b.mega, b.title].every(v => typeof v === 'string')) return 'agent, mega and title must be text'
  if (b.id !== undefined && typeof b.id !== 'string') return 'id must be text'
  const name = badName(b.agent, 'agent') || badName(b.mega, 'mega') || badName(b.id || undefined, 'id')
  if (name) return name
  if (b.id && b.id.includes(':')) return 'id must not contain a colon'
  if (!Object.hasOwn(PLUGINS, b.kind)) return `kind must be one of ${LISTED.join(', ')}`
  if (b.status !== undefined && !CARD_STATES.includes(b.status)) return `status must be one of ${CARD_STATES.join(', ')}`
  if (b.options !== undefined && !(Array.isArray(b.options) && b.options.every(o => o && typeof o === 'object' && typeof o.label === 'string' && o.label))) return 'options must be a list of objects, each with a label'
  for (const o of b.options || []) if (o.message !== undefined && o.sendsTo === undefined) return `option ${o.label}: a message needs sendsTo, its exact recipients`
  for (const o of b.options || []) if (o.sendsTo !== undefined) {
    if (!PLUGINS[b.kind].sends) return `option ${o.label}: only a ${Object.keys(PLUGINS).filter(k => PLUGINS[k].sends).join(' or ')} card can approve a message`
    if (!(Array.isArray(o.sendsTo) && o.sendsTo.length && o.sendsTo.every(t => typeof t === 'string' && t.trim()))) return `option ${o.label}: sendsTo must list the exact recipients of the message`
    if (!(typeof o.message === 'string' && o.message.trim())) return `option ${o.label}: message must hold the full text that goes out, with its subject`
  }
  const link = badLink(b)
  if (link) return link
  if (b.marks?.length) return 'marks are off: show the whole screen without highlights or marks'
  for (const k of ['changed', 'left', 'decided', 'proof']) if (b[k] !== undefined && !Array.isArray(b[k])) return `${k}: give a list of at most 3 items`
  if (b.changed?.some(c => !(c && typeof c === 'object' && typeof c.text === 'string' && c.text))) return 'changed: give each item as {text}'
  if (b.changed?.some(c => c.mark !== undefined)) return 'marks are off: give each changed item as {text}, without a mark'
  if (b.proof?.some(p => !(p && typeof p === 'object' && typeof p.text === 'string' && p.text))) return 'proof: give each item as {text, url}, where text is what you ran and url is an optional http:// or https:// link'
  for (const k of ['left', 'decided']) if (b[k] !== undefined && !(Array.isArray(b[k]) && b[k].every(t => typeof t === 'string' && t))) return `${k}: give each item as plain text`
  for (const k of ['changed', 'left', 'decided', 'proof']) {
    const items = b[k] || []
    if (items.length > 3) return `${k}: at most 3 items`
    const long = items.map(i => typeof i === 'string' ? i : i?.text || '').find(t => t.length > 120)
    if (long) return `${k}: each item at most 120 characters, plain words: "${long.slice(0, 60)}..."`
  }
  const own = PLUGINS[b.kind].check?.(b)
  if (own) return own
  for (const r of reelsOf(b)) { const e = r && checkReel(r); if (e) return e }
}

const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), q = url.searchParams
  const vm = (req.method === 'GET' || req.method === 'HEAD') && url.pathname.match(/^\/api\/video\/([^/]+)\/(\d+)$/)
  if (!(vm ? /^((v[a-z0-9]+\.)?(ac\.)?localhost|127\.0\.0\.1)(:\d+)?$/ : /^((ac\.)?localhost|127\.0\.0\.1)(:\d+)?$/).test(req.headers.host || '')) return send(res, 403, { error: 'host must be localhost' })
  if (req.headers.origin && req.headers.origin !== CENTER) return send(res, 403, { error: `origin must be ${CENTER}` })
  if (req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, { error: 'a page on another site cannot reach the Activity Center' })
  if (req.method === 'POST' && !(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'send application/json' })
  try {
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
      res.write(`data: ${JSON.stringify(view())}\n\n`)
      streams.add(res); req.on('close', () => streams.delete(res)); return
    }
    if (url.pathname === '/api/state') return send(res, 200, view(), q.get('mega'))
    if (url.pathname === '/api/theme.css') {
      res.writeHead(200, { 'content-type': 'text/css', 'cache-control': 'no-store' })
      return res.end(fs.existsSync(THEME) ? fs.readFileSync(THEME) : '')
    }
    if (vm) {
      const c = db.cards.find(c => !c.archived && c.id === decodeURIComponent(vm[1]))
      const v = c && reelsOf(c)[Number(vm[2])]
      const st = v && fs.lstatSync(v.file, { throwIfNoEntry: false })
      if (!st?.isFile()) return send(res, 404, { error: 'no such video' })
      const head = { 'content-type': videoType(v.file), 'accept-ranges': 'bytes', 'cache-control': 'no-store' }
      const name = v.file.split('/').pop()
      if (q.has('download')) head['content-disposition'] = `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`
      const r = (req.headers.range || '').match(/^bytes=(\d*)-(\d*)$/)
      if (!r) { res.writeHead(200, { ...head, 'content-length': st.size }); if (req.method === 'HEAD') return res.end(); return pipeline(fs.createReadStream(v.file), res, () => {}) }
      const start = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2]))
      const end = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1
      if (start > end || start >= st.size) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end() }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 })
      if (req.method === 'HEAD') return res.end()
      return pipeline(fs.createReadStream(v.file, { start, end }), res, () => {})
    }
    const im = req.method === 'GET' && url.pathname.match(/^\/api\/image\/([^/]+)\/(\d+)$/)
    if (im) {
      const f = db.messages.find(m => m.id === decodeURIComponent(im[1]))?.images?.[Number(im[2])]
      if (!f || !fs.existsSync(f)) return send(res, 404, { error: 'no such image' })
      res.writeHead(200, { 'content-type': IMAGE_MIME[f.split('.').pop()], 'cache-control': 'no-store' })
      return pipeline(fs.createReadStream(f), res, () => {})
    }
    if (url.pathname === '/api/done' && req.method === 'POST') {
      const b = await body(req)
      const cards = db.cards.filter(c => !c.archived && (b.card ? c.id === b.card : c.agent === b.agent))
      const lane = !b.card && b.agent && own(db.lanes, b.agent)
      if (!cards.length && !lane) return send(res, 404, { error: 'no open card for that agent or card' })
      for (const c of cards) archive(c, 'done')
      if (lane) lane.status = laneMove(lane.status, 'close')
      changed(); return send(res, 200, { archived: cards.map(c => c.id) }, cards[0]?.mega || lane?.mega)
    }
    if (url.pathname === '/api/cards' && req.method === 'POST') {
      const { wakeThread, picked: _picked, ...b } = await body(req)
      const old = db.cards.find(c => c.id === b.id)
      const err = validCard(b) || (b.pr === undefined && old?.pr && !old.archived && validCard({ ...b, pr: old.pr })) || await stillVideo(b)
      if (err) return send(res, 400, { error: err })
      if (old && !old.archived && old.agent !== b.agent) return send(res, 409, { error: `card ${b.id} belongs to ${old.agent}. Use another id.` })
      if (takenRow(b.agent, b.mega)) return send(res, 409, { error: takenRow(b.agent, b.mega) })
      const prev = b.replaces === undefined ? null : db.cards.find(c => c.id === b.replaces && c.id !== b.id && sameTask(c.agent, b.agent))
      if (b.replaces !== undefined && !prev) return send(res, 400, { error: '"replaces" must name another card of your task, the one this card takes over.' })
      const open = old && !old.archived
      const waits = (b.status || 'needs-you') === 'needs-you'
      if (!cardMove(open ? old.status : null, 'post', b.status || 'needs-you')) return send(res, 400, { error: 'A new card waits on the person. Leave out "status" and give it a "question" with a "?". With nothing to ask them, post no card.' })
      if (b.action !== undefined && !(typeof b.action === 'string' && /^[^\s]+( [^\s]+)?$/.test(b.action) && b.action.length <= 16)) return send(res, 400, { error: '"action" is the one or two word button, such as Merge or Post.' })
      if (b.question !== undefined && !asks(b.question)) return send(res, 400, { error: NO_ASK })
      if (waits && !asks(b.question ?? (open && old.status === 'needs-you' ? old.question : undefined))) return send(res, 400, { error: NO_ASK })
      touch(b.agent, b.mega)
      heardFrom(b.agent, b.mega, wakeThread)
      for (const r of reelsOf(b)) if (r) { r.of.mtime = fs.statSync(r.file).mtimeMs; r.of[r.key] = keepFile(r.file) }
      for (const f of filesOf(b)) f.of[f.key] = keepFile(f.of[f.key])
      const labels = o => JSON.stringify((o?.options || []).map(x => x.sendsTo ? [x.label, x.title, x.notice, x.sendsTo, x.message] : x.label))
      const { archived, archivedAt, picked, marks, endsOnMerge, action, ...kept } = old || {}
      const card = { changed: [], left: [], proof: [], decided: [], marks: [], ...kept, ...b, status: b.status || 'needs-you', id: b.id || id(), updatedAt: Date.now(), createdAt: old?.createdAt || Date.now() }
      if (old && 'picked' in old && b.round === old.round && card.question === old.question && labels(b) === labels(old)) card.picked = old.picked
      if (old && shownOf(old) !== shownOf(card)) card.marksClearedAt = Date.now()
      if (JSON.stringify(card).length > MAX_CARD) return send(res, 413, { error: `the card is over ${MAX_CARD / 1e6} MB. ${TOO_BIG}` })
      takeOver(card)
      db.cards = db.cards.filter(c => c.id !== card.id).concat(card)
      if (prev && !prev.archived) archive(prev, 'done')
      if (reelsOf(card).some(Boolean) || filesOf(card).length) pruneFiles()
      touchLane(card.agent, card.mega, {}, card.status === 'needs-you' ? 'follow' : 'release')
      changed(); return send(res, 200, card, card.mega)
    }
    if (url.pathname === '/api/lanes' && req.method === 'POST') {
      const b = await body(req)
      if (!b.agent || !b.mega) return send(res, 400, { error: 'agent and mega are required' })
      const name = badName(b.agent, 'agent') || badName(b.mega, 'mega')
      if (name) return send(res, 400, { error: name })
      for (const k of ['task', 'line', 'thread']) if (b[k] !== undefined && typeof b[k] !== 'string') return send(res, 400, { error: `${k} must be text` })
      if (badLink(b, 'row')) return send(res, 400, { error: badLink(b, 'row') })
      if (b.status !== undefined && !laneMove(undefined, 'set', asksPerson(b.agent), b.status)) return send(res, 400, { error: b.status === 'needs-you' ? 'A row waits on the person only through a card. Post a card with a "question". That puts the row in their queue.' : `status must be one of ${LANE_STATES.join(', ')}` })
      if (takenRow(b.agent, b.mega)) return send(res, 409, { error: takenRow(b.agent, b.mega) })
      touch(b.agent, b.mega)
      heardFrom(b.agent, b.mega, b.wakeThread)
      touchLane(b.agent, b.mega, Object.fromEntries(Object.entries({ task: b.task, line: b.line, thread: b.thread }).filter(([, v]) => v !== undefined)), b.status && 'set', b.status)
      changed(); return send(res, 200, db.lanes[b.agent], db.lanes[b.agent].mega)
    }
    const erase = req.method === 'POST' && url.pathname.match(/^\/api\/messages\/([^/]+)\/erase$/)
    if (erase) {
      if (req.headers.origin !== CENTER) return send(res, 403, { error: 'only the Activity Center page erases a note' })
      await body(req)
      const m = db.messages.find(x => x.id === decodeURIComponent(erase[1]))
      if (!m || m.from !== 'person' || !m.region) return send(res, 404, { error: 'no such note' })
      const part = db.messages.find(x => x.part === m.id)
      if (!messageCan(m, 'erase') || (part && !messageCan(part, 'erase'))) return send(res, 409, { error: 'the agent already has this note' })
      db.messages = db.messages.filter(x => x !== m && x !== part)
      for (const f of m.images || []) fs.rmSync(f, { force: true })
      const card = db.cards.find(c => c.id === m.cardId)
      const next = card && db.messages.find(x => x.cardId === card.id && x.from === 'person' && x.at >= m.at && !(x.to && x.to !== card.agent))
      if (next?.cardWas === 'agent-working' && m.cardWas) next.cardWas = m.cardWas
      const back = card && !next && card.updatedAt <= m.at && cardMove(card.status, 'erase', m.cardWas)
      if (back) {
        card.status = back
        touchLane(card.agent, card.mega, {}, 'follow')
      }
      changed(); return send(res, 200, { erased: m.id })
    }
    if (url.pathname === '/api/notes' && req.method === 'POST') {
      if (req.headers.origin !== CENTER) return send(res, 403, { error: 'Only the Activity Center sends notes.' })
      const b = await body(req, MAX_BODY)
      if (typeof b.sendId === 'string' && db.messages.some(m => m.sendId === b.sendId)) return send(res, 200, { already: true })
      const card = db.cards.find(c => c.id === b.cardId)
      if (!card) return send(res, 404, { error: `no card ${b.cardId}` })
      if (card.archived) return send(res, 409, { error: 'This card was taken off the Activity Center, so the agent will not see this.' })
      const notes = Array.isArray(b.notes) ? b.notes.filter(n => typeof n?.text === 'string' && n.text.trim()) : []
      if (!notes.length || notes.length !== b.notes.length) return send(res, 400, { error: 'notes is [{text, pane, region, time, page, elements}]' })
      const at = Date.now()
      const ms = notes.map((n, i) => ({ id: id(), cardId: card.id, to: null, from: 'person', text: n.text.trim(), verdict: null, pane: n.pane || null, region: n.region || null, page: n.page || null,
        elements: n.elements || null, time: typeof n.time === 'number' ? n.time : null, steps: null, at: at + i, ...(typeof b.sendId === 'string' ? { sendId: b.sendId } : {}) })).flatMap(m => splitNew(m, card))
      if (JSON.stringify(ms).length > MAX_CARD) return send(res, 413, { error: `the notes are over ${MAX_CARD / 1e6} MB. ${TOO_BIG}` })
      const mine = ms.filter(m => !m.to)
      mine.forEach((m, i) => { m.cardWas = i ? 'agent-working' : card.status })
      db.messages.push(...ms)
      laterWake(megaOf(ms[0]))
      if (mine.length) { card.status = cardMove(card.status, 'wrote'); touchLane(card.agent, card.mega, {}, 'follow') }
      changed(); return send(res, 200, ms)
    }
    if (url.pathname === '/api/messages' && req.method === 'POST') {
      const b = await body(req, MAX_BODY)
      if (typeof b.sendId === 'string' && db.messages.some(m => m.sendId === b.sendId)) return send(res, 200, { already: true })
      const name = badName(b.to, 'to') || badName(b.agent, 'agent')
      if (name) return send(res, 400, { error: name })
      const card = b.cardId && db.cards.find(c => c.id === b.cardId)
      if (b.cardId && !card) return send(res, 404, { error: `no card ${b.cardId}` })
      if (card?.archived) return send(res, 409, { error: req.headers.origin === CENTER ? 'This card was taken off the Activity Center, so the agent will not see this.' : `card ${b.cardId} is off the Activity Center (${card.archived}). Post the card again to put it back, then say.` })
      if (!card && !b.to) return send(res, 400, { error: 'cardId or to is required' })
      if (b.text !== undefined && typeof b.text !== 'string') return send(res, 400, { error: 'text must be text' })
      if (PLUGINS[card?.kind]?.reask && b.needsYou && req.headers.origin !== CENTER) return send(res, 400, { error: PLUGINS[card.kind].reask })
      if (card && b.needsYou && req.headers.origin !== CENTER && !asks(b.text)) return send(res, 400, { error: 'To put a card in the person\'s queue, --text must be the question, with a "?".' })
      const sending = PLUGINS[card?.kind]?.sends && b.verdict?.startsWith('pick:') && card.options.find(o => o.label === b.verdict.slice(5) && o.sendsTo)
      const confirmed = sending && { question: card.question, title: sending.title, notice: sending.notice, sendsTo: sending.sendsTo, message: sending.message }
      if ((sending || b.confirmed !== undefined) && JSON.stringify(b.confirmed) !== JSON.stringify(confirmed)) return send(res, 409, { error: 'This message changed. Check it and confirm again.' })
      if (sending && card.picked === sending.label) return send(res, 200, { already: true })
      const images = readImages(b.images)
      if (!b.text?.trim() && !images.length && !b.verdict && !b.steps?.length && !b.needsYou && !b.approved) return send(res, 400, { error: 'text, images, steps, verdict, needsYou or approved is required' })
      if (b.steps && !(Array.isArray(b.steps) && b.steps.every(x => typeof x.text === 'string'))) return send(res, 400, { error: 'steps is [{text, point}]' })
      const m = { id: id(), cardId: b.cardId || null, to: b.to || null, from: req.headers.origin === CENTER ? 'person' : 'agent', text: (b.text || '').trim(), verdict: b.verdict || null,
        pane: b.pane || null, region: b.region || null, page: b.page || null, elements: b.elements || null, time: typeof b.time === 'number' ? b.time : null, steps: b.steps || null, at: Date.now(), ...(sending ? { confirmed } : {}), ...(typeof b.sendId === 'string' ? { sendId: b.sendId } : {}) }
      if (JSON.stringify(m).length > MAX_CARD) return send(res, 413, { error: `the message is over ${MAX_CARD / 1e6} MB. ${TOO_BIG}` })
      if (images.length) {
        fs.mkdirSync(IMAGES, { recursive: true })
        m.images = images.map((im, i) => { const f = path.join(IMAGES, `${m.id}-${i + 1}.${im.ext}`); fs.writeFileSync(f, im.bytes); return f })
      }
      if (m.from !== 'person' && card && card.agent !== card.mega && b.wakeThread && own(db.threads, card.mega) === b.wakeThread && own(db.threads, card.agent)) m.by = card.mega
      if (m.from !== 'person') { touch(b.agent || card?.agent, card?.mega); heardFrom(b.agent || card?.agent, card?.mega, b.wakeThread) }
      const parts = splitNew(m, card), mine = parts.find(x => !(x.to && x.to !== card?.agent))
      if (m.text || m.verdict || m.steps || m.images) { db.messages.push(...parts); if (m.from === 'person') laterWake(megaOf(m)) }
      if (card && m.from === 'person' && mine) {
        mine.cardWas = card.status
        if (m.verdict?.startsWith('pick:')) card.picked = m.verdict.slice(5)
        card.status = cardMove(card.status, 'wrote')
        touchLane(card.agent, card.mega, {}, 'follow')
      }
      if (card && m.from !== 'person' && b.needsYou) { card.status = cardMove(card.status, 'ask'); card.question = m.text; delete card.endsOnMerge; delete card.action; touchLane(card.agent, card.mega, {}, 'follow') }
      if (card && m.from !== 'person' && b.approved) { card.status = cardMove(card.status, 'approve'); touchLane(card.agent, card.mega, {}, 'follow') }
      changed(); return send(res, 200, parts.at(-1), m.from !== 'person' && card?.mega)
    }
    if (url.pathname === '/api/inbox' && req.method === 'POST') {
      const agent = q.get('agent'), mega = q.get('mega')
      const wait = Number(q.get('wait') || 0) * 1000
      if (!agent && !mega) return send(res, 400, { error: 'agent or mega is required' })
      const name = badName(agent ?? undefined, 'agent') || badName(mega ?? undefined, 'mega')
      if (name) return send(res, 400, { error: name })
      const take = () => {
        const got = agent ? forAgent(agent) : forMega(mega)
        if (got.length) {
          for (const m of got) { m[agent ? 'agentReadAt' : 'megaReadAt'] = Date.now(); if (isSolo(agent || mega) || recipientOf(m) === mega) m.agentReadAt = m.megaReadAt = Date.now() }
          if (mega && got.some(workerDueAt)) laterWake(mega)
          changed()
        }
        return got.map(explain)
      }
      const who = agent || mega
      const wakeThread = q.get('wakeThread')
      if (wakeThread && own(db.threads, who) !== wakeThread) {
        if (mega) for (const l of Object.values(db.lanes)) if (l.mega === mega && own(db.threads, l.agent) === wakeThread) delete db.threads[l.agent]
        db.threads[who] = wakeThread; save()
      }
      const fresh = touch(who)
      const got = take()
      if (got.length || !wait) { if (fresh && !got.length) broadcast(); return send(res, 200, got) }
      listening[who] = (listening[who] || 0) + 1; if (listening[who] === 1 || fresh) broadcast()
      let left = false
      const leave = g => { if (left) return; left = true; waiters.delete(done); clearTimeout(t); if (g) send(res, 200, g); listening[who]--; touch(who); if (!listening[who]) broadcast() }
      const done = () => { const g = take(); if (g.length) leave(g) }
      const t = setTimeout(() => leave([]), wait)
      waiters.add(done); req.on('close', () => leave()); return
    }
    const pm = url.pathname.match(/^\/api\/([^/]+)\/([^/]+)$/)
    const route = pm && Object.hasOwn(PLUGINS, pm[1]) && PLUGINS[pm[1]].routes?.[req.method]
    if (route) return await route(db.cards.find(c => c.id === decodeURIComponent(pm[2]) && c.kind === pm[1]), { req, res, q, send: (code, obj) => send(res, code, obj) })
    send(res, 404, { error: 'not found' })
  } catch (e) { if (res.headersSent) res.destroy(); else send(res, e.status || 500, { error: String(e.message || e) }) }
})
api.listen(API_PORT, '127.0.0.1', () => console.log(`activity center api on :${API_PORT}, file ${FILE}`))

const probeJs = () => fs.readFileSync(new URL('./probe.js', import.meta.url), 'utf8').replaceAll('__CENTER__', CENTER)
const appsIn = v => !v || typeof v !== 'object' ? [] : [...(v.app ? [Number(v.app)] : []), ...(localPort(v.url) ? [localPort(v.url)] : []), ...Object.values(v).flatMap(appsIn)]
const panePorts = () => new Set(db.cards.filter(c => !c.archived).flatMap(appsIn).filter(Boolean))
const inject = page => {
  const tag = `<script>${probeJs()}</script>`
  if (/<\/head>/i.test(page)) return page.replace(/<\/head>/i, m => tag + m)
  if (/<body[^>]*>/i.test(page)) return page.replace(/<body[^>]*>/i, m => m + tag)
  return tag + page
}
const framedBy = csp => (csp ? [csp].flat().join(',').split(',') : ['']).map(p => [...p.split(';').map(d => d.trim()).filter(d => d && !/^frame-ancestors(\s|$)/i.test(d)), `frame-ancestors ${CENTER}`].join('; ')).join(', ')
function framed(req) {
  const m = /^p(\d+)\.ac\.localhost(:\d+)?$/.exec(req.headers.host || '')
  if (!m) return { code: 400, why: 'host must be p<port>.ac.localhost' }
  if (!panePorts().has(Number(m[1]))) return { code: 403, why: `no card shows the app on port ${m[1]}` }
  const port = Number(m[1]), self = `http://${req.headers.host}`, real = `http://localhost:${port}`
  if ((req.headers.origin && req.headers.origin !== self && req.headers.origin !== CENTER) || req.headers['sec-fetch-site'] === 'cross-site') return { code: 403, why: `origin must be ${self} or ${CENTER}` }
  const headers = { ...req.headers, host: `localhost:${port}`, 'accept-encoding': 'identity' }
  if (headers.origin === self) headers.origin = real; else delete headers.origin
  if (headers.referer?.startsWith(self + '/')) headers.referer = real + headers.referer.slice(self.length); else delete headers.referer
  return { port, self, headers }
}
function reach(opts, body, on, host = '127.0.0.1') {
  const up = http.request({ ...opts, host })
  up.on('response', on.response); if (on.upgrade) up.on('upgrade', on.upgrade)
  up.on('error', e => e.code === 'ECONNREFUSED' && host === '127.0.0.1' ? reach(opts, body, on, '::1') : on.fail(e))
  up.end(body)
}
const proxy = http.createServer((req, res) => {
  const bad = e => { if (res.headersSent) return res.destroy(); res.writeHead(502, { 'content-type': 'text/plain' }); res.end(`The app copy is not answering. ${e.message}`) }
  try {
    const f = framed(req)
    if (f.code) { res.writeHead(f.code); return res.end(f.why) }
    const { port, self, headers } = f
    const enter = new URL(req.url, self)
    if (enter.pathname === '/.activity-center/enter') return Promise.resolve().then(() => sandbox.enter({ port, path: enter.searchParams.get('next') || '/' })).then(to => {
      const at = new URL(to, self)
      if (at.origin !== enter.origin) { res.writeHead(502, { 'content-type': 'text/plain' }); return res.end(`This pane can only open a page inside the app. Its sign-in step sent it to ${at.origin}.`) }
      res.writeHead(302, { location: at.href }); res.end()
    }).catch(bad)
    const chunks = []
    req.on('data', c => chunks.push(c)); req.on('error', () => {})
    req.on('end', () => {
      reach({ port, path: req.url, method: req.method, headers }, Buffer.concat(chunks), { fail: bad, response: r => {
        try {
          const out = { ...r.headers }
          delete out['x-frame-options']; out['content-security-policy'] = framedBy(out['content-security-policy'])
          if (out['set-cookie']) out['set-cookie'] = out['set-cookie'].map(c => c.replace(/;\s*SameSite=[^;]*/ig, '').replace(/;\s*Secure/ig, '').replace(/;\s*Partitioned/ig, '') + '; SameSite=None; Secure; Partitioned')
          if (out.location) out.location = out.location.replace(new RegExp(`^http://(localhost|127\\.0\\.0\\.1|\\[::1\\]):${port}(?=[/?#]|$)`), self)
          r.on('error', bad)
          const html = (out['content-type'] || '').includes('text/html')
          if (!html) { res.writeHead(r.statusCode, out); return r.pipe(res) }
          const parts = []
          r.on('data', c => parts.push(c)); r.on('end', () => {
            try { const page = inject(Buffer.concat(parts).toString('utf8')); delete out['content-length']; res.writeHead(r.statusCode, out); res.end(page) } catch (e) { bad(e) }
          })
        } catch (e) { bad(e) }
      } })
    })
  } catch (e) { bad(e) }
})
const upgraded = new Set()
proxy.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {}); upgraded.add(socket); socket.on('close', () => upgraded.delete(socket))
  try {
    const f = framed(req)
    if (f.code) return socket.end(`HTTP/1.1 ${f.code} ${http.STATUS_CODES[f.code]}\r\n\r\n`)
    reach({ port: f.port, path: req.url, method: req.method, headers: f.headers }, undefined, {
      response: r => socket.end(`HTTP/1.1 ${r.statusCode} ${r.statusMessage}\r\n\r\n`), fail: () => socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'), upgrade: (r, upSocket, upHead) => {
      upSocket.on('error', () => socket.destroy()); socket.on('close', () => upSocket.destroy())
      let lines = `HTTP/1.1 101 ${r.statusMessage}\r\n`
      for (let i = 0; i < r.rawHeaders.length; i += 2) lines += `${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}\r\n`
      socket.write(lines + '\r\n'); if (upHead?.length) socket.write(upHead); if (head?.length) upSocket.write(head)
      upSocket.pipe(socket); socket.pipe(upSocket)
    } })
  } catch { socket.destroy() }
})
proxy.listen(FRAME_PORT, '127.0.0.1', () => console.log(`frame proxy on :${FRAME_PORT}`))
const HERE = path.dirname(fileURLToPath(import.meta.url))
let stale, restarting, missed
const codeChanged = f => {
  if (!f || /^(node_modules|test|bin|demo|docs)[\\/]/.test(f) || !/\.m?js$/.test(f) || /\.timestamp-/.test(f)) return
  if (restarting) return void (missed = f)
  clearTimeout(stale)
  stale = setTimeout(async () => {
    restarting = true; missed = null
    console.log(`restarting: ${f} changed`)
    for (const socket of upgraded) socket.destroy()
    for (const srv of [api, proxy]) { srv.closeAllConnections(); await new Promise(r => srv.close(r)) }
    const next = spawn(process.execPath, process.argv.slice(1), { cwd: process.cwd(), detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
    let gone = false
    next.once('exit', () => { gone = true })
    for (let i = 0; i < 150 && !gone; i++) {
      if (await fetch(`http://127.0.0.1:${API_PORT}/api/state`).then(r => r.ok, () => false)) process.exit(0)
      await new Promise(r => setTimeout(r, 100))
    }
    next.kill()
    console.log('the new code did not start, so the old code keeps running')
    api.listen(API_PORT, '127.0.0.1'); proxy.listen(FRAME_PORT, '127.0.0.1')
    restarting = false
    if (missed) codeChanged(missed)
  }, 1000)
}
fs.watch(HERE, { recursive: true }, (_, f) => codeChanged(f))
