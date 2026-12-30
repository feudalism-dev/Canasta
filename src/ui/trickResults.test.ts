import { describe, expect, it } from 'vitest'
import { pickTrickBotMove } from '../ai/trickBot'
import { applyTrickMove } from '../core/trick/rules'
import { createTrickMatch, dealNextTrickRound } from '../core/trick/state'
import type { TrickState, TrickVariant } from '../core/trick/types'
import { finishedTrick } from './trickPace'
import { handResult, matchResult } from './trickResults'

function step(s: TrickState): TrickState {
  const move = pickTrickBotMove(s)
  if (!move) throw new Error(`no move in ${s.phase}`)
  const res = applyTrickMove(s, move)
  if (!res.ok) throw new Error(res.error)
  return res.state
}

function match(variant: TrickVariant, seed: number, onStep: (prev: TrickState, next: TrickState) => void): TrickState {
  let s = createTrickMatch(['A', 'B', 'C', 'D'], [true, true, true, true], variant, seed)
  if (variant === 'spades') s.config.playTo = 100
  for (let i = 0; i < 20000 && s.phase !== 'matchEnd'; i++) {
    const next = s.phase === 'roundEnd' ? dealNextTrickRound(s, seed * 1000 + i) : step(s)
    onStep(s, next)
    s = next
  }
  expect(s.phase).toBe('matchEnd')
  return s
}

describe('hand and match results', () => {
  for (const variant of ['rooster', 'spades', 'euchre', 'ohhell', 'hearts'] as const) {
    it(`${variant}: rows match the scores and the match winner leads`, () => {
      const end = match(variant, 3, (_, next) => {
        if (next.phase !== 'roundEnd' || !next.lastHandScores) return
        const res = handResult(next, 0)
        expect(res.rows).toHaveLength(next.config.partnership ? 2 : 4)
        const mine = res.rows.find((r) => r.ours)!
        expect(mine.total).toBe(next.players[0]!.score)
        expect(mine.delta).toBe(next.lastHandScores.find((l) => l.playerId === next.players[0]!.id)!.delta)
      })
      const winner = end.players.findIndex((p) => p.id === end.winnerId)
      expect(matchResult(end, winner).won).toBe(true)
      expect(handResult(end, winner).rows.find((r) => r.ours)!.leader).toBe(true)
    })
  }

  it('counts every Rooster point across the trick notices, nest included', () => {
    let sum = 0
    match('rooster', 5, (prev, next) => {
      if (next.phase === 'bid') sum = 0
      sum += finishedTrick(prev, next)?.points ?? 0
      if (prev.phase === 'play' && next.phase !== 'play') expect(sum).toBe(120)
    })
  })
})
