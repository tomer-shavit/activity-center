import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const FILE = path.join(path.dirname(path.resolve(process.env.CENTER_FILE || `${process.env.HOME}/.activity-center/center.json`)), 'sandboxes.json')
const read = () => fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : []
const write = all => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(all, null, 2)); fs.renameSync(FILE + '.tmp', FILE) }
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })
const on = (port, host) => new Promise(r => { const s = net.connect(port, host); s.on('connect', () => { s.destroy(); r(true) }); s.on('error', () => r(false)) })
const answers = async port => await on(port, '127.0.0.1') || await on(port, '::1')
const kill = (pid, signal) => { try { process.kill(-pid, signal) } catch (e) { if (e.code !== 'ESRCH') throw e } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const shown = ({ pid, ...s }) => s
const live = async () => { const all = []; for (const s of read()) if (alive(s.pid) && await answers(s.port)) all.push(s); return all }

export default center => center.sandbox({
  name: 'local',
  async start({ dir = process.cwd(), name } = {}) {
    const cmd = process.env.CENTER_SANDBOX_CMD
    if (!cmd) throw new Error('set CENTER_SANDBOX_CMD to the command that serves your app on $PORT')
    const all = await live()
    const id = name || randomUUID().slice(0, 8)
    if (all.some(s => s.id === id)) throw new Error(`a sandbox named ${id} is already running`)
    const port = await freePort()
    const child = spawn(cmd, { cwd: path.resolve(dir), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } })
    let exited = null
    child.on('exit', (code, signal) => { exited = signal || `code ${code}` })
    child.on('error', e => { exited = e.message })
    for (const end = Date.now() + 60e3; !(await answers(port)); await sleep(250)) {
      if (exited !== null) throw new Error(`CENTER_SANDBOX_CMD ended with ${exited} before port ${port} answered`)
      if (Date.now() > end) { kill(child.pid, 'SIGKILL'); throw new Error(`CENTER_SANDBOX_CMD did not answer on port ${port} within 60 seconds`) }
    }
    child.unref()
    const s = { id, port, url: `http://localhost:${port}`, dir: path.resolve(dir), pid: child.pid }
    write([...await live(), s])
    return shown(s)
  },
  async stop(id) {
    const s = (await live()).find(s => s.id === id)
    if (!s) throw new Error(`no sandbox ${id}`)
    kill(s.pid, 'SIGTERM')
    for (const end = Date.now() + 5e3; alive(s.pid) && Date.now() < end;) await sleep(100)
    kill(s.pid, 'SIGKILL')
    write(read().filter(x => x.id !== id))
  },
  list: async () => (await live()).map(shown),
  enter: ({ path }) => path,
})
