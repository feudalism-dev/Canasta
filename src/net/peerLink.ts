import Peer, { type DataConnection } from 'peerjs'

/**
 * STUN lets two players find a direct path. PeerJS's built-in TURN relays no longer exist,
 * so players whose networks refuse a direct path need a relay listed in RELAYS.
 */
const STUN: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
]
const RELAYS: RTCIceServer[] = []

const OPEN_MS = 12000
const LINK_MS = 20000

export type LinkFailure = 'no-host' | 'no-answer' | 'blocked' | 'broker' | 'unsupported'

const MESSAGES: Record<LinkFailure, string> = {
  'no-host': 'The host’s lobby isn’t online. Ask the host to close the lobby and host a new one.',
  'no-answer': 'The host’s HUD didn’t answer. Ask the host to close the lobby and host a new one.',
  blocked: 'The host answered, but your two networks blocked a direct connection. Try Play match in browser.',
  broker: 'Couldn’t reach the multiplayer service. Check your connection and try again.',
  unsupported: 'This viewer can’t make multiplayer connections. Try Play match in browser.',
}

export class PeerLinkError extends Error {
  readonly code: LinkFailure
  constructor(code: LinkFailure) {
    super(MESSAGES[code])
    this.name = 'PeerLinkError'
    this.code = code
  }
}

/** Whether trying again straight away could help, for example while the host is still opening the room. */
export function canRetryLink(err: unknown): boolean {
  return !(err instanceof PeerLinkError) || (err.code !== 'blocked' && err.code !== 'unsupported')
}

/** Keep a peer reachable: without this, one dropped socket leaves a waiting host that nobody can join. */
export function keepOnline(peer: Peer) {
  let tries = 0
  peer.on('open', () => {
    tries = 0
  })
  peer.on('disconnected', () => {
    const wait = Math.min(15000, 1000 * 2 ** tries++)
    setTimeout(() => {
      if (peer.destroyed || !peer.disconnected) return
      try {
        peer.reconnect()
      } catch {
        /* destroyed in the meantime */
      }
    }, wait)
  })
}

const lostHost = new Set<() => void>()

/** Called when a guest's working link to the host drops without the guest leaving. */
export function onHostLost(cb: () => void): () => void {
  lostHost.add(cb)
  return () => {
    lostHost.delete(cb)
  }
}

function watchHost(peer: Peer, conn: DataConnection) {
  // destroy() closes links before marking the peer destroyed, so look one tick later.
  conn.on('close', () => {
    setTimeout(() => {
      if (!peer.destroyed) lostHost.forEach((cb) => cb())
    }, 0)
  })
}

/** Create a peer and wait until other players can reach it. */
export async function openPeer(id?: string): Promise<Peer> {
  const options = { config: { iceServers: [...STUN, ...RELAYS], sdpSemantics: 'unified-plan' } }
  const peer = id ? new Peer(id, options) : new Peer(options)
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new PeerLinkError('broker')), OPEN_MS)
      peer.on('open', () => {
        clearTimeout(timer)
        resolve()
      })
      peer.on('error', (err) => {
        clearTimeout(timer)
        if (err.type === 'browser-incompatible') reject(new PeerLinkError('unsupported'))
        else if (err.type === 'unavailable-id') reject(new Error('That lobby is still closing. Wait a few seconds and try again.'))
        else reject(new PeerLinkError('broker'))
      })
    })
  } catch (err) {
    dropPeer(peer)
    throw err
  }
  keepOnline(peer)
  // Tell the other players straight away when this page reloads, and free the room name for the next load.
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => dropPeer(peer), { once: true })
  return peer
}

/** Connect to a host, reporting which step failed. */
export function linkToHost(peer: Peer, hostId: string): Promise<DataConnection> {
  return new Promise((resolve, reject) => {
    const conn = peer.connect(hostId, { reliable: true })
    if (!conn) {
      reject(new PeerLinkError('broker'))
      return
    }
    let done = false
    const finish = (code?: LinkFailure) => {
      if (done) return
      done = true
      clearTimeout(timer)
      peer.off('error', onPeerError)
      if (!code) {
        watchHost(peer, conn)
        resolve(conn)
      } else {
        conn.close()
        reject(new PeerLinkError(code))
      }
    }
    // PeerJS reports a missing host on the peer, not on the connection.
    const onPeerError = (err: { type: string }) => {
      if (err.type === 'peer-unavailable') finish('no-host')
    }
    const timer = setTimeout(
      () => finish(conn.peerConnection?.remoteDescription ? 'blocked' : 'no-answer'),
      LINK_MS,
    )
    peer.on('error', onPeerError)
    conn.on('open', () => finish())
    conn.on('error', () => finish('blocked'))
  })
}

export function dropPeer(peer: Peer) {
  try {
    peer.destroy()
  } catch {
    /* already gone */
  }
}
