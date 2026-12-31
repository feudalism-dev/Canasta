import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createRelay, type Relay } from '../../relay/server.mjs'
import type { Occupant } from '../core/tableSeating'
import { createBattleFleetPeerHost, joinBattleFleetPeerRoom } from './battlefleetPeerSession'
import { createCodeMasterPeerHost, joinCodeMasterPeerRoom } from './codemasterPeerSession'
import { createGreedyHost, joinGreedyRoom } from './greedySession'
import { createHitStayPeerHost, joinHitStayPeerRoom } from './hitstayPeerSession'
import { createIchiPeerHost, joinIchiPeerRoom } from './ichiPeerSession'
import { createPeerHost, joinPeerRoom } from './peerSession'
import { createPhaseItPeerHost, joinPhaseItPeerRoom } from './phaseitPeerSession'
import { createRowShamBoPeerHost, joinRowShamBoPeerRoom } from './rowshamboPeerSession'
import { createRummyPeerHost, joinRummyPeerRoom } from './rummyPeerSession'
import { createSkippoPeerHost, joinSkippoPeerRoom } from './skippoPeerSession'
import { createTrickPeerHost, joinTrickPeerRoom } from './trickPeerSession'
import { createWarfrontPeerHost, joinWarfrontPeerRoom } from './warfrontPeerSession'
import { createYotsyPeerHost, joinYotsyPeerRoom } from './yotsyPeerSession'

vi.mock('peerjs', () => import('./fakeDirect'))

const ANN = 'aaaaaaaa-0000-0000-0000-000000000001'
const BOB = 'bbbbbbbb-0000-0000-0000-000000000002'
const table: Occupant[] = [
  { seat: 0, name: 'Ann', uid: ANN, joined: true },
  { seat: 1, name: 'Bob', uid: BOB, joined: true },
]
const host = { roomCode: 'ROOM', avatarUid: ANN, seat: 0 }
const guest = { avatarUid: BOB, seat: 1 }

type Session = {
  state: unknown
  seats: { name: string; ready: boolean }[]
  setReady: (ready: boolean) => void
  startMatch: (occupants: Occupant[]) => void
  destroy: () => void
}

const games: [string, () => Promise<Session>, () => Promise<Session>][] = [
  ['Canasta', () => createPeerHost('Ann', host), () => joinPeerRoom('ROOM', 'Bob', guest)],
  ['Rummy', () => createRummyPeerHost('Ann', host), () => joinRummyPeerRoom('ROOM', 'Bob', guest)],
  ['Trick', () => createTrickPeerHost('Ann', host), () => joinTrickPeerRoom('ROOM', 'Bob', guest)],
  ['Ichi', () => createIchiPeerHost('Ann', host), () => joinIchiPeerRoom('ROOM', 'Bob', guest)],
  ['Skippo', () => createSkippoPeerHost('Ann', host), () => joinSkippoPeerRoom('ROOM', 'Bob', guest)],
  ['Phase It', () => createPhaseItPeerHost('Ann', host), () => joinPhaseItPeerRoom('ROOM', 'Bob', guest)],
  ['Yotsy', () => createYotsyPeerHost('Ann', host), () => joinYotsyPeerRoom('ROOM', 'Bob', guest)],
  ['Row! Sham! Bo!', () => createRowShamBoPeerHost('Ann', host), () => joinRowShamBoPeerRoom('ROOM', 'Bob', guest)],
  ['Battle Fleet', () => createBattleFleetPeerHost('Ann', host), () => joinBattleFleetPeerRoom('ROOM', 'Bob', guest)],
  ['Warfront', () => createWarfrontPeerHost('Ann', host), () => joinWarfrontPeerRoom('ROOM', 'Bob', guest)],
  ['Hit, Stay', () => createHitStayPeerHost('Ann', host), () => joinHitStayPeerRoom('ROOM', 'Bob', guest)],
  ['Code Master', () => createCodeMasterPeerHost('Ann', host), () => joinCodeMasterPeerRoom('ROOM', 'Bob', guest)],
  ['Greedy', () => createGreedyHost('ROOM', 'Ann', host), () => joinGreedyRoom('ROOM', 'Bob', guest)],
]

let relay: Relay

beforeAll(async () => {
  relay = createRelay()
  vi.stubEnv('VITE_RELAY_URL', `ws://localhost:${await relay.listen()}/parlor/relay`)
  vi.stubGlobal('window', Object.assign(Object.create(globalThis), { addEventListener: () => {}, setTimeout, clearTimeout }))
})
afterAll(async () => {
  await relay.close()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('every multiplayer game over the relay', () => {
  it.each(games)('%s: a guest joins, gets ready and receives the match', async (_name, create, join) => {
    const until = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 10 })
    const a = await create()
    const b = await join()
    try {
      await until(() => expect(b.seats.map((s) => s.name)).toEqual(['Ann', 'Bob']))
      a.setReady(true)
      b.setReady(true)
      await until(() => expect(a.seats.every((s) => s.ready)).toBe(true))
      // A dropped connection just before the start must not leave the guest behind.
      relay.dropAll()
      a.startMatch(table)
      expect(a.state).toBeTruthy()
      await until(() => expect(b.state).toBeTruthy())
    } finally {
      b.destroy()
      a.destroy()
    }
  })
})
