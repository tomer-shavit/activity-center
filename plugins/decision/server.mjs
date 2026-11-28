export const help = `"question": "...", "recommend": "1",
                "options": [{ "label": "1", "title": "...", "notice": "what the person will notice" }, ...]
                An option that approves a message to a person needs "sendsTo": ["Exact Name <name@example.com>", ...], every recipient, with "Cc: " or "Bcc: " before a copied person, and "message": "Subject: ...\\n\\nthe full text". The person confirms both in an "Are you sure?" modal. Send only the "confirmed" message on their pick, only to its sendsTo.`
export const shown = ['options']
export const sends = true
export const reask = 'To ask something new on a decision card, post the card again with its new question and options.'
export function check(b) {
  if (new Set((b.options || []).map(o => o.label)).size !== (b.options || []).length) return 'every option needs its own label'
  if (!(b.options?.length >= 2 && b.question)) return 'a decision card needs a question and at least 2 options'
}
