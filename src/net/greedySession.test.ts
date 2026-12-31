import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Peer } from './peerLink'
import type { DataConnection } from './peerLink'
import { DEFAULT_GREEDY } from '../core/greedy/engine'
import { buildGreedySession, startGreedySolo } from './greedySession'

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
  const host = buildGreedySession(hostPeer as unknown as Peer, 'ABCD', true, 'Ann', undefined, {
    avatarUid: 'AAA',
    seat: 0,
  })
  const atHost = new FakeConn('guest')
  const atGuest = new FakeConn('host')
  atHost.other = atGuest
  atGuest.other = atHost
  hostPeer.emit('connection', atHost)
  const guest = buildGreedySession(
    new FakePeer('guest') as unknown as Peer,
    'ABCD',
    false,
    'Bob',
    atGuest as unknown as DataConnection,
    { avatarUid: 'bbb', seat: 2 },
  )
  return { host, guest }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('greedy sessions', () => {
  it('syncs lobby settings and enforces turns', () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { host, guest } = pair()
    expect(guest.seats).toHaveLength(2)
    host.configure({ ...DEFAULT_GREEDY, target: 7000 }, 1)
    expect(guest.config.target).toBe(7000)
    expect(guest.bots).toBe(1)
    guest.setReady(true)
    expect(host.seats[1]!.ready).toBe(true)

    host.startMatch([
      { seat: 0, name: 'Ann', uid: 'aaa', joined: true },
      { seat: 2, name: 'Bob', uid: 'bbb', joined: true },
    ])
    expect(guest.state!.players.map((p) => p.name)).toEqual(['Ann', 'Brass', 'Bob'])
    expect(guest.localId).toBe('u-bbb')

    guest.submit({ t: 'roll' })
    expect(guest.error).toBe('Not your turn.')
    expect(host.state!.phase).toBe('ready')

    host.submit({ t: 'roll' })
    host.submit({ t: 'best' })
    host.submit({ t: 'bank' })
    expect(guest.state!.players[0]!.score).toBe(8000)
    expect(guest.state!.current).toBe(1)

    vi.advanceTimersByTime(20000)
    expect(host.state!.current).toBe(2)
    guest.submit({ t: 'roll' })
    expect(host.state!.phase).toBe('pick')
    expect(guest.error).toBeNull()
    host.destroy()
  })

  it('tells the other player when someone leaves the match', () => {
    vi.useFakeTimers()
    const { host, guest } = pair()
    host.startMatch([
      { seat: 0, name: 'Ann', uid: 'aaa', joined: true },
      { seat: 2, name: 'Bob', uid: 'bbb', joined: true },
    ])
    guest.leave()
    expect(host.abandonedBy).toBe('Bob')
    vi.advanceTimersByTime(200)
    expect(host.abandonedBy).toBe('Bob')
  })

  it('clears a bust and hands the turn to the bot', () => {
    vi.useFakeTimers()
    const rolls = [0.2, 0.2, 0.4, 0.4, 0.55, 0.9]
    let i = 0
    vi.spyOn(Math, 'random').mockImplementation(() => rolls[i++ % 6]!)
    const solo = startGreedySolo('Ann', 3, DEFAULT_GREEDY)
    expect(solo.state!.players).toHaveLength(3)
    solo.submit({ t: 'roll' })
    expect(solo.state!.phase).toBe('bust')
    vi.advanceTimersByTime(2500)
    expect(solo.state!.current).toBe(1)
    solo.destroy()
  })
})
