/**
 * One player's connection to the parlor relay. Traffic goes through the relay instead of straight
 * to the other player, so there is nothing for a router or firewall to block.
 */

type Listener = (arg: never) => void

class Emitter {
  private fns = new Map<string, Set<Listener>>()
  protected add(ev: string, fn: Listener) {
    const set = this.fns.get(ev) ?? new Set<Listener>()
    set.add(fn)
    this.fns.set(ev, set)
  }
  protected remove(ev: string, fn: Listener) {
    this.fns.get(ev)?.delete(fn)
  }
  protected emit(ev: string, arg?: unknown) {
    for (const fn of [...(this.fns.get(ev) ?? [])]) (fn as (arg: unknown) => void)(arg)
  }
}

export type RelayError = { type: 'taken' | 'network' | 'no-host'; peer?: string }

/** A link between the host and one guest. */
export class RelayConnection extends Emitter {
  open = false
  readonly peer: string
  private owner: RelayPeer
  constructor(owner: RelayPeer, peer: string) {
    super()
    this.owner = owner
    this.peer = peer
  }
  on(ev: 'data', fn: (data: unknown) => void): void
  on(ev: 'open' | 'close', fn: () => void): void
  on(ev: string, fn: Listener) {
    this.add(ev, fn)
  }
  send(data: unknown) {
    if (this.open) this.owner.post({ t: 'msg', to: this.peer, d: data })
  }
  close() {
    if (this.owner.forget(this)) this.owner.post({ t: 'unlink', to: this.peer })
    this.ended()
  }
  /** @internal */
  opened() {
    if (this.open) return
    this.open = true
    this.emit('open')
  }
  /** @internal */
  received(data: unknown) {
    this.emit('data', data)
  }
  /** @internal */
  ended() {
    if (!this.open) return
    this.open = false
    this.emit('close')
  }
}

type Frame = { t: string; n?: number; from?: string; d?: unknown; key?: string; got?: number; why?: string }

/** How long a dropped player's place is held. Matches the relay. */
const GRACE_MS = 30000
/** The relay sends something at least every 20 seconds. */
const SILENCE_MS = 45000
const CONNECT_MS = 6000

export class RelayPeer extends Emitter {
  readonly id: string
  destroyed = false
  private url: string
  private ws: WebSocket | null = null
  private key = ''
  private live = false
  private sent = 0
  private got = 0
  private queue: { n: number; text: string }[] = []
  private links = new Map<string, RelayConnection>()
  private tries = 0
  private born = Date.now()
  private droppedAt = 0
  private retry: ReturnType<typeof setTimeout> | undefined
  private watch: ReturnType<typeof setTimeout> | undefined
  private expiry: ReturnType<typeof setTimeout> | undefined

  constructor(id: string, url: string) {
    super()
    this.id = id
    this.url = url
    this.dial()
  }

  on(ev: 'open', fn: () => void): void
  on(ev: 'connection', fn: (conn: RelayConnection) => void): void
  on(ev: 'error', fn: (err: RelayError) => void): void
  on(ev: string, fn: Listener) {
    this.add(ev, fn)
  }

  off(ev: 'error', fn: (err: RelayError) => void) {
    this.remove(ev, fn as Listener)
  }

  connect(to: string): RelayConnection {
    const conn = new RelayConnection(this, to)
    this.links.get(to)?.close()
    this.links.set(to, conn)
    this.post({ t: 'link', to })
    return conn
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    clearTimeout(this.retry)
    clearTimeout(this.watch)
    clearTimeout(this.expiry)
    const ws = this.ws
    this.ws = null
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"bye"}')
      ws.close(1000)
    }
    this.closeLinks()
  }

  /** @internal Queue a frame until the relay confirms it. */
  post(frame: object) {
    if (this.destroyed) return
    const n = ++this.sent
    const text = JSON.stringify({ ...frame, n })
    this.queue.push({ n, text })
    if (this.live) this.ws?.send(text)
  }

  /** @internal */
  forget(conn: RelayConnection): boolean {
    if (this.links.get(conn.peer) !== conn) return false
    this.links.delete(conn.peer)
    return true
  }

  private closeLinks() {
    const open = [...this.links.values()]
    this.links.clear()
    open.forEach((c) => c.ended())
  }

  /** The relay no longer holds our place, so every link is gone. */
  private reset() {
    this.key = ''
    this.sent = 0
    this.got = 0
    this.queue = []
    this.closeLinks()
  }

  private dial() {
    if (this.destroyed) return
    const ws = new WebSocket(this.url)
    this.ws = ws
    this.live = false
    const slow = setTimeout(() => this.lost(ws), CONNECT_MS)
    ws.onopen = () => {
      ws.send(
        JSON.stringify(
          this.key ? { t: 'resume', id: this.id, key: this.key, got: this.got } : { t: 'open', id: this.id },
        ),
      )
    }
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return
      this.listen(ws)
      const m = JSON.parse(String(ev.data)) as Frame
      if (!this.live) {
        if (m.t === 'opened' || m.t === 'resumed' || m.t === 'refused') clearTimeout(slow)
        this.greet(ws, m)
      } else this.receive(ws, m)
    }
    const ended = () => {
      clearTimeout(slow)
      this.lost(ws)
    }
    ws.onclose = ended
    // Some browsers report a refused connection only as an error.
    ws.onerror = ended
  }

  private greet(ws: WebSocket, m: Frame) {
    if (m.t === 'refused') {
      if (m.why === 'gone') this.reset()
      else this.emit('error', { type: m.why === 'taken' ? 'taken' : 'network' } satisfies RelayError)
      this.lost(ws)
      return
    }
    if (m.t !== 'opened' && m.t !== 'resumed') return
    clearTimeout(this.expiry)
    this.expiry = undefined
    this.droppedAt = 0
    this.tries = 0
    this.live = true
    if (m.t === 'opened') this.key = m.key ?? ''
    else this.confirm(m.got ?? 0)
    for (const f of this.queue) ws.send(f.text)
    if (m.t === 'opened') this.emit('open')
  }

  private confirm(n: number) {
    while (this.queue.length && this.queue[0]!.n <= n) this.queue.shift()
  }

  private receive(ws: WebSocket, m: Frame) {
    if (m.t === 'ack') return this.confirm(m.n ?? 0)
    if (m.n == null) return
    if (m.n === this.got + 1) {
      this.got = m.n
      this.handle(m)
    }
    if (this.ws === ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'ack', n: this.got }))
  }

  private handle(m: Frame) {
    const from = m.from ?? ''
    const conn = this.links.get(from)
    if (m.t === 'linked') {
      if (conn && this.forget(conn)) conn.ended()
      const next = new RelayConnection(this, from)
      this.links.set(from, next)
      this.emit('connection', next)
      next.opened()
    } else if (m.t === 'link-ok') conn?.opened()
    else if (m.t === 'msg') conn?.received(m.d)
    else if (m.t === 'unlink') {
      // A link still being opened is newer than the one this refers to.
      if (conn?.open && this.forget(conn)) conn.ended()
    } else if (m.t === 'no-host') {
      if (conn && !conn.open) this.forget(conn)
      this.emit('error', { type: 'no-host', peer: from } satisfies RelayError)
    }
  }

  /** Reconnect if the relay goes quiet: a dead connection doesn't always report itself. */
  private listen(ws: WebSocket) {
    clearTimeout(this.watch)
    this.watch = setTimeout(() => this.lost(ws), SILENCE_MS)
  }

  private lost(ws: WebSocket) {
    if (this.ws !== ws) return
    this.ws = null
    this.live = false
    clearTimeout(this.watch)
    // 1000 would tell the relay we are leaving for good.
    if (ws.readyState <= WebSocket.OPEN) ws.close(4000)
    if (this.destroyed) return
    if (!this.droppedAt && this.key) {
      this.droppedAt = Date.now()
      this.expiry = setTimeout(() => {
        this.reset()
        // An attempt to resume the old place may be under way; start afresh instead.
        if (this.ws) this.lost(this.ws)
      }, GRACE_MS)
    }
    // One quick failure can be a blip. After that, let the caller try another way.
    if (!this.key && (this.tries > 0 || Date.now() - this.born > 4000)) {
      this.emit('error', { type: 'network' } satisfies RelayError)
    }
    if (this.destroyed) return
    this.retry = setTimeout(() => this.dial(), Math.min(5000, 400 * 2 ** this.tries++))
  }
}
