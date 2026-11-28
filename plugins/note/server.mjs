export const help = '"body": "what the person must know"   at most 3 short lines and 300 characters. Put each link on its own line as "Label: url": it shows as a button. Use it only when there is nothing to look at. A card with a pull request is never a note. Never a list of what you did.'
export const shown = ['body']
export function check(b) {
  if (b.pr) return 'a card with a pull request is never a note. Run the card command of the Activity Center and pick the kind that shows the work'
  if (b.body !== undefined && typeof b.body !== 'string') return 'body is plain text'
  const lines = (b.body || '').split('\n').filter(l => l.trim() && !/^(.{1,60}?:?\s+)?https?:\/\/\S+$/.test(l.trim()))
  if (lines.length > 3 || lines.join('').length > 300) return 'a note holds at most 3 short lines and 300 characters, plus links on their own lines. The person does not read long text on the Activity Center. Show the work on a kind they can look at, and keep the note to what they must know'
}
