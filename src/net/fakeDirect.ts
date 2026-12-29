/** Test stand-in for PeerJS: direct links inside one process, so tests never touch the real service. */
type Fn = (arg?: unknown) => void

class Bus {
  private fns = new Map<string, Fn[]>()
  on(ev: string, fn: Fn) {
    this.fns.set(ev, [...(this.fns.get(ev) ?? []), fn])
  }
  off(ev: string, fn: Fn) {
    this.fns.set(ev, (this.fns.get(ev) ?? []).filter((f) => f !== fn))
  }
  emit(ev: string, arg?: unknown) {
    for (const fn of this.fns.get(ev) ?? []) fn(arg)
  }
}

class FakeConn extends Bus {
  open = false
  other: FakeConn | null = null
  peerConnection = { remoteDescription: null as unknown }
  readonly peer: string
  constructor(peer: string) {
    super()
    this.peer = peer
  }
  send(data: unknown) {
    const text = JSON.stringify(data)
    queueMicrotask(() => this.other?.emit('data', JSON.parse(text)))
  }
  close() {
    if (!this.open) return
    this.open = false
    this.emit('close')
    this.other?.close()
  }
}

export const directNet = { peers: new Map<string, FakeDirect>(), dials: 0, walled: false }

export default class FakeDirect extends Bus {
  destroyed = false
  disconnected = false
  readonly id: string
  private conns: FakeConn[] = []
  constructor(id: string) {
    super()
    this.id = id
    setTimeout(() => {
      if (this.destroyed) return
      directNet.peers.set(id, this)
      this.emit('open')
    }, 0)
  }
  reconnect() {}
  connect(to: string) {
    directNet.dials++
    const mine = new FakeConn(to)
    this.conns.push(mine)
    setTimeout(() => {
      const host = directNet.peers.get(to)
      if (!host) return this.emit('error', { type: 'peer-unavailable' })
      if (directNet.walled) return mine.emit('error', { type: 'negotiation-failed' })
      const theirs = new FakeConn(this.id)
      host.conns.push(theirs)
      mine.other = theirs
      theirs.other = mine
      host.emit('connection', theirs)
      for (const c of [theirs, mine]) {
        c.open = true
        c.emit('open')
      }
    }, 0)
    return mine
  }
  destroy() {
    this.conns.forEach((c) => c.close())
    this.destroyed = true
    if (directNet.peers.get(this.id) === this) directNet.peers.delete(this.id)
  }
}
