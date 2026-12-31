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

export function seatedRoster(roster: LobbyRoster[]): LobbyRoster[] {
  return roster.filter((r) => r.seat >= 0)
}

export function canStartMatch(opts: {
  busy: boolean
  peers: LobbyPeer[]
  roster: LobbyRoster[]
}): boolean {
  if (opts.busy) return false
  if (opts.peers.length < 2) return false
  if (!opts.peers.every((p) => p.ready)) return false
  const seated = seatedRoster(opts.roster)
  if (seated.length >= 2 && opts.peers.length < seated.length) return false
  return pendingJoinNames(opts.roster, opts.peers).length === 0
}
