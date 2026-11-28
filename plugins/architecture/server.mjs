export const help = `"before": GRAPH, "after": GRAPH
                GRAPH = { "nodes": [{ "id": "web", "label": "Web server", "group": "app", "detail": "what this part is and does, in plain words" }], "edges": [{ "from": "web", "to": "db", "label": "writes" }] }
                The person clicks a node to read its "detail", the steps that point at it, and what it gets from and goes to.
                Use the same node ids in before and after. The Activity Center colors what was added, removed and changed.
                Explain it with ac say --card <id> --steps '[{"text":"one short line","point":"<node id>"}]'.`
export const shown = ['before', 'after']
const text = (v, most) => typeof v === 'string' && v.trim() && v.length <= most
export function check(b) {
  if (!(b.before?.nodes && b.after?.nodes)) return 'an architecture card needs before and after graphs: {nodes:[{id,label}], edges:[{from,to,label?}]}'
  if ([b.before, b.after].some(g => g.nodes.some(n => n.detail !== undefined && !text(n.detail, 1000)))) return 'a node detail is plain text, at most 1000 characters'
}
