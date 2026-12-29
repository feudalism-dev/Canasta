/**
 * How a host and its guests reach each other. The relay comes first because nothing blocks it and
 * it needs no firewall permission. A direct connection is the backup for when the relay is down.
 */
import DirectLib from 'peerjs'
import { RelayPeer, type RelayError } from './relayPeer'

export type DataConnection = {
  readonly peer: string
  readonly open: boolean
  on(ev: 'data', fn: (data: unknown) => void): void
  on(ev: 'open' | 'close', fn: () => void): void
  send(data: unknown): void
  close(): void
}

export type Peer = {
  readonly id: string
  readonly destroyed: boolean
  on(ev: 'connection', fn: (conn: DataConnection) => void): void
  connect(to: string): DataConnection
  destroy(): void
}

const LIVE_RELAY = 'wss://myslife.net/parlor/relay'
const LOCAL_RELAY = 'ws://localhost:3020/parlor/relay'

const STUN = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

const OPEN_MS = 12000
const LINK_MS = 15000

export type LinkFailure = 'no-host' | 'no-answer' | 'blocked' | 'service' | 'unsupported'

const MESSAGES: Record<LinkFailure, string> = {
  'no-host': 'The host’s lobby isn’t online. Ask the host to close the lobby and host a new one.',
  'no-answer': 'The host’s HUD didn’t answer. Ask the host to close the lobby and host a new one.',
  blocked: 'The multiplayer server is offline, and your two networks blocked a direct connection. Try again later.',
  service: 'Couldn’t reach the multiplayer server. Check your connection and try again.',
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

function relayUrl(): string {
  return import.meta.env.VITE_RELAY_URL || (import.meta.env.DEV ? LOCAL_RELAY : LIVE_RELAY)
}

function guestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return `guest-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

const newDirect = (id: string) => new DirectLib(id, { config: { iceServers: STUN, sdpSemantics: 'unified-plan' } })

/** Keep a direct host reachable: one dropped socket would otherwise leave a room nobody can join. */
function keepOnline(lib: DirectLib) {
  let tries = 0
  lib.on('open', () => {
    tries = 0
  })
  lib.on('disconnected', () => {
    setTimeout(() => {
      if (!lib.destroyed && lib.disconnected) lib.reconnect()
    }, Math.min(15000, 1000 * 2 ** tries++))
  })
}

class DirectPeer implements Peer {
  readonly id: string
  readonly lib: DirectLib
  constructor(id: string) {
    this.id = id
    this.lib = newDirect(id)
    keepOnline(this.lib)
  }
  get destroyed() {
    return this.lib.destroyed
  }
  on(_ev: 'connection', fn: (conn: DataConnection) => void) {
    this.lib.on('connection', (conn) => fn(conn as unknown as DataConnection))
  }
  connect(to: string) {
    return this.lib.connect(to, { reliable: true }) as unknown as DataConnection
  }
  destroy() {
    this.lib.destroy()
  }
}

/** A host listens both ways, so a guest who can't reach the relay can still get in. */
class HostPeer implements Peer {
  readonly id: string
  destroyed = false
  private ways: Peer[]
  constructor(id: string, ways: Peer[]) {
    this.id = id
    this.ways = ways
  }
  on(ev: 'connection', fn: (conn: DataConnection) => void) {
    this.ways.forEach((w) => w.on(ev, fn))
  }
  connect(to: string) {
    return this.ways[0]!.connect(to)
  }
  destroy() {
    this.destroyed = true
    this.ways.forEach((w) => w.destroy())
  }
}

const relayReady = (peer: RelayPeer) =>
  new Promise<void>((resolve, reject) => {
    peer.on('open', resolve)
    peer.on('error', (err) => {
      if (err.type === 'taken') reject(new Error('That lobby is still closing. Wait a few seconds and try again.'))
      else if (err.type === 'network') reject(new PeerLinkError('service'))
    })
  })

const directReady = (peer: DirectPeer) =>
  new Promise<void>((resolve, reject) => {
    peer.lib.on('open', () => resolve())
    peer.lib.on('error', (err) =>
      reject(new PeerLinkError(err.type === 'browser-incompatible' ? 'unsupported' : 'service')),
    )
  })

function inTime(work: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new PeerLinkError('service')), OPEN_MS)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

const relayDown = (err: unknown) => err instanceof PeerLinkError && err.code === 'service'

async function openHost(id: string): Promise<Peer> {
  const relay = new RelayPeer(id, relayUrl())
  const direct = new DirectPeer(id)
  const host = new HostPeer(id, [relay, direct])
  const backup = directReady(direct)
  backup.catch(() => {})
  try {
    // With the relay down, the room opens on the direct side and the relay keeps retrying behind it.
    await inTime(
      relayReady(relay).catch((err) => {
        if (!relayDown(err)) throw err
        return backup
      }),
    )
    return host
  } catch (err) {
    host.destroy()
    throw err
  }
}

async function openGuest(): Promise<Peer> {
  const id = guestId()
  const relay = new RelayPeer(id, relayUrl())
  try {
    await inTime(relayReady(relay))
    return relay
  } catch (err) {
    relay.destroy()
    if (!relayDown(err)) throw err
  }
  const direct = new DirectPeer(id)
  try {
    await inTime(directReady(direct))
    return direct
  } catch (err) {
    direct.destroy()
    throw err
  }
}

/** Open a room under a fixed name, or join as a guest, and wait until other players can reach us. */
export async function openPeer(id?: string): Promise<Peer> {
  if (typeof WebSocket === 'undefined') throw new PeerLinkError('unsupported')
  const peer = id ? await openHost(id) : await openGuest()
  // Tell the other players straight away when this page reloads, and free the room name for the next load.
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => dropPeer(peer), { once: true })
  return peer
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
  // PeerJS closes links before marking the peer destroyed, so look one tick later.
  conn.on('close', () => {
    setTimeout(() => {
      if (!peer.destroyed) lostHost.forEach((cb) => cb())
    }, 0)
  })
}

/** Connect to a host, reporting which step failed. */
export function linkToHost(peer: Peer, hostId: string): Promise<DataConnection> {
  return new Promise((resolve, reject) => {
    const conn = peer.connect(hostId)
    if (!conn) {
      reject(new PeerLinkError('service'))
      return
    }
    let done = false
    let detach = () => {}
    const finish = (code?: LinkFailure) => {
      if (done) return
      done = true
      clearTimeout(timer)
      detach()
      if (!code) {
        watchHost(peer, conn)
        resolve(conn)
      } else {
        conn.close()
        reject(new PeerLinkError(code))
      }
    }
    let answered = () => false
    if (peer instanceof RelayPeer) {
      const onError = (err: RelayError) => {
        if (err.type === 'no-host' && err.peer === hostId) finish('no-host')
      }
      peer.on('error', onError)
      detach = () => peer.off('error', onError)
    } else if (peer instanceof DirectPeer) {
      const direct = conn as unknown as ReturnType<DirectLib['connect']>
      const onError = (err: { type: string }) => {
        if (err.type === 'peer-unavailable') finish('no-host')
      }
      peer.lib.on('error', onError)
      detach = () => peer.lib.off('error', onError)
      direct.on('error', () => finish('blocked'))
      answered = () => Boolean(direct.peerConnection?.remoteDescription)
    }
    const timer = setTimeout(() => finish(answered() ? 'blocked' : 'no-answer'), LINK_MS)
    conn.on('open', () => finish())
  })
}

export function dropPeer(peer: Peer) {
  try {
    peer.destroy()
  } catch {
    /* already gone */
  }
}
