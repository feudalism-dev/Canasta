import { describe, expect, it } from 'vitest'
import { applyTrickMove, legalPlays } from './rules'
import { createTrickMatch } from './state'
import type { TrickMove, TrickState } from './types'

function move(state: TrickState, m: TrickMove): TrickState {
  const res = applyTrickMove(state, m)
  if (!res.ok) throw new Error(res.error)
  return res.state
}

function toPlay(seed: number, amount: 1 | 2): TrickState {
  let s = createTrickMatch(['A', 'B', 'C', 'D'], [false, false, false, false], 'euchre', seed)
  s = move(s, { t: 'bid', amount })
  return move(s, { t: 'nestDiscard', cardIds: [s.players[s.current]!.hand[0]!.id] })
}

function playCard(s: TrickState): TrickState {
  return move(s, { t: 'play', cardId: legalPlays(s, s.current)[0]!.id })
}

describe('Euchre trick flow', () => {
  it('gives the next lead to whoever won the trick', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = toPlay(seed, 1)
      for (let i = 0; i < 4; i++) s = playCard(s)
      expect(s.current).toBe(s.trickLeader)
    }
  })

  it('finishes and scores a hand played alone', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = toPlay(seed, 2)
      for (let i = 0; i < 15 && s.phase === 'play'; i++) s = playCard(s)
      expect(s.phase).toBe('roundEnd')
      expect(s.lastHandScores).toHaveLength(4)
    }
  })
})
