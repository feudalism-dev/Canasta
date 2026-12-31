import { describe, expect, it } from 'vitest'
import { gradeGuess } from './grade'
import { applyCodeMasterMove, sanitizeCodeMasterForWire } from './rules'
import { duelRoundScore } from './score'
import { createCodeMasterDuel, createCodeMasterMatch } from './state'

describe('codemaster grade', () => {
  it('scores black(exact) then white(near) without double-counting', () => {
    // 1 black (red exact), 2 white (blue/green misplaced)
    expect(gradeGuess(['red', 'blue', 'green', 'yellow'], ['red', 'green', 'blue', 'orange'])).toEqual(
      { exact: 1, near: 2 },
    )
    expect(gradeGuess(['1', '1', '2', '3'], ['1', '2', '1', '1'])).toEqual({ exact: 1, near: 2 })
    expect(gradeGuess(['A', 'B', 'C', 'D', 'E'], ['A', 'B', 'C', 'D', 'E'])).toEqual({
      exact: 5,
      near: 0,
    })
  })
})

describe('codemaster duplicates house rule', () => {
  it('rejects duplicate guesses by default', () => {
    const s = createCodeMasterMatch(['You'], [false], 'classic', 11)
    expect(s.config.house.allowDuplicates).toBe(false)
    expect(new Set(s.secret).size).toBe(s.secret.length)
    const bad = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: ['red', 'red', 'blue', 'green'],
    })
    expect(bad.ok).toBe(false)
  })

  it('accepts repeats when the option is on', () => {
    const s = createCodeMasterMatch(['You'], [false], 'classic', 11, { allowDuplicates: true })
    const res = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: ['red', 'red', 'blue', 'green'],
    })
    expect(res.ok).toBe(true)
  })

  it('never accepts an empty slot', () => {
    for (const allowDuplicates of [false, true]) {
      const s = createCodeMasterMatch(['You'], [false], 'classic', 11, { allowDuplicates })
      const res = applyCodeMasterMove(s, {
        type: 'submitGuess',
        playerId: 'p0',
        code: ['red', '', 'blue', 'green'],
      })
      expect(res.ok).toBe(false)
    }
    const duel = createCodeMasterDuel(['Ann', 'Bob'], [false, false], 'classic')
    const blankCode = applyCodeMasterMove(duel, {
      type: 'submitCode',
      playerId: 'p0',
      code: ['red', '', 'green', 'yellow'],
    })
    expect(blankCode.ok).toBe(false)
  })
})

describe('codemaster rules', () => {
  it('starts classic solo and accepts a full guess', () => {
    let s = createCodeMasterMatch(['You'], [false], 'classic', 42)
    expect(s.config.slots).toBe(4)
    expect(s.config.alphabet).toHaveLength(6)
    expect(s.phase).toBe('play')
    expect(s.secret).toHaveLength(4)

    const bad = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: ['red', 'blue'],
    })
    expect(bad.ok).toBe(false)

    const res = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: [s.secret[0]!, s.secret[2]!, s.secret[3]!, s.secret[1]!],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    s = res.state
    expect(s.players[0]!.guesses).toHaveLength(1)
    expect(s.players[0]!.guesses[0]!.exact).toBeGreaterThanOrEqual(1)
  })

  it('wins on exact crack', () => {
    let s = createCodeMasterMatch(['You', 'Bot'], [false, true], 'digits', 7)
    expect(s.config.slots).toBe(6)
    const res = applyCodeMasterMove(s, {
      type: 'submitGuess',
      playerId: 'p0',
      code: [...s.secret],
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    s = res.state
    expect(s.phase).toBe('gameEnd')
    expect(s.winnerId).toBe('p0')
  })

  it('cipher uses mixed alphabet', () => {
    const s = createCodeMasterMatch(['You'], [false], 'cipher', 3)
    expect(s.config.alphabet).toContain('A')
    expect(s.config.alphabet).toContain('9')
    expect(s.config.slots).toBe(5)
  })
})

describe('codemaster duel', () => {
  const code = ['red', 'blue', 'green', 'yellow']

  it('lets the maker set a code the breaker cannot see on the wire', () => {
    let s = createCodeMasterDuel(['Ann', 'Bob'], [false, false], 'classic')
    expect(s.phase).toBe('setCode')
    const set = applyCodeMasterMove(s, { type: 'submitCode', playerId: 'p0', code })
    expect(set.ok).toBe(true)
    if (!set.ok) return
    s = set.state
    expect(s.phase).toBe('play')
    expect(s.current).toBe(1)
    expect(sanitizeCodeMasterForWire(s, 'p1').secret).toEqual([])
    expect(sanitizeCodeMasterForWire(s, 'p0').secret).toEqual(code)
  })

  it('scores a fast crack above a slow one, and swaps makers for round two', () => {
    let s = createCodeMasterDuel(['Ann', 'Bob'], [false, false], 'classic')
    const set = applyCodeMasterMove(s, { type: 'submitCode', playerId: 'p0', code })
    if (!set.ok) throw new Error(set.error)
    const crack = applyCodeMasterMove(set.state, { type: 'submitGuess', playerId: 'p1', code })
    expect(crack.ok).toBe(true)
    if (!crack.ok) return
    s = crack.state
    expect(s.phase).toBe('roundEnd')
    expect(s.roundScore?.cracked).toBe(true)
    expect(s.scores[1]).toBeGreaterThan(s.scores[0]!)
    const next = applyCodeMasterMove(s, { type: 'nextRound', playerId: 'p1' })
    expect(next.ok).toBe(true)
    if (!next.ok) return
    expect(next.state.phase).toBe('setCode')
    expect(next.state.makerIndex).toBe(1)
  })

  it('pays the maker when the breaker runs out of guesses', () => {
    const slow = duelRoundScore({
      cracked: false,
      guessesUsed: 10,
      maxGuesses: 10,
      variant: 'classic',
      allowDuplicates: false,
      secret: code,
      slots: 4,
      alphabetSize: 6,
    })
    const fast = duelRoundScore({
      cracked: true,
      guessesUsed: 2,
      maxGuesses: 10,
      variant: 'classic',
      allowDuplicates: false,
      secret: code,
      slots: 4,
      alphabetSize: 6,
    })
    expect(slow.makerPoints).toBeGreaterThan(fast.makerPoints)
    expect(fast.breakerPoints).toBeGreaterThan(slow.breakerPoints)
    expect(fast.complexity).toBe(slow.complexity)
  })
})
