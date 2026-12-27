import { describe, expect, it } from 'vitest'
import { applyCodeMasterMove } from './rules'
import { breakerMatchScore, breakerScoreForPlayer } from './score'
import { createCodeMasterMatch } from './state'

describe('codemaster breaker score', () => {
  it('pays leftover rows × variant rate, zero on fail', () => {
    expect(
      breakerMatchScore({
        cracked: true,
        guessesUsed: 1,
        maxGuesses: 10,
        variant: 'classic',
        allowDuplicates: true,
      }).points,
    ).toBe(1000)
    expect(
      breakerMatchScore({
        cracked: true,
        guessesUsed: 10,
        maxGuesses: 10,
        variant: 'classic',
        allowDuplicates: true,
      }).points,
    ).toBe(100)
    expect(
      breakerMatchScore({
        cracked: false,
        guessesUsed: 10,
        maxGuesses: 10,
        variant: 'classic',
        allowDuplicates: true,
      }).points,
    ).toBe(0)
  })

  it('adds no-dup bonus and scales harder variants', () => {
    expect(
      breakerMatchScore({
        cracked: true,
        guessesUsed: 3,
        maxGuesses: 12,
        variant: 'digits',
        allowDuplicates: false,
      }).points,
    ).toBe(10 * 175 + 50)
  })

  it('scores the cracking player from match state', () => {
    let s = createCodeMasterMatch(['You'], [false], 'classic', 9, { allowDuplicates: true })
    const res = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: [...s.secret],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    s = res.state
    const b = breakerScoreForPlayer(s, 'p0')
    expect(b.cracked).toBe(true)
    expect(b.guessesUsed).toBe(1)
    expect(b.points).toBe(1000)
  })
})
