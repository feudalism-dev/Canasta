import { describe, expect, it } from 'vitest'
import { applyTrickMove, legalPlays } from '../core/trick/rules'
import { createTrickMatch } from '../core/trick/state'
import type { TrickState } from '../core/trick/types'
import { finishedTrick } from './trickPace'

function forcePlay(state: TrickState): TrickState {
  let next = state
  if (next.phase === 'pass') {
    for (const p of [...next.players]) {
      if (next.passed[next.players.indexOf(p)]) continue
      const who = next.players.find((x) => x.id === p.id)!
      const passed = applyTrickMove(next, { t: 'pass', cardIds: who.hand.slice(0, 3).map((c) => c.id) })
      if (!passed.ok) throw new Error(passed.error)
      next = passed.state
    }
    return forcePlay(next)
  }
  if (next.phase === 'bid') {
    const amount = next.config.variant === 'rooster' ? 70 : 1
    const move =
      next.config.variant === 'euchre' || (next.config.variant === 'rooster' && next.bidAmount > 0)
        ? ({ t: 'passBid' } as const)
        : ({ t: 'bid', amount } as const)
    const res = applyTrickMove(next, move)
    if (!res.ok) throw new Error(res.error)
    return forcePlay(res.state)
  }
  if (next.phase === 'nest') {
    const n = next.config.variant === 'euchre' ? 1 : 5
    const who = next.players[next.current]!
    const res = applyTrickMove(next, { t: 'nestDiscard', cardIds: who.hand.slice(0, n).map((c) => c.id) })
    if (!res.ok) throw new Error(res.error)
    return forcePlay(res.state)
  }
  if (next.phase === 'trump') {
    const suit = next.config.variant === 'rooster' ? 'C' : next.nest[0]?.suit === 'H' ? 'D' : 'H'
    const res = applyTrickMove(next, { t: 'nameTrump', suit })
    if (!res.ok) throw new Error(res.error)
    return forcePlay(res.state)
  }
  return next
}

function playOneTrick(state: TrickState): { beforeLast: TrickState; after: TrickState } {
  let cur = forcePlay(state)
  let beforeLast = cur
  for (let i = 0; i < 6; i++) {
    const legal = legalPlays(cur, cur.current)
    beforeLast = cur
    const res = applyTrickMove(cur, { t: 'play', cardId: legal[0]!.id })
    if (!res.ok) throw new Error(res.error)
    cur = res.state
    if (cur.trick.length === 0 && beforeLast.trick.length > 0) return { beforeLast, after: cur }
  }
  throw new Error('trick did not finish')
}

describe('finishedTrick', () => {
  it('rebuilds a rooster trick the rules already cleared', () => {
    const start = createTrickMatch(['You', 'Brass', 'Velvet', 'Lamp'], [false, true, true, true], 'rooster', 7)
    const { beforeLast, after } = playOneTrick(start)
    const done = finishedTrick(beforeLast, after)
    expect(done?.cards).toHaveLength(4)
    expect(done?.cards.map((c) => c.card.id)).toContain(done?.cards[3]?.card.id)
    expect(after.trick).toHaveLength(0)
    expect(done?.note).toBe(after.lastTrickNote)
    expect(done?.winnerSeat).toBe(after.players[after.trickLeader]?.seat)
  })

  it('rebuilds a hearts trick', () => {
    const start = createTrickMatch(['You', 'Brass', 'Velvet', 'Lamp'], [false, false, false, false], 'hearts', 11)
    const { beforeLast, after } = playOneTrick(start)
    expect(finishedTrick(beforeLast, after)?.cards).toHaveLength(4)
  })
})
