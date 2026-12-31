export type PeerLeftMessage = { t: 'left'; name: string }

export const PEER_LEAVE_FLUSH_MS = 160

export function peerLeftName(name: unknown): string {
  const text = String(name || '').trim()
  return text || 'A player'
}

export function leftLobbyMessage(name: string): string {
  return `${peerLeftName(name)} has left the game, closing to lobby.`
}

export function announcePeerLeft(opts: {
  name: string
  isHost: boolean
  alreadyLeft: boolean
  broadcast: (msg: PeerLeftMessage) => void
  sendHost: (msg: PeerLeftMessage) => void
  destroy: () => void
}): void {
  if (opts.alreadyLeft) {
    opts.destroy()
    return
  }
  const msg: PeerLeftMessage = { t: 'left', name: peerLeftName(opts.name) }
  try {
    if (opts.isHost) opts.broadcast(msg)
    else opts.sendHost(msg)
  } catch {
    /* the other HUD still sees the closed link */
  }
  globalThis.setTimeout(opts.destroy, PEER_LEAVE_FLUSH_MS)
}
