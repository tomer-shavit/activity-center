import fs from 'node:fs'

const DIR = new URL('../plugins/', import.meta.url)
const kinds = fs.readdirSync(DIR, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(new URL(`${d.name}/plugin.jsx`, DIR))).map(d => d.name).sort()
export const PLUGINS = Object.fromEntries(await Promise.all(kinds.map(async k => [k, fs.existsSync(new URL(`${k}/server.mjs`, DIR)) ? await import(new URL(`${k}/server.mjs`, DIR)) : {}])))
export const LISTED = kinds.filter(k => typeof PLUGINS[k].help === 'string')
export const filesOf = c => PLUGINS[c.kind]?.files?.(c) || []
export const reelsOf = c => (PLUGINS[c.kind]?.reels?.(c) || []).map(r => r && { ...r, file: r.of[r.key], pane: r.of.pane })
