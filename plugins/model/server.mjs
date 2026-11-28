import fs from 'node:fs'
import { pipeline } from 'node:stream'

const TYPES = { '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.stl': 'model/stl', '.obj': 'model/obj' }
const typeOf = f => TYPES[(f.match(/\.[^./]+$/)?.[0] || '').toLowerCase()]
const isFile = f => fs.lstatSync(f, { throwIfNoEntry: false })?.isFile()

const outside = f => { try { const g = JSON.parse(fs.readFileSync(f, 'utf8')); return [...(g.buffers || []), ...(g.images || [])].some(x => x.uri && !x.uri.startsWith('data:')) } catch { return true } }

export const help = '"file": "/absolute/path/part.stl"   a .glb, .gltf, .stl or .obj 3D model. The person turns and zooms it on the card.'
export const shown = ['file']
export const files = c => typeof c.file === 'string' ? [{ of: c, key: 'file' }] : []
export function check(b) {
  if (!(typeof b.file === 'string' && b.file.startsWith('/') && typeOf(b.file))) return 'a model card needs file: an absolute path to a .glb, .gltf, .stl or .obj file'
  if (fs.lstatSync(b.file, { throwIfNoEntry: false })?.isSymbolicLink()) return `${b.file} is a symbolic link. Give the path of the file itself`
  if (!isFile(b.file)) return `no file at ${b.file}`
  if (/\.gltf$/i.test(b.file) && outside(b.file)) return 'a .gltf model must hold its data inside the file. Export it as one .glb file'
}
export const routes = {
  GET(card, { res, send }) {
    if (!card || !isFile(card.file)) return send(404, { error: 'no model on that card' })
    res.writeHead(200, { 'content-type': typeOf(card.file), 'content-length': fs.statSync(card.file).size, 'cache-control': 'no-store' })
    pipeline(fs.createReadStream(card.file), res, () => {})
  },
}
