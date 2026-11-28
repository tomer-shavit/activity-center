export const help = `"round": 1, "options": [{ "label": "1", "video": "a.mp4", "pane": { "app": <port of a running sandbox>, "path": "/...", "try": ["Click the plus", "Check a new chip appears"] }, "note": "chips" }, ...]
                2 to 4 looks. The person sees one big look at a time, switches with the 1, 2, 3 buttons or keys, and presses Pick this one.
                "video" is a short recording of that look, at least 24 frames a second, read like a video card's file. With a video, "pane" is the
                live app it was filmed on and needs "try", so the person can switch between the video and the app. Without a video, "pane" is any PANE.`
export const shown = ['options', 'today']
export function check(b) {
  if (!(b.options?.length >= 2 && b.options.length <= 4)) return 'a variants card needs 2 to 4 options'
  for (const o of b.options) if (!o.pane && o.video === undefined) return `option ${o.label}: give it a video file, its live pane, or both`
}
export const reels = c => Array.isArray(c.options) ? c.options.map(o => o?.video === undefined ? null : { name: `option ${o.label}`, label: o.label, of: o, key: 'video' }) : []
