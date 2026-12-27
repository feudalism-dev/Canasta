import { describe, expect, it } from 'vitest'
import { DECK_COMPOSITION } from './types'
import {
  advanceTimedPhase,
  anteForRound,
  applyBet,
  applyReveal,
  applyTurn,
  buildDeck,
  createLobby,
  evaluateShowdown,
  fillBots,
  handSum,
  joinRoom,
  shortestStackCap,
  shuffleDeck,
  splitPot,
  startMatch,
  type EngineState,
  type Rng,
} from './gameEngine'

function seqRng(values: number[]): Rng {
  let i = 0
  return () => {
    const v = values[i % values.length]!
    i += 1
    return v
  }
}

/** Deterministic RNG that is "random enough" for shuffle/deal. */
function mulberry32(seed: number): Rng {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function lobby2(): EngineState {
  let s = createLobby('r1', 'u0', 'Alice')
  const j = joinRoom(s, 'u1', 'Bob')
  if (!j.ok) throw new Error(j.error)
  s = j.state
  return s
}

function intoReveal(seed = 7): EngineState {
  const started = startMatch(lobby2(), mulberry32(seed), 1000)
  if (!started.ok) throw new Error(started.error)
  const adv = advanceTimedPhase(started.state, mulberry32(seed), 3000)
  if (!adv.ok) throw new Error(adv.error)
  return adv.state
}

function revealAll(state: EngineState, now = 4000): EngineState {
  let cur = state
  for (const p of cur.players) {
    const res = applyReveal(cur, p.uuid, p.hand[0]!.id, now)
    if (!res.ok) throw new Error(res.error)
    cur = res.state
  }
  return cur
}

function checkAround(state: EngineState, now = 5000): EngineState {
  let cur = state
  let guard = 0
  while ((cur.phase === 'BETTING_1' || cur.phase === 'BETTING_2') && guard < 20) {
    const seat = cur.activeSeat
    const p = cur.players.find((x) => x.seatIndex === seat)
    if (!p) break
    const type = p.currentBet < cur.tableHighBet ? 'CALL' : 'CHECK'
    const res = applyBet(cur, p.uuid, type, undefined, now)
    if (!res.ok) throw new Error(`${res.error} phase=${cur.phase} seat=${seat}`)
    cur = res.state
    guard += 1
  }
  return cur
}

describe('35-card deck', () => {
  it('matches DECK_COMPOSITION and totals 35 unique ids', () => {
    const deck = buildDeck()
    expect(deck).toHaveLength(35)
    expect(new Set(deck.map((c) => c.id)).size).toBe(35)
    const counts: Record<number, number> = {}
    for (const c of deck) counts[c.value] = (counts[c.value] ?? 0) + 1
    for (const [rank, n] of Object.entries(DECK_COMPOSITION)) {
      expect(counts[Number(rank)]).toBe(n)
    }
    expect(Object.values(DECK_COMPOSITION).reduce((a, b) => a + b, 0)).toBe(35)
  })

  it('Fisher-Yates shuffle preserves composition', () => {
    const shuffled = shuffleDeck(buildDeck(), mulberry32(99))
    expect(shuffled).toHaveLength(35)
    const counts: Record<number, number> = {}
    for (const c of shuffled) counts[c.value] = (counts[c.value] ?? 0) + 1
    expect(counts[-1]).toBe(7)
    expect(counts[7]).toBe(1)
  })
})

describe('ante and deal', () => {
  it('antes 1 chip, rolls limit 5-12, deals 3 hidden cards each', () => {
    const started = startMatch(lobby2(), mulberry32(3), 0)
    expect(started.ok).toBe(true)
    if (!started.ok) return
    const s = started.state
    expect(s.phase).toBe('ANTE_AND_ROLL')
    expect(s.roundNumber).toBe(1)
    expect(s.currentAnte).toBe(1)
    expect(s.targetLimit).toBeGreaterThanOrEqual(5)
    expect(s.targetLimit).toBeLessThanOrEqual(12)
    expect(s.pot).toBe(2)
    for (const p of s.players) {
      expect(p.chips).toBe(29)
      expect(p.currentBet).toBe(1)
      expect(p.hand).toHaveLength(3)
      expect(p.hand.every((c) => !c.isPublic)).toBe(true)
    }
    expect(s.deck).toHaveLength(35 - 6)
    expect(s.deckRemaining).toBe(29)
  })

  it('raises ante every 10 completed rounds', () => {
    expect(anteForRound(1)).toBe(1)
    expect(anteForRound(10)).toBe(1)
    expect(anteForRound(11)).toBe(2)
    expect(anteForRound(21)).toBe(3)
  })
})

describe('choose reveal then betting', () => {
  it('stays in CHOOSE_REVEAL until every live player flips one card', () => {
    let s = intoReveal()
    expect(s.phase).toBe('CHOOSE_REVEAL')
    const a = applyReveal(s, 'u0', s.players[0]!.hand[1]!.id, 10)
    expect(a.ok).toBe(true)
    if (!a.ok) return
    s = a.state
    expect(s.phase).toBe('CHOOSE_REVEAL')
    expect(s.players[0]!.hand.filter((c) => c.isPublic)).toHaveLength(1)
    const b = applyReveal(s, 'u1', s.players[1]!.hand[0]!.id, 11)
    expect(b.ok).toBe(true)
    if (!b.ok) return
    expect(b.state.phase).toBe('BETTING_1')
  })
})

describe('shortest-stack betting cap', () => {
  it('caps any raise at the shortest active stack (chips + currentBet)', () => {
    let s = revealAll(intoReveal(11))
    expect(s.phase).toBe('BETTING_1')
    // Force stacks: Alice 30 total, Bob 8 total after ante already paid.
    const alice = s.players.find((p) => p.uuid === 'u0')!
    const bob = s.players.find((p) => p.uuid === 'u1')!
    alice.chips = 29
    alice.currentBet = 1
    bob.chips = 7
    bob.currentBet = 1
    s.tableHighBet = 1
    s.shortestStackCap = shortestStackCap(s)
    expect(s.shortestStackCap).toBe(8)

    const actor = s.players.find((p) => p.seatIndex === s.activeSeat)!
    const tooHigh = applyBet(s, actor.uuid, 'RAISE', 9, 20)
    expect(tooHigh.ok).toBe(false)

    const okRaise = applyBet(s, actor.uuid, 'RAISE', 8, 20)
    expect(okRaise.ok).toBe(true)
    if (!okRaise.ok) return
    expect(okRaise.state.tableHighBet).toBe(8)
    const raiser = okRaise.state.players.find((p) => p.uuid === actor.uuid)!
    expect(raiser.currentBet).toBe(8)
  })

  it('lets a short stack call all-in below the high bet', () => {
    let s = revealAll(intoReveal(12))
    const alice = s.players.find((p) => p.uuid === 'u0')!
    const bob = s.players.find((p) => p.uuid === 'u1')!
    alice.chips = 29
    alice.currentBet = 1
    bob.chips = 4
    bob.currentBet = 1
    s.tableHighBet = 1
    s.activeSeat = alice.seatIndex
    const raised = applyBet(s, 'u0', 'RAISE', 5, 30)
    expect(raised.ok).toBe(true)
    if (!raised.ok) return
    s = raised.state
    expect(s.activeSeat).toBe(bob.seatIndex)
    const called = applyBet(s, 'u1', 'CALL', undefined, 31)
    expect(called.ok).toBe(true)
    if (!called.ok) return
    const bobAfter = called.state.players.find((p) => p.uuid === 'u1')!
    expect(bobAfter.chips).toBe(0)
    expect(bobAfter.currentBet).toBe(5)
  })
})

describe('round-robin hit/stay', () => {
  it('gives each player only one card per pass, not consecutive hits', () => {
    let s = checkAround(revealAll(intoReveal(21)))
    expect(s.phase).toBe('HIT_STAY')
    const firstSeat = s.activeSeat
    const first = s.players.find((p) => p.seatIndex === firstSeat)!
    const hit1 = applyTurn(s, first.uuid, 'HIT', 40)
    expect(hit1.ok).toBe(true)
    if (!hit1.ok) return
    s = hit1.state
    expect(s.phase).toBe('HIT_STAY')
    expect(s.activeSeat).not.toBe(firstSeat)
    const second = s.players.find((p) => p.seatIndex === s.activeSeat)!
    const hit2 = applyTurn(s, second.uuid, 'HIT', 41)
    expect(hit2.ok).toBe(true)
    if (!hit2.ok) return
    s = hit2.state
    expect(s.activeSeat).toBe(firstSeat)
    expect(s.players.find((p) => p.uuid === first.uuid)!.hand).toHaveLength(4)
    expect(s.players.find((p) => p.uuid === second.uuid)!.hand).toHaveLength(4)
    expect(s.players.find((p) => p.uuid === first.uuid)!.hand[3]!.isPublic).toBe(true)
  })

  it('skips a player who stayed on later passes', () => {
    let s = checkAround(revealAll(intoReveal(22)))
    const firstSeat = s.activeSeat!
    const first = s.players.find((p) => p.seatIndex === firstSeat)!
    const stayed = applyTurn(s, first.uuid, 'STAY', 50)
    expect(stayed.ok).toBe(true)
    if (!stayed.ok) return
    s = stayed.state
    const other = s.players.find((p) => p.seatIndex === s.activeSeat)!
    const hit = applyTurn(s, other.uuid, 'HIT', 51)
    expect(hit.ok).toBe(true)
    if (!hit.ok) return
    s = hit.state
    // First stayed, so the hitter is the only remaining actor and may act again.
    expect(s.activeSeat).toBe(other.seatIndex)
    const stay2 = applyTurn(s, other.uuid, 'STAY', 52)
    expect(stay2.ok).toBe(true)
    if (!stay2.ok) return
    expect(stay2.state.phase).toBe('BETTING_2')
  })
})

describe('showdown tiebreakers', () => {
  it('non-bust beats bust even if the bust is closer in absolute value', () => {
    const players = [
      fakePlayer(0, [5, 4], false),
      fakePlayer(1, [7, 7], false),
    ]
    const ev = evaluateShowdown(players, 10)
    expect(ev.winners.map((w) => w.seatIndex)).toEqual([0])
  })

  it('among non-bust, highest sum wins', () => {
    const players = [fakePlayer(0, [4, 3], false), fakePlayer(1, [5, 4], false)]
    const ev = evaluateShowdown(players, 10)
    expect(ev.winners.map((w) => w.seatIndex)).toEqual([1])
  })

  it('tie on sum: more cards wins', () => {
    const players = [fakePlayer(0, [5, 4], false), fakePlayer(1, [3, 3, 3], false)]
    const ev = evaluateShowdown(players, 10)
    expect(handSum(players[0]!.hand)).toBe(9)
    expect(handSum(players[1]!.hand)).toBe(9)
    expect(ev.winners.map((w) => w.seatIndex)).toEqual([1])
  })

  it('tie on sum and length chops the pot, odd chip clockwise from firstPlayerSeat', () => {
    const players = [fakePlayer(0, [4, 4], false), fakePlayer(1, [5, 3], false)]
    const ev = evaluateShowdown(players, 10)
    expect(ev.winners).toHaveLength(2)
    const awards = splitPot(11, ev.winners, 1)
    const bySeat = Object.fromEntries(awards.map((a) => [a.seatIndex, a.amount]))
    expect(bySeat[1]).toBe(6)
    expect(bySeat[0]).toBe(5)
  })

  it('all-bust remaining players chop', () => {
    const players = [
      fakePlayer(0, [7, 7], false),
      fakePlayer(1, [6, 6], false),
      fakePlayer(2, [5, 1], true),
    ]
    const ev = evaluateShowdown(players, 9)
    expect(ev.reason).toMatch(/All bust/)
    expect(ev.winners.map((w) => w.seatIndex).sort()).toEqual([0, 1])
    const awards = splitPot(5, ev.winners, 0)
    const total = awards.reduce((s, a) => s + a.amount, 0)
    expect(total).toBe(5)
    const bySeat = Object.fromEntries(awards.map((a) => [a.seatIndex, a.amount]))
    expect(bySeat[0]).toBe(3)
    expect(bySeat[1]).toBe(2)
  })

  it('folded players never win a chop', () => {
    const players = [fakePlayer(0, [7, 7], false), fakePlayer(1, [6, 6], true)]
    const ev = evaluateShowdown(players, 8)
    expect(ev.winners.map((w) => w.seatIndex)).toEqual([0])
  })
})

describe('fold to one', () => {
  it('awards the pot without showdown when everyone else folds', () => {
    let s = revealAll(intoReveal(5))
    const actor = s.players.find((p) => p.seatIndex === s.activeSeat)!
    const folded = applyBet(s, actor.uuid, 'FOLD', undefined, 60)
    expect(folded.ok).toBe(true)
    if (!folded.ok) return
    s = folded.state
    expect(s.phase).toBe('ROUND_END')
    expect(s.lastWinners).toHaveLength(1)
    const winner = s.players.find((p) => p.seatIndex === s.lastWinners[0]!.seatIndex)!
    expect(winner.chips).toBe(31)
  })
})

describe('lobby', () => {
  it('fills bot seats up to the requested count', () => {
    const filled = fillBots(lobby2(), 4)
    expect(filled.ok).toBe(true)
    if (!filled.ok) return
    expect(filled.state.players).toHaveLength(4)
    expect(filled.state.players.filter((p) => p.isBot)).toHaveLength(2)
  })
})

function fakePlayer(seat: number, values: number[], folded: boolean) {
  return {
    seatIndex: seat,
    uuid: `u${seat}`,
    displayName: `P${seat}`,
    chips: 20,
    currentBet: 1,
    hand: values.map((value, i) => ({ id: `s${seat}_${i}`, value, isPublic: true })),
    hasRevealedInitial: true,
    folded,
    stayed: true,
    eliminated: false,
    connected: true,
    actedThisBettingRound: true,
    isBot: false,
  }
}

void seqRng
