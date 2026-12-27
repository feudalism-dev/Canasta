import { describe, expect, it } from 'vitest'
import { gradeGuess } from './grade'
import { applyCodeMasterMove } from './rules'
import { createCodeMasterMatch } from './state'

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
