export const help = `"videos": [{ "label": "Before", "file": "before.mp4", "pane": { "app": <port of a running sandbox>, "path": "/...", "steps": [{ "click": "<css selector>" }], "try": ["Press Send", "Check one email goes out"] } }, { "label": "After", "file": "after.mp4" }]
                1 to 4 .mp4, .m4v, .mov or .webm files, shown side by side. A screen change is a Before and an After of the same steps on the same record. Each has its own play, timeline, sound and full screen. Record the screen as a real video, at least 24 frames a second. Stills put together are refused. "pane" is optional, and only on a card of at most 2 videos: the live app the video was filmed on, as { app, path } or { url }, so the person can switch the card between the videos and the apps. "steps" clicks the app to the exact spot the video shows. "try" is required with a pane: 1 to 5 short steps telling the person what to click and what to check. A relative path is read from the card file's folder, or from the current folder when the card comes on stdin.`
export const shown = ['videos']
export function check(b) {
  if (!(Array.isArray(b.videos) && b.videos.length >= 1 && b.videos.length <= 4)) return 'a video card needs 1 to 4 videos: [{label, file}]'
  if (b.videos.some(v => v.pane) && b.videos.length > 2) return 'only a card of at most 2 videos can give a video a pane. Drop the panes, or post design looks as a variants card: one live pane behind a picker'
  const labels = new Set()
  for (const v of b.videos) {
    if (!v.label || labels.has(v.label)) return 'every video needs its own label'
    labels.add(v.label)
  }
}
export const reels = c => Array.isArray(c.videos) ? c.videos.map(v => ({ name: `video ${v.label}`, label: v.label, of: v, key: 'file' })) : []
