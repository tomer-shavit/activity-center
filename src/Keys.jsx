import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { undoStroke, unfocusLook } from './canvas.js'

const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const plain = e => !e.metaKey && !e.ctrlKey && !e.altKey
const typing = e => e.isComposing || !!e.target.isContentEditable || !!e.target.closest?.('input, textarea, select')

let open = false
const subs = new Set()
export const setShortcutsOpen = v => { open = v; subs.forEach(f => f()) }
export const useShortcutsOpen = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => open)

const SHORTCUTS = [
  { id: 'approve', keys: ['Y'], aria: 'Y', label: 'Approve the card' },
  { id: 'next', keys: ['K', 'N'], aria: 'K N', label: 'Next card' },
  { id: 'back', keys: ['J', 'T'], aria: 'J T', label: 'Previous card' },
  { id: 'cards', keys: ['←', '→'], aria: 'ArrowLeft ArrowRight', label: 'In full screen, at the first or last look, previous or next card' },
  { id: 'full', keys: ['F'], aria: 'F', label: 'Full screen. With two panes, the one with the blue ring' },
  { id: 'other', keys: ['O'], aria: 'O', label: 'Move the blue ring to the other pane' },
  { id: 'details', keys: ['I'], aria: 'I', label: 'Details' },
  { id: 'mode', keys: ['A'], aria: 'A', label: 'Video or app' },
  { id: 'side', keys: ['B'], aria: 'B', label: 'Before or after' },
  { id: 'looks', keys: ['1', '9'], aria: '1 2 3 4 5 6 7 8 9', label: 'Show look or pick option 1 to 9' },
  { id: 'look', keys: ['←', '→'], aria: 'ArrowLeft ArrowRight', label: 'Previous or next look' },
  { id: 'today', keys: ['0'], aria: '0', label: 'Show today' },
  { id: 'play', keys: ['Space'], aria: 'Space', label: 'Play or pause' },
  { id: 'fast', keys: ['Space'], aria: 'Space', label: 'Hold to play at 2x' },
  { id: 'sound', keys: ['M'], aria: 'M', label: 'Sound on or off' },
  { id: 'steps', keys: ['[', ']'], aria: '[ ]', label: 'Step in the side panel' },
  { id: 'step', keys: ['↑', '↓'], aria: 'ArrowUp ArrowDown', label: 'Step through a timeline you clicked' },
  { id: 'reply', keys: ['R'], aria: 'R', label: 'Write a reply' },
  { id: 'to', keys: ['Tab'], aria: 'Tab', label: 'In a note or reply, send to the sub-agent or the main agent' },
  { id: 'panel', keys: ['S'], aria: 'S', label: 'Open or close the panel. On a card, opening it starts a reply' },
  { id: 'list', keys: ['L'], aria: 'L', label: 'All work' },
  { id: 'tabs', keys: ['W'], aria: 'W', label: 'Waiting or all work' },
  { id: 'select', keys: ['V'], aria: 'V', label: 'Use the app' },
  { id: 'note', keys: ['P'], aria: 'P', label: 'Pin a note' },
  { id: 'draw', keys: ['D'], aria: 'D', label: 'Draw' },
  { id: 'eraser', keys: ['E'], aria: 'E', label: 'Erase' },
  { id: 'undo', keys: [MAC ? '⌘' : 'Ctrl', 'Z'], aria: MAC ? 'Meta+Z' : 'Control+Z', label: 'Undo drawing', when: e => (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === 'z', run: undoStroke },
  { id: 'leave', keys: ['Esc'], aria: 'Escape', label: 'Leave the card', when: e => e.key === 'Escape', run: unfocusLook },
  { id: 'hints', keys: ['Ctrl'], aria: 'Control', label: 'Hold to see every key' },
  { id: 'help', keys: ['?'], aria: 'Shift+?', label: 'Shortcuts', when: e => plain(e) && e.key === '?', run: () => setShortcutsOpen(true) },
]
const byId = Object.fromEntries(SHORTCUTS.map(s => [s.id, s]))
export const keysOf = id => byId[id].keys
export const ariaOf = id => byId[id].aria

export function Tip({ label, keys = [], side = 'below' }) {
  return <span className={`tip tip-${side}`} aria-hidden="true">{label}{keys.map(k => <kbd key={k}>{k}</kbd>)}</span>
}

export function Shortcuts() {
  const shown = useShortcutsOpen()
  const [mounted, setMounted] = useState(false)
  const box = useRef(null)
  useEffect(() => { if (shown) setMounted(true) }, [shown])
  useEffect(() => {
    if (!shown) return
    const back = document.activeElement
    const trap = e => {
      e.stopPropagation()
      if (e.type !== 'keydown') return
      if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); setShortcutsOpen(false) }
      if (e.key === 'Tab') { e.preventDefault(); box.current?.querySelector('button')?.focus() }
    }
    addEventListener('keydown', trap, true); addEventListener('keyup', trap, true)
    return () => { removeEventListener('keydown', trap, true); removeEventListener('keyup', trap, true); back?.focus?.() }
  }, [shown])
  useEffect(() => {
    const key = e => {
      if (typing(e)) return
      const s = SHORTCUTS.find(s => s.when?.(e))
      if (!s) return
      e.preventDefault()
      s.run()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  if (!mounted) return null
  const close = () => setShortcutsOpen(false)
  return createPortal(
    <div className={`shortcuts-back ${shown ? '' : 'leaving'}`} onClick={e => e.target === e.currentTarget && close()} onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}
      onAnimationEnd={e => !shown && e.target === e.currentTarget && setMounted(false)}>
      <div ref={box} className="shortcuts" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <h2 id="shortcuts-title">Shortcuts</h2>
        <button className="side-close" onClick={close} aria-label="Close" autoFocus>×</button>
        {SHORTCUTS.map(s => <div key={s.id} className="shortcut"><span>{s.label}</span><span className="shortcut-keys">{s.keys.map(k => <kbd key={k}>{k}</kbd>)}</span></div>)}
      </div>
    </div>,
    document.fullscreenElement || document.body,
  )
}
