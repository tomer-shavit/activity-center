import { inner } from './geometry.js'

const found = import.meta.glob('../plugins/*/plugin.jsx', { eager: true })
import.meta.glob('../plugins/*/style.css', { eager: true })
export const PLUGINS = Object.fromEntries(Object.values(found).map(m => [m.default.kind, m.default]))
export const panesOf = (card, view) => PLUGINS[card.kind]?.panes?.(card, view) || [{ key: 'body', ...inner }]
