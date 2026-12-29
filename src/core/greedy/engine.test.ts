import { describe, expect, it } from 'vitest'
import {
  applyGreedyMove,
  bankBlock,
  bestPick,
  crazyScore,
  createGreedy,
  describeSet,
  pickedPoints,
  DEFAULT_GREEDY,
  greedyBotMove,
  scoreDice,
  type GreedyState,
} from './engine'
import { greedyRoster } from './roster'
import { mulberry32 } from '../rng'

const roster = [
  { id: 'a', name: 'Ann', seat: 0, isBot: false },
  { id: 'b', name: 'Bob', seat: 1, isBot: false },
]

function rolls(values: number[]) {
  let i = 0
  return () => (values[i++ % values.length]! - 1) / 6 + 0.01
}

function step(s: GreedyState, m: Parameters<typeof applyGreedyMove>[1], v: number[] = [1]) {
  const r = applyGreedyMove(s, m, rolls(v))
  if (!r.ok) throw new Error(r.error)
  return r.state
}

describe('greedy scoring', () => {
  it('scores singles, kinds and combos', () => {
    expect(scoreDice([1])).toBe(100)
    expect(scoreDice([5, 5])).toBe(100)
    expect(scoreDice([1, 1, 1])).toBe(1000)
    expect(scoreDice([3, 3, 3])).toBe(300)
    expect(scoreDice([3, 3, 3, 3])).toBe(600)
    expect(scoreDice([1, 1, 1, 1, 1, 1])).toBe(8000)
    expect(scoreDice([2, 2, 5, 5, 6, 6])).toBe(1000)
    expect(scoreDice([1, 2, 3, 4, 5, 6])).toBe(1800)
    expect(scoreDice([2, 3])).toBeNull()
    expect(scoreDice([2, 2, 2, 2, 4, 4])).toBeNull()
    expect(scoreDice([2, 2, 2, 2, 4, 4], { ...DEFAULT_GREEDY, fullHouse: true })).toBe(1000)
    expect(scoreDice([1, 2, 3, 4, 5, 5], { ...DEFAULT_GREEDY, shortStraight: true })).toBe(950)
  })

  it('finds the best pick', () => {
    const dice = [1, 2, 2, 2, 5, 6].map((value, id) => ({ id, value, kept: false, picked: false }))
    expect(bestPick(dice, DEFAULT_GREEDY).points).toBe(350)
  })
})

describe('greedy turns', () => {
  it('enforces the barrier, hot dice and busts', () => {
    let s = step(createGreedy(roster), { t: 'roll' }, [1, 2, 3, 4, 6, 2])
    s = step(s, { t: 'best' })
    expect(bankBlock(s)).toMatch(/1,000/)
    s = step(s, { t: 'roll' }, [2, 3, 4, 6, 6])
    expect(s.phase).toBe('bust')
    s = step(s, { t: 'next' })
    expect(s.current).toBe(1)

    s = step(s, { t: 'roll' }, [1, 2, 3, 4, 5, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'roll' }, [1, 2, 3, 4, 6, 6])
    expect(s.turnScore).toBe(1800)
    expect(s.dice.every((d) => !d.kept)).toBe(true)
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.players[1]!.score).toBe(1900)
  })

  it('gives everyone else one last turn', () => {
    let s = createGreedy(roster, { target: 5000 })
    s.players[0]!.score = 4000
    s = step(s, { t: 'roll' }, [1, 2, 3, 4, 5, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.finalBy).toBe('a')
    s = step(s, { t: 'roll' }, [2, 3, 4, 6, 6, 2])
    s = step(s, { t: 'next' })
    expect(s.phase).toBe('over')
    expect(s.winners).toEqual(['a'])
  })

  it('bots finish a match', () => {
    const rng = mulberry32(7)
    let s = createGreedy(roster.map((r) => ({ ...r, isBot: true })))
    for (let i = 0; i < 20000 && s.phase !== 'over'; i++) {
      const r = applyGreedyMove(s, greedyBotMove(s), rng)
      if (!r.ok) throw new Error(r.error)
      s = r.state
    }
    expect(s.phase).toBe('over')
  })

  it('multiplies with crazy dice', () => {
    expect(crazyScore(1800, 6)).toBe(8250)
    let s = step(createGreedy(roster, { crazy: true }), { t: 'roll' }, [1, 3, 3, 4, 6, 2])
    s = step(s, { t: 'best' })
    expect(pickedPoints(s)).toBe(200)
  })

  it('offers an Amish takeover unless all six dice scored', () => {
    let s = createGreedy(roster, { amish: true, barrier: false })
    s = step(s, { t: 'roll' }, [2, 2, 2, 3, 4, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.offer?.points).toBe(200)
    s = step(s, { t: 'takeover' }, [5, 3, 4])
    expect(s.turnScore).toBe(200)
    expect(s.dice.filter((d) => d.kept)).toHaveLength(3)
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.players[1]!.score).toBe(250)
    expect(s.offer?.points).toBe(250)

    s = step(s, { t: 'roll' }, [1, 2, 3, 4, 5, 6])
    expect(s.turnScore).toBe(0)
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.offer).toBeNull()
  })

  it('resets the score on a third Zilch bust and allows extensions', () => {
    let s = createGreedy(roster, { zilch: true, barrier: false })
    s.players[0]!.score = 900
    s.players[0]!.busts = 2
    s = step(s, { t: 'roll' }, [2, 3, 4, 6, 6, 2])
    expect(s.event?.kind).toBe('zilch')
    expect(s.players[0]!.score).toBe(0)
    s = step(s, { t: 'next' })
    s = step(s, { t: 'roll' }, [4, 4, 4, 2, 3, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'roll' }, [4, 2, 3])
    expect(s.phase).toBe('pick')
    s = step(s, { t: 'best' })
    expect(pickedPoints(s)).toBe(0)
    s = step(s, { t: 'bank' })
    expect(s.players[1]!.score).toBe(400)
  })

  it('asks for a wild die value', () => {
    let s = step(createGreedy(roster, { wild: true }), { t: 'roll' }, [3, 3, 2, 4, 6, 1])
    expect(s.phase).toBe('pick')
    expect(applyGreedyMove(s, { t: 'roll' }).ok).toBe(false)
    s = step(s, { t: 'wild', value: 3 })
    expect(s.dice[5]!.picked).toBe(true)
    s = step(s, { t: 'best' })
    expect(pickedPoints(s)).toBe(300)
  })

  it('ends Speed Play after the set rounds and allows passing', () => {
    let s = createGreedy(roster, { speed: true, target: 5000 })
    for (let i = 0; i < 8; i++) s = step(s, { t: 'pass' })
    expect(s.phase).toBe('over')
    expect(s.round).toBe(4)
  })

  it('bots finish with every variant on', () => {
    const rng = mulberry32(11)
    let s = createGreedy(
      roster.map((r) => ({ ...r, isBot: true })),
      { crazy: true, amish: true, zilch: true, wild: true, fullHouse: true, shortStraight: true },
    )
    for (let i = 0; i < 20000 && s.phase !== 'over'; i++) {
      const r = applyGreedyMove(s, greedyBotMove(s), rng)
      if (!r.ok) throw new Error(r.error)
      s = r.state
    }
    expect(s.phase).toBe('over')
  })

  it('records how each turn scored, including before hot dice', () => {
    let s = step(createGreedy(roster), { t: 'roll' }, [1, 1, 1, 5, 5, 5])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'roll' }, [1, 1, 3, 4, 6, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    const turn = s.turns.at(-1)!
    expect(turn).toMatchObject({ playerId: 'a', result: 'bank', points: 1700 })
    expect(turn.steps.map((x) => [x.label, x.points])).toEqual([
      ['Three 1s + Three 5s', 1500],
      ['Two 1s', 200],
    ])
    expect(s.steps).toEqual([])
    s = step(s, { t: 'roll' }, [1, 2, 3, 4, 6, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'roll' }, [2, 3, 4, 6, 6])
    expect(s.turns.at(-1)).toMatchObject({ playerId: 'b', result: 'bust', points: 100 })
  })

  it('credits points carried over in a takeover', () => {
    let s = createGreedy(roster, { amish: true, barrier: false })
    s = step(s, { t: 'roll' }, [2, 2, 2, 3, 4, 6])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    s = step(s, { t: 'takeover' }, [5, 3, 4])
    s = step(s, { t: 'best' })
    s = step(s, { t: 'bank' })
    expect(s.turns.at(-1)!.steps.map((x) => [x.label, x.points])).toEqual([
      ['Taken over from Ann', 200],
      ['One 5', 50],
    ])
  })

  it('names scoring sets', () => {
    const cfg = { ...DEFAULT_GREEDY, fullHouse: true, shortStraight: true }
    const name = (values: number[]) =>
      describeSet(values.map((value, id) => ({ id, value, kept: false, picked: true })), cfg)
    expect(name([1, 2, 3, 4, 5, 6])).toBe('Straight 1–6')
    expect(name([2, 2, 5, 5, 6, 6])).toBe('Three pairs')
    expect(name([2, 2, 2, 2, 4, 4])).toBe('Full house')
    expect(name([1, 1, 1, 1, 5, 5])).toBe('Four 1s + Two 5s')
    expect(name([1, 2, 3, 4, 5, 5])).toBe('Short straight + One 5')
  })

  it('bot turns always add up to the points banked', () => {
    const rng = mulberry32(23)
    let s = createGreedy(
      roster.map((r) => ({ ...r, isBot: true })),
      { crazy: true, amish: true, zilch: true, wild: true, fullHouse: true, shortStraight: true },
    )
    for (let i = 0; i < 20000 && s.phase !== 'over'; i++) {
      const r = applyGreedyMove(s, greedyBotMove(s), rng)
      if (!r.ok) throw new Error(r.error)
      s = r.state
      const t = s.turns.at(-1)
      if (t) expect(t.steps.reduce((n, x) => n + x.points, 0)).toBe(t.points)
    }
    expect(s.phase).toBe('over')
  })

  it('caps the roster at four', () => {
    const humans = [0, 1].map((seat) => ({ seat, name: `P${seat}`, uid: `u${seat}` }))
    expect(greedyRoster(humans, 5)).toHaveLength(4)
    expect(greedyRoster(humans, 0)).toHaveLength(2)
  })
})
