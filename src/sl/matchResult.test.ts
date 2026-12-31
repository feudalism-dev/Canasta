import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBattleFleetMatch } from '../core/battlefleet/state'
import { GAME_FAMILIES } from '../core/family'
import { createIchiMatch } from '../core/ichi/state'
import { createPhaseItMatch } from '../core/phaseit/state'
import { createRowShamBoMatch } from '../core/rowshambo/state'
import { createRummyMatch } from '../core/rummy/state'
import { createSkippoMatch } from '../core/skippo/state'
import { createMatch } from '../core/state'
import { codeMasterMatch, dominoMatch, greedyMidTurn, hitStayMatch } from '../core/table/testBoards'
import { createTrickMatch } from '../core/trick/state'
import { createWarfrontMatch } from '../core/warfront/state'
import { createYotsyMatch } from '../core/yotsy/state'
import {
  battleFleetFacts,
  canastaFacts,
  codeMasterFacts,
  createMatchReporter,
  dominoFacts,
  greedyFacts,
  hitStayFacts,
  ichiFacts,
  phaseItFacts,
  resultRows,
  rowShamBoFacts,
  rummyFacts,
  skippoFacts,
  trickFacts,
  warfrontFacts,
  yotsyFacts,
  type MatchFacts,
} from './matchResult'
import { HIGH_SCORE_GAMES, SCORE_GAMES, WINS_GAMES } from './scoresApi'

const NAMES = ['Ann', 'Bo', 'Cy', 'Di']
const PEOPLE = [false, false, false, false]
const TO = { slCap: 'x', uid: 'u', seat: 2 }

const people = (board: MatchFacts['board'], over: boolean, winners: number[], humans = [0, 1]): MatchFacts => ({
  board,
  over,
  players: [0, 1, 2, 3].map((seat) => ({ seat, human: humans.includes(seat), won: winners.includes(seat), score: 100 + seat })),
})

const winnersOf = (f: MatchFacts) => f.players.filter((p) => p.won).map((p) => p.seat)

describe('what each game reports', () => {
  const all: Record<string, () => { live: MatchFacts; over: MatchFacts; won: number[] }> = {
    canasta: () => {
      const s = createMatch({ variant: 'handAndFoot', names: NAMES, humans: [true, true, true, true], seed: 1 })
      return { live: canastaFacts(s), over: canastaFacts({ ...s, phase: 'matchEnd', winnerTeam: 1 }), won: [1, 3] }
    },
    rummy: () => {
      const s = createRummyMatch(NAMES, PEOPLE, 'standard', 1)
      return { live: rummyFacts(s), over: rummyFacts({ ...s, phase: 'matchEnd', winnerId: s.players[2]!.id }), won: [2] }
    },
    trick: () => {
      const s = createTrickMatch(NAMES, PEOPLE, 'spades', 1)
      return { live: trickFacts(s), over: trickFacts({ ...s, phase: 'matchEnd', winnerId: s.players[1]!.id }), won: [1, 3] }
    },
    ichi: () => {
      const s = createIchiMatch(NAMES, PEOPLE, 'classic', 1)
      return { live: ichiFacts(s), over: ichiFacts({ ...s, phase: 'matchEnd', winnerId: s.players[0]!.id }), won: [0] }
    },
    skippo: () => {
      const s = createSkippoMatch(NAMES, PEOPLE, 'partners', 1)
      return { live: skippoFacts(s), over: skippoFacts({ ...s, phase: 'matchEnd', winnerId: s.players[2]!.id }), won: [0, 2] }
    },
    phaseit: () => {
      const s = createPhaseItMatch(NAMES, PEOPLE, 'classic', 1)
      return { live: phaseItFacts(s), over: phaseItFacts({ ...s, phase: 'matchEnd', winnerId: s.players[3]!.id }), won: [3] }
    },
    yotsy: () => {
      const s = createYotsyMatch(NAMES, PEOPLE, 'classic', 1)
      return { live: yotsyFacts(s), over: yotsyFacts({ ...s, phase: 'matchEnd', winnerId: s.players[0]!.id }), won: [0] }
    },
    rowshambo: () => {
      const s = createRowShamBoMatch(NAMES, PEOPLE, 'classic', 100, 1)
      const players = s.players.map((p, i) => ({ ...p, matchScore: i === 1 ? 120 : 40 }))
      return { live: rowShamBoFacts(s), over: rowShamBoFacts({ ...s, players, phase: 'matchEnd' }), won: [1] }
    },
    battlefleet: () => {
      const s = createBattleFleetMatch(NAMES, PEOPLE, 'teams', 'normal', 1)
      const b = s.players.filter((p) => p.teamId === 'B').map((p) => p.seat)
      return { live: battleFleetFacts(s), over: battleFleetFacts({ ...s, phase: 'gameEnd', winnerTeamId: 'B' }), won: b }
    },
    warfront: () => {
      const s = createWarfrontMatch(NAMES, PEOPLE, 'land', 'ffa', 'normal', 1)
      return { live: warfrontFacts(s), over: warfrontFacts({ ...s, phase: 'gameEnd', winnerId: s.players[2]!.id }), won: [2] }
    },
    codemaster: () => {
      const s = codeMasterMatch()
      return { live: codeMasterFacts(s), over: codeMasterFacts({ ...s, phase: 'gameEnd', winnerId: s.players[0]!.id }), won: [0] }
    },
    hitstay: () => {
      const s = hitStayMatch()
      return {
        live: hitStayFacts(s),
        over: hitStayFacts({ ...s, phase: 'GAME_OVER', lastWinners: [{ seatIndex: 0 }] }),
        won: [0],
      }
    },
    greedy: () => {
      const s = greedyMidTurn()
      return { live: greedyFacts(s), over: greedyFacts({ ...s, phase: 'over', winners: ['p1'] }), won: [1] }
    },
    dominoes: () => {
      const s = dominoMatch('block', 5)
      return { live: dominoFacts(s), over: dominoFacts({ ...s, phase: 'over', winners: ['p3'] }), won: [3] }
    },
  }

  it.each(GAME_FAMILIES)('%s knows when it is over and who won', (family) => {
    const { live, over, won } = all[family]!()
    expect(live.over).toBe(false)
    expect(over.over).toBe(true)
    expect(winnersOf(over)).toEqual(won)
  })

  it('gives every game its own board', () => {
    const boards = GAME_FAMILIES.map((f) => all[f]!().over.board)
    expect(new Set(boards).size).toBe(GAME_FAMILIES.length)
    for (const b of boards) expect(SCORE_GAMES).toContain(b)
    expect(new Set([...HIGH_SCORE_GAMES, ...WINS_GAMES]).size).toBe(17)
  })

  it('scores a cracked code', () => {
    const { over } = all.codemaster!()
    expect(over.players[0]!.score).toBeGreaterThan(0)
    expect(over.players[1]!.score).toBe(0)
  })
})

describe('who goes on the board', () => {
  it('puts every person on a high-score board, and no bots', () => {
    expect(resultRows(people('y', true, [3]), new Set([0, 1]))).toEqual([[0, 100], [1, 101]])
  })

  it('uses the chair the solo player is sitting in', () => {
    expect(resultRows(people('y', true, [0], [0]), new Set([0]), 3)).toEqual([[3, 100]])
  })

  it('never counts a solo win', () => {
    expect(resultRows(people('g', true, [0], [0]), new Set([0]), 0)).toEqual([])
  })

  it('counts a win only when a real person lost', () => {
    expect(resultRows(people('g', true, [1]), new Set([0, 1]))).toEqual([[1, 1]])
    expect(resultRows(people('g', true, [0], [0]), new Set([0]))).toEqual([])
    // Two people partnered against two bots.
    expect(resultRows(people('t', true, [0, 2], [0, 2]), new Set([0, 2]))).toEqual([])
    // A bot won.
    expect(resultRows(people('g', true, [3]), new Set([0, 1]))).toEqual([])
  })
})

describe('reporting to the table', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const setup = (send = vi.fn(async (_to: unknown, _pipe: string) => ({ ok: true }))) => ({
    send,
    r: createMatchReporter(send),
  })
  const pipes = (send: ReturnType<typeof setup>['send']) => send.mock.calls.map((c) => c[1])

  it('reports a match once, and again after a rematch', async () => {
    const { send, r } = setup()
    r.observe({ facts: people('g', false, []), solo: false }, TO)
    for (let i = 0; i < 3; i++) r.observe({ facts: people('g', true, [1]), solo: false }, TO)
    await vi.runAllTimersAsync()
    expect(pipes(send)).toHaveLength(1)
    expect(pipes(send)[0]).toMatch(/^RESULT\|g\|w\|[a-z0-9]+\|1:1$/)
    r.observe({ facts: people('g', false, []), solo: false }, TO)
    r.observe({ facts: people('g', true, [0]), solo: false }, TO)
    await vi.runAllTimersAsync()
    expect(pipes(send)[1]).toMatch(/\|0:1$/)
    expect(pipes(send)[1]!.split('|')[3]).not.toBe(pipes(send)[0]!.split('|')[3])
  })

  it('stays quiet about a match that was already over when it opened', async () => {
    const { send, r } = setup()
    r.observe({ facts: people('g', true, [1]), solo: false }, TO)
    await vi.runAllTimersAsync()
    expect(send).not.toHaveBeenCalled()
  })

  it('still counts a win when the opponent left and a bot took over', async () => {
    const { send, r } = setup()
    r.observe({ facts: people('g', false, [], [0, 1]), solo: false }, TO)
    r.observe({ facts: people('g', false, [], [0]), solo: false }, TO)
    r.observe({ facts: people('g', true, [0], [0]), solo: false }, TO)
    await vi.runAllTimersAsync()
    expect(pipes(send)[0]).toMatch(/\|0:1$/)
  })

  it('does not carry players over from an earlier match', async () => {
    const { send, r } = setup()
    r.observe({ facts: people('g', false, [], [0, 1]), solo: false }, TO)
    r.reset()
    r.observe({ facts: people('g', false, [], [0]), solo: false }, TO)
    r.observe({ facts: people('g', true, [0], [0]), solo: false }, TO)
    await vi.runAllTimersAsync()
    expect(send).not.toHaveBeenCalled()
  })

  it('retries with the same id, then gives up', async () => {
    const send = vi.fn(async (_to: unknown, _pipe: string) => {
      throw new Error('table request timed out')
    })
    const { r } = setup(send as never)
    r.observe({ facts: people('y', false, []), solo: true }, TO)
    r.observe({ facts: people('y', true, [0], [0]), solo: true }, TO)
    await vi.runAllTimersAsync()
    const sent = send.mock.calls.map((c) => c[1])
    expect(sent).toHaveLength(4)
    expect(new Set(sent).size).toBe(1)
    expect(sent[0]).toMatch(/^RESULT\|y\|s\|[a-z0-9]+\|2:100$/)
  })
})
