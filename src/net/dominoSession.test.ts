import { afterEach, describe, expect, it, vi } from 'vitest'
import { dominoBotMove } from '../core/dominoes/bot'
import { dominoConfig } from '../core/dominoes/variants'
import { AWAY_MS, buildDominoSession, startDominoSolo } from './dominoSession'
import type { DataConnection, Peer } from './peerLink'

type Handler = (arg?: unknown) => void

class Fake {
  handlers = new Map<string, Handler[]>()
  on(ev: string, fn: Handler) {
    this.handlers.set(ev, [...(this.handlers.get(ev) ?? []), fn])
  }
  emit(ev: string, arg?: unknown) {
    for (const fn of this.handlers.get(ev) ?? []) fn(arg)
  }
}

class FakePeer extends Fake {
  id: string
  constructor(id: string) {
    super()
    this.id = id
  }
  destroy() {}
}

class FakeConn extends Fake {
  open = true
  other!: FakeConn
  peer: string
  constructor(peer: string) {
    super()
    this.peer = peer
  }
  send(msg: unknown) {
    this.other.emit('data', JSON.parse(JSON.stringify(msg)))
  }
  close() {
    if (!this.open) return
    this.open = false
    this.emit('close')
    this.other.close()
  }
}

const hostPeer = () => new FakePeer('host')

function host(peer: FakePeer) {
  return buildDominoSession(peer as unknown as Peer, 'ABCD', true, 'Ann', undefined, { avatarUid: 'AAA', seat: 0, config: dominoConfig('draw') })
}

function join(peer: FakePeer, id: string) {
  const atHost = new FakeConn(id)
  const atGuest = new FakeConn('host')
  atHost.other = atGuest
  atGuest.other = atHost
  peer.emit('connection', atHost)
  const guest = buildDominoSession(new FakePeer(id) as unknown as Peer, 'ABCD', false, 'Bob', atGuest as unknown as DataConnection, {
    avatarUid: 'bbb',
    seat: 2,
  })
  return { guest, conn: atGuest }
}

const table = [
  { seat: 0, name: 'Ann', uid: 'aaa', joined: true },
  { seat: 2, name: 'Bob', uid: 'bbb', joined: true },
]

afterEach(() => {
  vi.useRealTimers()
})

describe('domino sessions', () => {
  it('shares settings, hides hands, and enforces turns', () => {
    vi.useFakeTimers()
    const peer = hostPeer()
    const h = host(peer)
    const { guest } = join(peer, 'guest')
    h.configure({ variant: 'fives', goal: 250 }, 0)
    expect(guest.config).toEqual({ variant: 'fives', goal: 250 })
    h.startMatch(table)
    expect(guest.localId).toBe('u-bbb')
    expect(guest.state!.players[1]!.hand.every((t) => t.sides.length === 2)).toBe(true)
    expect(guest.state!.players[0]!.hand.every((t) => t.sides.length === 0)).toBe(true)

    const turn = h.state!.players[h.state!.current]!.id === h.localId ? { on: h, off: guest } : { on: guest, off: h }
    turn.off.submit({ t: 'draw' })
    expect(turn.off.error).toBe('It isn’t your turn.')
    const before = h.state!.line.length
    turn.on.submit(dominoBotMove(h.state!))
    expect(h.state!.line.length).toBe(before + 1)
    expect(guest.state!.line.length).toBe(before + 1)
    h.destroy()
  })

  it('lets a bot cover for a player who drops, and gives the seat back', () => {
    vi.useFakeTimers()
    const peer = hostPeer()
    const h = host(peer)
    const { conn } = join(peer, 'guest')
    h.startMatch(table)
    conn.close()
    vi.advanceTimersByTime(AWAY_MS - 1000)
    expect(h.state!.players[1]!.isBot).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(h.state!.players[1]!.isBot).toBe(true)
    const { guest } = join(peer, 'guest2')
    expect(h.state!.players[1]!.isBot).toBe(false)
    expect(guest.state!.players[1]!.hand[0]!.sides).toHaveLength(2)
    h.destroy()
  })

  it('plays bots on its own in solo', () => {
    vi.useFakeTimers()
    const solo = startDominoSolo('Ann', 4, dominoConfig('block'))
    for (let i = 0; i < 400 && solo.state!.phase === 'play'; i++) {
      const s = solo.state!
      if (s.players[s.current]!.id === 'you') solo.submit(dominoBotMove(s))
      else vi.advanceTimersByTime(1600)
    }
    expect(solo.state!.phase).not.toBe('play')
    solo.destroy()
  })
})
