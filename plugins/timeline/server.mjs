export const help = `"events": [{ "id": "e1", "at": "2026-11-19T11:48:45.217Z", "who": "Dana", "what": "Assigned the order to Sam", "detail": "what happened and how you know", "tone": "bad", "proof": [{ "text": "request 4f2a answered 200", "url": "..." }] }], "timeZone": "Asia/Jerusalem"
                What happened and in what order: 1 to 200 events from at most 6 different "who". The person clicks an event to read it. A message they send carries the event that is open.
                "at" is the exact time with its zone. "tone" is "bad" for the problem, "warn" for worth a look, "ok" for as expected, or left out. "timeZone" is the zone the times show in, the zone of the person's browser when left out.
                Explain it with ac say --card <id> --steps '[{"text":"one short line","point":"<event id>"}]'.`
export const shown = ['events', 'timeZone']
const TONES = ['bad', 'warn', 'ok']
const text = (v, most) => typeof v === 'string' && v.trim() && v.length <= most
const zoned = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return typeof z === 'string' } catch { return false } }
export function check(b) {
  if (!(Array.isArray(b.events) && b.events.length >= 1 && b.events.length <= 200)) return 'a timeline card needs 1 to 200 events: [{id, at, who, what}]'
  if (b.timeZone !== undefined && !zoned(b.timeZone)) return 'timeZone must be a zone name like Europe/Paris'
  const ids = new Set()
  for (const e of b.events) {
    if (!(e && typeof e === 'object' && text(e.id, 60)) || ids.has(e.id)) return 'every event needs its own id'
    ids.add(e.id)
    if (!(typeof e.at === 'string' && /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(e.at) && !Number.isNaN(Date.parse(e.at)))) return `event ${e.id}: at is the exact time with its zone, like 2026-11-19T11:48:45.217Z`
    if (!text(e.who, 40)) return `event ${e.id}: who is the person or system that acted, at most 40 characters`
    if (!text(e.what, 120)) return `event ${e.id}: what is one plain line, at most 120 characters`
    if (e.detail !== undefined && !text(e.detail, 1000)) return `event ${e.id}: detail is plain text, at most 1000 characters`
    if (e.tone !== undefined && !TONES.includes(e.tone)) return `event ${e.id}: tone is one of ${TONES.join(', ')}, or left out`
    if (e.proof !== undefined && !(Array.isArray(e.proof) && e.proof.length <= 5 && e.proof.every(p => p && typeof p === 'object' && text(p.text, 200) && (p.url === undefined || /^https?:\/\//.test(p.url))))) return `event ${e.id}: proof is at most 5 items, each {text, url?}, text at most 200 characters`
  }
  if (new Set(b.events.map(e => e.who)).size > 6) return 'a timeline card shows at most 6 different who. Group the rest under one name'
}
