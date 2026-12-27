import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type Peer from 'peerjs'
import type { DataConnection } from 'peerjs'
import { hitStayMpRoster } from '../core/hitstay/roster'
import { buildSession } from './hitstayPeerSession'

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

function pair() {
  const hostPeer = new FakePeer('host')
  const host = buildSession(hostPeer as unknown as Peer, 'ABCD', true, 'Ann', undefined, {
    roomCode: 'ABCD',
    avatarUid: 'AAA',
    seat: 1,
    playerCount: 2,
  })
  const atHost = new FakeConn('guest')
  const atGuest = new FakeConn('host')
  atHost.other = atGuest
  atGuest.other = atHost
  hostPeer.emit('connection', atHost)
  const guest = buildSession(new FakePeer('guest') as unknown as Peer, 'ABCD', false, 'Bob', atGuest as unknown as DataConnection, {
    roomCode: 'ABCD',
    avatarUid: 'bbb',
    seat: 3,
  })
  return { host, guest }
}

describe('hitStayMpRoster', () => {
  it('keeps physical seats and fills bots up to the chosen count', () => {
    const r = hitStayMpRoster(
      [
        { seat: 1, name: 'A', uid: 'a', joined: true },
        { seat: 3, name: 'B', uid: 'b', joined: true },
      ],
      3,
    )
    expect(r.map((s) => [s.seatIndex, s.isBot])).toEqual([
      [0, true],
      [1, false],
      [3, false],
    ])
  })

  it('never drops seated humans', () => {
    const humans = [0, 1, 2].map((seat) => ({ seat, name: `P${seat}`, uid: `u${seat}` }))
    expect(hitStayMpRoster(humans, 2)).toHaveLength(3)
  })
})

describe('hitstay peer session', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('syncs lobby settings and plays a match with hidden pocket cards', () => {
    const { host, guest } = pair()
    expect(guest.seats).toHaveLength(2)
    host.setPlayerCount(3)
    host.setExtraBot(true)
    expect(guest.playerCount).toBe(3)
    expect(guest.extraBot).toBe(true)
    guest.setReady(true)
    expect(host.seats.find((s) => !s.isHost)?.ready).toBe(true)

    host.startMatch([
      { seat: 1, name: 'Ann', uid: 'aaa', joined: true },
      { seat: 3, name: 'Bob', uid: 'bbb', joined: true },
    ])
    expect(guest.state?.players.map((p) => p.seatIndex)).toEqual([0, 1, 3, 4])
    expect(guest.state?.youSeat).toBe(3)
    expect(host.state?.youSeat).toBe(1)
    const hostOnGuest = guest.state!.players.find((p) => p.seatIndex === 1)!
    expect(hostOnGuest.hand.every((c) => c.value === null)).toBe(true)

    vi.advanceTimersByTime(2000)
    expect(guest.state?.phase).toBe('CHOOSE_REVEAL')
    const mine = guest.state!.players.find((p) => p.uuid === guest.localUuid)!
    expect(guest.submit({ type: 'reveal', cardId: mine.hand[0]!.id }).ok).toBe(true)
    const hostMine = host.state!.players.find((p) => p.uuid === host.localUuid)!
    expect(host.submit({ type: 'reveal', cardId: hostMine.hand[0]!.id }).ok).toBe(true)
    expect(guest.state?.phase).toBe('BETTING_1')

    host.destroy()
    expect(guest.error).toMatch(/Lost connection/)
    guest.destroy()
  })
})
