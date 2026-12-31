export type LobbyPeer = {
  name: string
  ready: boolean
  avatarUid?: string
  seat?: number
}

export type LobbyRoster = {
  seat: number
  uid: string
  name: string
  joined: boolean
}

export function peerForRoster(row: LobbyRoster, peers: LobbyPeer[]): LobbyPeer | undefined {
  const uid = (row.uid || '').toLowerCase()
  const name = (row.name || '').trim().toLowerCase()
  if (uid) {
    const byUid = peers.find((p) => (p.avatarUid || '').toLowerCase() === uid)
    if (byUid) return byUid
  }
  if (row.seat >= 0) {
    const bySeat = peers.find((p) => p.seat === row.seat)
    if (bySeat) return bySeat
  }
  if (name) return peers.find((p) => p.name.trim().toLowerCase() === name)
  return undefined
}

export function pendingJoinNames(roster: LobbyRoster[], peers: LobbyPeer[]): string[] {
  return roster
    .filter((r) => r.seat >= 0 && !r.joined && !peerForRoster(r, peers))
    .map((r) => r.name)
}

export function startBlockReason(opts: { busy: boolean; peers: LobbyPeer[] }): string {
  if (opts.busy) return 'Wait a moment…'
  if (opts.peers.length < 2) return 'Waiting for another player to connect.'
  const waiting = opts.peers.filter((p) => !p.ready).map((p) => p.name)
  if (waiting.length) return `Waiting for ${waiting.join(', ')} to get ready.`
  return ''
}

export function canStartMatch(opts: { busy: boolean; peers: LobbyPeer[] }): boolean {
  return startBlockReason(opts) === ''
}
