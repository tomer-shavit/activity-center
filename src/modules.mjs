import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { state } from '../modules/github-tasks.mjs'

const NEEDS = { tasks: ['list', 'get'], sandbox: ['enter'], wake: ['send'] }
const OPTIONAL = ['wake']
const inDir = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.mjs')).sort().map(f => path.join(d, f)) : []
const onlyMine = f => { const st = fs.statSync(f); return (process.getuid ? st.uid === process.getuid() : true) && !(st.mode & 0o022) }
const mineIn = d => {
  if (!fs.existsSync(d)) return []
  if (!onlyMine(d)) { console.error(`skipped the modules in ${d}: the folder must belong to you, and no one else may write to it`); return [] }
  const files = inDir(d), bad = files.filter(f => !onlyMine(f))
  for (const f of bad) console.error(`skipped the module ${f}: it must belong to you, and no one else may write to it`)
  return files.filter(f => !bad.includes(f))
}

export async function loadModules() {
  const slots = {}
  const fill = slot => given => {
    const missing = NEEDS[slot].filter(f => typeof given?.[f] !== 'function')
    if (missing.length) throw new Error(`its ${slot} has no ${missing.join(', ')}`)
    slots[slot] ??= given
  }
  const center = { tasks: fill('tasks'), sandbox: fill('sandbox'), wake: fill('wake') }
  const files = [...(process.env.CENTER_MODULES || '').split(':').filter(Boolean).map(f => path.resolve(f)), ...inDir(`${process.env.HOME}/.activity-center/modules`), ...(fileURLToPath(import.meta.url).split(path.sep).includes('node_modules') ? [] : mineIn(fileURLToPath(new URL('../../activity-center-modules/', import.meta.url)))), ...inDir(fileURLToPath(new URL('../modules/', import.meta.url)))]
  for (const file of files) {
    try { await (await import(pathToFileURL(file).href)).default(center) } catch (e) { throw new Error(`module ${file} failed to load: ${e.message}`) }
  }
  for (const slot in NEEDS) if (!slots[slot] && !OPTIONAL.includes(slot)) throw new Error(`no module fills ${slot}`)
  return { ...slots, tasks: { state, ...slots.tasks } }
}
