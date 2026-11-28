export const CARD_STATES = ['needs-you', 'agent-working', 'approved', 'fyi']
const CARD_MOVES = {
  post: (from, to) => CARD_STATES.includes(to) && (from !== null || to === 'needs-you') ? to : null,
  wrote: () => 'agent-working',
  ask: () => 'needs-you',
  approve: () => 'approved',
  erase: (from, to) => from === 'agent-working' && CARD_STATES.includes(to) ? to : null,
}
export const cardMove = (from, event, to) => CARD_MOVES[event](from, to)

export const LANE_STATES = ['working', 'needs-you', 'done', 'stuck', 'closed']
const LANE_MOVES = {
  touch: from => from === 'closed' ? 'working' : from,
  set: (from, asks, to) => LANE_STATES.includes(to) && (to !== 'needs-you' || asks) ? to : null,
  follow: (from, asks) => asks ? 'needs-you' : 'working',
  release: (from, asks) => from === 'needs-you' && !asks ? 'working' : from,
  close: () => 'closed',
}
export const laneMove = (from, event, asks, to) => LANE_MOVES[event](from, asks, to)

const reachedAgent = m => !!(m.readAt || m.agentReadAt || m.megaReadAt || m.wake?.thread)
export const wakeOf = m => !m.wake ? null : m.wake.error ? 'failed' : m.wake.sentAt ? 'sent' : m.wake.thread ? 'sending' : null
const MESSAGE_MOVES = {
  workerReads: m => !m.agentReadAt,
  managerReads: (m, solo) => !m.agentReadAt && !m.megaReadAt && !(m.wake?.to === 'agent' && m.wake.sentAt && !solo),
  wake: m => !m.agentReadAt && !m.megaReadAt && !m.wake,
  wakeWorker: m => !m.agentReadAt && !!m.megaReadAt && m.wake?.to !== 'agent',
  erase: m => !reachedAgent(m),
}
export const messageCan = (m, event, solo) => MESSAGE_MOVES[event](m, solo)
export const delivery = m => m.agentReadAt ? 'agent-has-it'
  : m.wake?.to === 'agent' ? (m.wake.error ? 'agent-wake-failed' : m.wake.sentAt ? 'agent-woken' : 'waiting')
  : m.megaReadAt ? 'manager-has-it'
  : m.wake?.error ? 'manager-wake-failed' : m.wake?.sentAt ? 'manager-woken' : 'waiting'
