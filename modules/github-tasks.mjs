import { execFile } from 'node:child_process'

const gh = (...args) => new Promise((r, j) => execFile('gh', args, { timeout: 20000 }, (e, out, err) => e ? j(new Error(String(err || e.message).trim())) : r(out)))
const shape = ({ number, ...t }) => ({ id: String(number), ...t })

export const state = url => gh('pr', 'view', '--json', 'state', '-q', '.state', '--', url).then(s => s.trim(), () => null)

export default center => center.tasks({
  name: 'github',
  list: async () => JSON.parse(await gh('issue', 'list', '--limit', '200', '--json', 'number,title,url,state')).map(shape),
  get: async id => shape(JSON.parse(await gh('issue', 'view', String(id), '--json', 'number,title,url,state,body'))),
  state,
})
