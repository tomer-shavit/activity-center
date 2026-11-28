#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLUGINS, LISTED, reelsOf } from '../src/server-plugins.mjs'
const API = process.env.CENTER_API || `http://127.0.0.1:${process.env.CENTER_PORT || 4748}`
const UI = `http://ac.localhost:${process.env.CENTER_UI_PORT || 4747}`
const [cmd, ...rest] = process.argv.slice(2)
const die = msg => { console.error(msg); process.exit(1) }
const SELF = path.join(path.dirname(fileURLToPath(import.meta.url)), 'activity-center')
const mine = fs.realpathSync(fileURLToPath(new URL('./ac.mjs', import.meta.url)))
const onPath = (process.env.PATH || '').split(path.delimiter).map(d => path.join(d, 'ac')).find(f => fs.existsSync(f))
const ME = onPath && fs.realpathSync(onPath) === mine ? 'ac' : SELF
const FLAGS = ['needs-you', 'approved']
const WAKE_THREAD = process.env.CENTER_THREAD || undefined
const LISTEN_MIN = Number(process.env.CENTER_LISTEN_MINUTES) || 110
const opts = {}, args = []
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith('--')) { args.push(rest[i]); continue }
  const [k, ...v] = rest[i].slice(2).split('=')
  if (FLAGS.includes(k)) { if (v.length) die(`--${k} takes no value`); opts[k] = true }
  else if (v.length) opts[k] = v.join('=')
  else if (i + 1 < rest.length) opts[k] = rest[++i]
  else die(`--${k} needs a value`)
}
const call = async (p, payload, retry) => {
  const r = await fetch(API + p, payload && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => null)
  if (!r && retry) { retry = retry === true ? Date.now() + 60e3 : retry; if (Date.now() < retry) { await new Promise(res => setTimeout(res, 2000)); return call(p, payload, retry) } }
  if (!r) { console.error(`The Activity Center is not running at ${API}. Start it with: ${ME} start`); process.exit(2) }
  const j = await r.json(); if (!r.ok) { console.error(j.error); process.exit(1) }
  const h = r.headers.get('x-center-unread'), u = h && JSON.parse(decodeURIComponent(h))
  if (u) console.error(`The person wrote ${u.n} ${u.n === 1 ? 'message' : 'messages'} for "${u.mega}" that its manager has not read${u.cards.length ? `, on ${u.cards.length === 1 ? 'card' : 'cards'} ${u.cards.join(', ')}` : ''}. The manager "${u.mega}" reads them with: ${SELF} inbox --mega "${u.mega}". Any other agent ignores this.`)
  return j
}
function inline(v, dir) {
  if (!v || typeof v !== 'object') return
  if (v.htmlFile) { const f = path.resolve(dir, v.htmlFile); if (!fs.existsSync(f)) die(`no htmlFile at ${f}`); if (fs.lstatSync(f).isSymbolicLink()) die(`${f} is a symbolic link. Give the path of the file itself`); v.html = fs.readFileSync(f, 'utf8'); delete v.htmlFile }
  for (const x of Object.values(v)) inline(x, dir)
}
const HELP = `ac: show the person your work on the Activity Center and talk with them there.

  ac start                 start the Activity Center if it is not running. The first start also runs setup
  ac setup                 link the Activity Center's skills into ~/.claude/skills and ~/.agents/skills
  ac demo                  put one sample card of every kind on the Activity Center
  ac post <card.json | ->  create or update a card (same "id" updates it)
  ac lane --mega M --agent A [--task "#123 title"] [--thread URL]
                   [--status working|done|stuck|closed] [--line "what you are doing now"]
  ac say --card ID [--text "..."] [--steps JSON] [--needs-you | --approved]
        answer on a card. --needs-you puts it in their queue, and --text must be the question, with a "?". On a decision card, post the card again with its new question instead. --approved records that they said yes and takes it out.
        On an architecture card, answer with steps: [{"text":"one short line","point":"<diagram node id>"}], one per node, top to bottom
  ac inbox (--agent A | --mega M) [--wait SECONDS]
        the person's new words, also the ones they wrote while nobody listened. --agent gets each word to that worker once.
        A message the person pinned or drew on the card also says where: pane is the area of the card, region is { x, y, w, h } as parts of that
        pane from its top left (0 to 1), page is the path the live app showed, elements are the app's data-testid items at that spot, and time is
        the second of the video.
        --mega gets every word for its workers and for itself, once for the mega, even when a worker already read it.
        Without --wait, prints [] at once when they wrote nothing. --wait N waits up to N seconds, at most 240, for their next word
  ac listen (--agent A | --mega M)
        wait until the person writes, print it, exit. Run it in the background. It ends by itself after ${LISTEN_MIN} minutes,
        or when it is stopped, and prints the command to run again. Run it again every time it ends.
        Keeps waiting up to a minute while the Activity Center restarts
  ac done (--agent A | --card ID)
        take finished work off the Activity Center. The Activity Center also removes a card whose PR merged or closed,
        and every card whose agent and manager have not reached the Activity Center for 30 minutes,
        unless it waits on the person or they wrote on it in the last two hours
  ac show [ID] [--mega M]  print one open card with its messages, or what waits on the person
  ac card                  print the card format
  ac tasks [ID]            list the tasks of the tasks module, or print one with its body
  ac sandbox start [--dir D] [--name N]
        start a sandbox of the sandbox module in folder D, default here, and print its id, port and url
  ac sandbox stop <ID>     stop that sandbox
  ac sandbox list          print every running sandbox
        tasks and sandbox print JSON. Modules come from CENTER_MODULES, ~/.activity-center/modules, an activity-center-modules folder beside the Activity Center, and the Activity Center's modules folder

Every card has: id, mega, agent, kind, title (the end result in one plain sentence),\nquestion (what the person must answer, with a "?"; with nothing to ask, post no card), pr (url),
changed [{text}], left [text], decided [text] (what you chose without them),
proof [{text, url}] where every proof is something you ran.
A card is at most 1 MB: videos, documents, models and tables are file paths, not content.
Names (id, agent, mega) are 1 to 80 characters with no quotes, backticks, line breaks, $, ;, |, &, <, > or \\.
A row belongs to one manager while it is open: two agents never share an --agent name.`
const CARD = `Before you write a card:
1. Name the one thing the person must look at to answer, or that there is none.
2. Pick the kind that shows that thing itself.
3. No kind shows it: ${path.dirname(fileURLToPath(import.meta.url)).split(path.sep).includes('node_modules') ? 'post the closest kind with the missing kind named in left. Building a kind needs the Activity Center run from a git checkout, as its README says.' : `build the kind first, following ${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skill/SKILL.md')}. It stays in plugins/, so every agent uses it from then on.`}
4. Nothing to look at: post a note. A card with a pull request always has something to look at.

{
  "id": "<a short id you make up>", "mega": "<the manager's name>", "agent": "<your row's name>",
  "kind": "${LISTED.join(' | ')}",
  "title": "The settings page has a dark mode switch",
  "question": "Merge the dark mode switch?",
  "action": "Merge",
  "pr": "https://github.com/<owner>/<repo>/pull/<n>",
  "changed": [{ "text": "The switch sits under Email me a receipt" }],
  "left": ["Pick one look"], "decided": ["The page follows the computer's setting at first"],
  "proof": [{ "text": "The settings test turns the page dark", "url": "https://..." }],
  pr: the work's pull request. Leave it out when there is none.
  question is required: the one thing the person must answer, with a "?". With nothing to ask them, post no card.
  action: the one or two word green button that approves the card, such as Merge, Ship it or Post. Left out, it says Yes.
  replaces: the id of the card this one takes over. That card closes, and its thread shows above this one. Left out, a new card takes over the last closed card of its task.
  changed, left, decided, proof: at most 3 items each, each at most 120 characters, in plain words a non-engineer reads.

${LISTED.map(k => `  ${(k + ':').padEnd(14)}${PLUGINS[k].help}`).join('\n')}
}
PANE  = { "app": <port of a running sandbox>, "path": "/orders/<id>?tab=..." }   live app, opened through the sandbox module's enter, on that exact screen
      | { "url": "http://..." } | { "htmlFile": "diagram.html" } | { "image": "http://.../shot.png" }
      A page that is a file, with no app running: a variants card with an "htmlFile" pane for each look, such as before and after.
      "htmlFile", "file" and "video" paths are read from the folder of the card file.
      Show the whole screen at 1440px wide. Never crop or zoom in on one feature.
      Pick the screen where a person sees the difference.`

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
async function setup() {
  const os = await import('node:os')
  const homes = ['.claude', '.agents'].map(d => path.join(os.homedir(), d)).filter(d => fs.existsSync(d))
  if (!homes.length) console.log(`Found no ~/.claude or ~/.agents folder. Put ${path.join(root, 'agent/SKILL.md')} in your agent's instructions.`)
  for (const home of homes) {
    for (const [name, from] of [['activity-center', 'agent'], ...(root.split(path.sep).includes('node_modules') ? [] : [['activity-center-plugin', 'skill']])]) {
      const to = path.join(home, 'skills', name), want = path.join(root, from)
      const old = fs.lstatSync(to, { throwIfNoEntry: false })
      if (old && !old.isSymbolicLink()) { console.log(`${to} is not a link, so it stays as it is`); continue }
      if (old && fs.existsSync(to) && fs.realpathSync(to) === fs.realpathSync(want)) continue
      if (old) fs.unlinkSync(to)
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.symlinkSync(want, to, 'junction')
      console.log(`Your agent has the ${name} skill: ${to}`)
    }
  }
  if (ME !== 'ac') console.log(onPath ? `"ac" on your PATH is another program, ${onPath}. Run this tool as activity-center, or put npm's folder first on your PATH.` : `"ac" is not on your PATH. Run: npm install -g ${root}`)
}
if (cmd === 'setup') await setup()
else if (cmd === 'demo') {
  const { spawnSync } = await import('node:child_process')
  const dir = path.join(path.dirname(path.resolve(process.env.CENTER_FILE || `${process.env.HOME}/.activity-center/center.json`)), 'demo')
  fs.cpSync(path.join(root, 'demo'), dir, { recursive: true })
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) if (spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'post', path.join(dir, f)], { stdio: 'inherit', env: { ...process.env, CENTER_THREAD: '' } }).status) process.exit(1)
} else if (cmd === 'start') {
  const { spawn, spawnSync } = await import('node:child_process')
  const first = !process.env.CENTER_FILE && !fs.existsSync(`${process.env.HOME}/.activity-center`)
  const up = await fetch(API + '/api/state').then(() => true, () => false)
  const ui = await fetch(UI).then(() => true, () => false)
  const at = f => fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.mtimeMs
  if (!(at('node_modules/.bin/vite') && !(at('node_modules/.package-lock.json') < at('package-lock.json'))) && spawnSync('npm', up || ui ? ['install', '--no-audit', '--no-fund', '--silent'] : ['ci', '--silent'], { cwd: root, stdio: 'inherit' }).status !== 0) { console.error('npm install failed in ' + root); process.exit(1) }
  if (!up) { const dir = path.dirname(path.resolve(process.env.CENTER_FILE || `${process.env.HOME}/.activity-center/center.json`)); fs.mkdirSync(dir, { recursive: true }); const log = fs.openSync(path.join(dir, 'server.log'), 'a'); spawn('node', ['server.mjs'], { cwd: root, detached: true, stdio: ['ignore', log, log] }).unref() }
  if (!ui) spawn('npx', ['vite', '--port', new URL(UI).port, '--strictPort'], { cwd: root, detached: true, stdio: 'ignore' }).unref()
  const answers = async u => { for (let i = 0; i < 30; i++) { if (await fetch(u).then(r => r.ok, () => false)) return true; await new Promise(r => setTimeout(r, 500)) } return false }
  if (!(await answers(API + '/api/state'))) { console.error(`The Activity Center server did not start. Run: node ${root}/server.mjs`); process.exit(1) }
  if (!(await answers(UI))) { console.error(`The Activity Center page did not start. Run: npx vite --port ${new URL(UI).port} in ${root}`); process.exit(1) }
  console.log(`Activity Center at ${UI}`)
  if (first) { await setup(); console.log('Now ask your agent: "Show me this on the Activity Center."') }
  if (!ui && process.stdout.isTTY) spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [UI], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
} else if (cmd === 'post') {
  const file = args[0]; if (!file) { console.error('activity-center post <card.json | ->'); process.exit(1) }
  if (file !== '-' && !fs.existsSync(file)) die(`no card file at ${path.resolve(file)}`)
  let card
  try { card = JSON.parse(file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8')) } catch (e) { die(`the card is not valid JSON: ${e.message}`) }
  if (!card || typeof card !== 'object' || Array.isArray(card)) die('the card must be a JSON object')
  const dir = file === '-' ? process.cwd() : path.dirname(path.resolve(file))
  inline(card, dir); if (typeof card.file === 'string') card.file = path.resolve(dir, card.file); for (const r of Object.hasOwn(PLUGINS, card.kind) ? reelsOf(card) : []) if (r && typeof r.file === 'string') r.of[r.key] = path.resolve(dir, r.file)
  const c = await call('/api/cards', { ...card, wakeThread: WAKE_THREAD }); console.log(`posted ${c.id}  ${UI}/#${encodeURIComponent(c.id)}`)
} else if (cmd === 'lane') {
  console.log(JSON.stringify(await call('/api/lanes', { mega: opts.mega, agent: opts.agent, task: opts.task, status: opts.status, line: opts.line, thread: opts.thread, wakeThread: WAKE_THREAD })))
} else if (cmd === 'say') {
  let steps
  try { steps = opts.steps ? JSON.parse(opts.steps) : undefined } catch (e) { die(`--steps is not valid JSON: ${e.message}`) }
  await call('/api/messages', { cardId: opts.card, from: 'agent', text: opts.text, steps, needsYou: !!opts['needs-you'], approved: !!opts.approved, wakeThread: WAKE_THREAD }); console.log('said')
} else if (cmd === 'inbox' || cmd === 'listen') {
  if (!opts.agent && !opts.mega) { console.error(`${ME} ${cmd} --agent A | --mega M`); process.exit(1) }
  const who = Object.entries({ agent: opts.agent, mega: opts.mega }).filter(([, v]) => v)
  const ask = wait => call('/api/inbox?' + new URLSearchParams([...who, ...(WAKE_THREAD ? [['wakeThread', WAKE_THREAD]] : []), ...(wait ? [['wait', wait]] : [])]), {}, cmd === 'listen')
  if (cmd === 'inbox') console.log(JSON.stringify(await ask(Math.min(Number(opts.wait) || 0, 240)), null, 2))
  else {
    const end = why => { console.log('[]'); console.error(`${why} Run it again to keep hearing the person: ${SELF} listen ${who.map(([k, v]) => `--${k} "${v}"`).join(' ')}`); process.exit(0) }
    for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => end('listen was stopped.'))
    const until = Date.now() + LISTEN_MIN * 60e3
    let got = []
    while (!got.length && Date.now() < until) got = await ask(Math.min(240, Math.ceil((until - Date.now()) / 1000)))
    if (!got.length) end(`The person wrote nothing in ${LISTEN_MIN} minutes.`)
    console.log(JSON.stringify(got, null, 2))
  }
} else if (cmd === 'done') {
  console.log(JSON.stringify(await call('/api/done', { agent: opts.agent, card: opts.card })))
} else if (cmd === 'show') {
  const s = await call('/api/state' + (opts.mega ? '?' + new URLSearchParams({ mega: opts.mega }) : ''))
  if (args[0]) { const c = s.cards.find(c => c.id === args[0]); if (!c) { console.error(`no open card ${args[0]}`); process.exit(1) } console.log(JSON.stringify({ ...c, messages: s.messages.filter(m => m.cardId === c.id || c.earlier.some(e => e.id === m.cardId)) }, null, 2)) }
  else { const w = s.cards.filter(c => { const l = s.lanes[c.agent]; return c.status === 'needs-you' && l && l.status !== 'closed' && (!opts.mega || l.mega === opts.mega) }); console.log(`${w.length} waiting on the person`); for (const c of w) console.log(`${c.id}  ${c.agent}  ${c.title}`) }
} else if (cmd === 'tasks' || cmd === 'sandbox') {
  const { loadModules } = await import('../src/modules.mjs')
  const m = await loadModules().catch(e => die(e.message))
  if (cmd === 'sandbox' && ['start', 'stop', 'list'].includes(args[0]) && typeof m.sandbox[args[0]] !== 'function') die(`the sandbox module "${m.sandbox.name}" has no ${args[0]}`)
  const run = cmd === 'tasks' ? () => args[0] ? m.tasks.get(args[0]) : m.tasks.list()
    : args[0] === 'start' ? () => m.sandbox.start({ dir: opts.dir, name: opts.name })
    : args[0] === 'stop' && args[1] ? () => m.sandbox.stop(args[1]).then(() => ({ stopped: args[1] }))
    : args[0] === 'list' ? () => m.sandbox.list()
    : die(`${ME} sandbox start [--dir D] [--name N] | stop <ID> | list`)
  console.log(JSON.stringify(await run().catch(e => die(e.message)), null, 2))
} else if (cmd === 'card') console.log(CARD)
else if (!cmd || cmd === 'help' || cmd === '--help') console.log(HELP)
else { console.error(`unknown command: ${cmd}\n\n${HELP}`); process.exit(1) }
