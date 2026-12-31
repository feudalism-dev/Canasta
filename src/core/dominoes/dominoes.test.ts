import { describe, expect, it } from 'vitest'
import { dominoBotMove, longestTrain } from './bot'
import { applyDominoMove, createDominoes, endsTotal, fullSet, handPips, legalPlays, openEnds, projectDominoes } from './engine'
import { crossPlays, crossPoints, playsBySquare, squaresOf } from './crossroads'
import { layoutLine } from './layout'
import { decodeDominoPublicBoard, dominoPublicBoardFromState, encodeDominoPublicBoard } from './publicBoard'
import { dominoRoster } from './roster'
import { cornerPoints, trianglePlays, trianglePoints } from './triangle'
import type { DominoMove, DominoState, DominoVariant, Tile } from './types'
import { DOMINO_VARIANTS } from './variants'

function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, seat: i, isBot: true }))
const T = (id: number, ...sides: number[]): Tile => ({ id, sides })

function go(s: DominoState, m: DominoMove): DominoState {
  const r = applyDominoMove(s, m, seeded(1))
  if (!r.ok) throw new Error(r.error)
  return r.state
}

/** A game in progress with chosen hands. */
function rig(variant: DominoVariant, hands: Tile[][], extra: Partial<DominoState> = {}): DominoState {
  const s = createDominoes(seats(hands.length), { variant }, seeded(1))
  return { ...s, players: s.players.map((p, i) => ({ ...p, hand: hands[i]! })), stock: [], lead: null, current: 0, ...extra }
}

function playOut(variant: DominoVariant, players: number, seed: number, each?: (s: DominoState) => void) {
  const rng = seeded(seed)
  let s = createDominoes(seats(players), { variant }, rng)
  const total = fullSet(s.config).length - (variant === 'mexican' ? 1 : 0)
  for (let n = 0; n < 20000 && s.phase !== 'over'; n++) {
    const r = applyDominoMove(s, dominoBotMove(s), rng)
    if (!r.ok) throw new Error(`${variant} seed ${seed}: ${r.error}`)
    s = r.state
    const count =
      s.stock.length + s.line.length + s.cells.length + s.grid.length + s.trains.reduce((a, t) => a + t.tiles.length, 0) + s.players.reduce((a, p) => a + p.hand.length, 0)
    if (count !== total) throw new Error(`${variant} seed ${seed}: ${count} of ${total} tiles`)
    each?.(s)
  }
  return s
}

describe('setup', () => {
  it('has the right number of tiles', () => {
    expect(fullSet({ variant: 'draw', goal: 100 })).toHaveLength(28)
    expect(fullSet({ variant: 'mexican', goal: 3 })).toHaveLength(91)
    expect(fullSet({ variant: 'triangle', goal: 200 })).toHaveLength(56)
  })

  it('opens the first round with the highest double', () => {
    const s = createDominoes(seats(4), { variant: 'block' }, seeded(4))
    const lead = s.players[s.current]!.hand.find((t) => t.id === s.lead)!
    expect(lead.sides).toEqual([6, 6])
    expect(legalPlays(s)).toEqual([{ tile: lead.id, end: 'S', points: 0 }])
  })

  it('fills empty seats up to two players', () => {
    const r = dominoRoster([{ seat: 2, name: 'Ann', uid: 'AB' }], 0)
    expect(r.map((p) => [p.seat, p.isBot])).toEqual([
      [0, true],
      [2, false],
    ])
  })

  it('hides other hands and the draw pile', () => {
    const s = createDominoes(seats(3), { variant: 'draw' }, seeded(2))
    const v = projectDominoes(s, 'p1')
    expect(v.players[1]!.hand).toEqual(s.players[1]!.hand)
    expect(v.players[0]!.hand.every((t) => t.sides.length === 0)).toBe(true)
    expect(v.stock.every((t) => t.sides.length === 0)).toBe(true)
  })
})

describe('row games', () => {
  it('only allows matching ends, and drawing only when stuck', () => {
    let s = rig('draw', [[T(1, 6, 4), T(2, 1, 1)], [T(3, 2, 3), T(4, 0, 0)]], { stock: [T(5, 4, 5)] })
    s = go(s, { t: 'play', tile: 1, end: 'S' })
    expect(applyDominoMove(s, { t: 'play', tile: 3, end: 'L' }).ok).toBe(false)
    expect(applyDominoMove(s, { t: 'pass' }).ok).toBe(false)
    s = go(s, { t: 'draw' })
    expect(applyDominoMove(s, { t: 'draw' }).ok).toBe(false)
    s = go(s, { t: 'play', tile: 5, end: 'R' })
    expect(openEnds(s).map((e) => e.value)).toEqual([6, 5])
  })

  it('scores the other hands when someone goes out', () => {
    const s = go(rig('block', [[T(1, 6, 4)], [T(3, 2, 3)], [T(4, 5, 5), T(5, 0, 1)]]), { t: 'play', tile: 1, end: 'S' })
    expect(s.phase).toBe('roundEnd')
    expect(s.result).toMatchObject({ winner: 0, reason: 'out' })
    expect(s.players[0]!.score).toBe(16)
  })

  it('gives a blocked round to the lightest hand', () => {
    let s = rig('block', [[T(1, 6, 6), T(2, 1, 1)], [T(3, 2, 3)]])
    s = go(s, { t: 'play', tile: 1, end: 'S' })
    s = go(s, { t: 'pass' })
    s = go(s, { t: 'pass' })
    expect(s.result).toMatchObject({ winner: 0, reason: 'blocked' })
    expect(s.players[0]!.score).toBe(3)
  })

  it('scores nothing on a tied block', () => {
    let s = rig('block', [[T(1, 6, 6), T(2, 1, 4)], [T(3, 2, 3)]])
    for (const m of [{ t: 'play', tile: 1, end: 'S' }, { t: 'pass' }, { t: 'pass' }] as DominoMove[]) s = go(s, m)
    expect(s.result!.winner).toBeNull()
    expect(s.players.map((p) => p.score)).toEqual([0, 0])
  })
})

describe('All Fives', () => {
  it('counts both halves of end doubles and opens the spinner once both sides are covered', () => {
    let s = rig('fives', [
      [T(1, 5, 5), T(2, 0, 5), T(3, 5, 6), T(9, 1, 2)],
      [T(4, 0, 0), T(5, 4, 5), T(6, 1, 3)],
    ])
    s = go(s, { t: 'play', tile: 1, end: 'S' })
    expect(s.players[0]!.score).toBe(10)
    expect(openEnds(s).map((e) => e.end)).toEqual(['L', 'R'])
    s = go(s, { t: 'play', tile: 5, end: 'R' })
    expect(endsTotal(s)).toBe(14)
    s = go(s, { t: 'play', tile: 2, end: 'L' })
    expect(endsTotal(s)).toBe(4)
    expect(openEnds(s).map((e) => e.end)).toEqual(['L', 'R', 'U', 'D'])
    s = go(s, { t: 'play', tile: 4, end: 'L' })
    expect(endsTotal(s)).toBe(4)
    s = go(s, { t: 'play', tile: 3, end: 'U' })
    expect(endsTotal(s)).toBe(10)
    expect(s.players[0]!.score).toBe(20)
  })

  it('finds a spinner that was not the first tile', () => {
    let s = rig('fives', [
      [T(1, 6, 4), T(2, 4, 1), T(8, 0, 0)],
      [T(3, 4, 4), T(4, 2, 4), T(9, 1, 1)],
    ])
    s = go(s, { t: 'play', tile: 1, end: 'S' })
    expect(s.players[0]!.score).toBe(10)
    s = go(s, { t: 'play', tile: 3, end: 'R' })
    expect(s.spinner).toBe(3)
    expect(openEnds(s)).toHaveLength(2)
    s = go(s, { t: 'play', tile: 2, end: 'R' })
    expect(openEnds(s)).toHaveLength(4)
    s = go(s, { t: 'play', tile: 4, end: 'D' })
    expect(endsTotal(s)).toBe(6 + 1 + 2)
  })
})

describe('Mexican Train', () => {
  const trains = () => [
    { owner: 0, tiles: [], open: false },
    { owner: 1, tiles: [], open: false },
    { owner: -1, tiles: [], open: true },
  ]

  it('opens a train on a pass and closes it when its owner plays there', () => {
    let s = rig('mexican', [[T(1, 1, 2), T(2, 12, 3)], [T(3, 4, 12), T(4, 5, 6)]], { trains: trains(), engine: 12, stock: [T(5, 0, 1), T(6, 0, 2)] })
    expect(legalPlays(s).map((p) => p.end)).toEqual(['T0', 'T2'])
    s = go(s, { t: 'play', tile: 2, end: 'T2' })
    s = go(s, { t: 'play', tile: 3, end: 'T1' })
    s = go(s, { t: 'draw' })
    expect(applyDominoMove(s, { t: 'draw' }).ok).toBe(false)
    s = go(s, { t: 'pass' })
    expect(s.trains[0]!.open).toBe(true)
  })

  it('makes a double be covered first', () => {
    let s = rig('mexican', [[T(1, 12, 3), T(2, 3, 3), T(7, 9, 9)], [T(3, 3, 5), T(4, 12, 6), T(8, 8, 8)]], { trains: trains(), engine: 12 })
    s = go(s, { t: 'play', tile: 1, end: 'T0' })
    s = go(s, { t: 'play', tile: 4, end: 'T1' })
    s = go(s, { t: 'play', tile: 2, end: 'T0' })
    expect(s.current).toBe(0)
    expect(s.mustCover).toBe(0)
    s = go(s, { t: 'pass' })
    expect(legalPlays(s)).toEqual([{ tile: 3, end: 'T0', points: 0 }])
    s = go(s, { t: 'play', tile: 3, end: 'T0' })
    expect(s.mustCover).toBeNull()
    // Someone else covered it, so the owner's train stays open.
    expect(s.trains[0]!.open).toBe(true)
  })

  it('finds the longest train in a hand', () => {
    const hand = [T(1, 12, 3), T(2, 3, 7), T(3, 7, 7), T(4, 7, 1), T(5, 12, 9)]
    expect(longestTrain(hand, 12).map((t) => t.id)).toEqual([1, 2, 3, 4])
  })
})

describe('Triangle Dominoes', () => {
  it('shares corners between neighbours', () => {
    expect(cornerPoints(0, 0)).toEqual([[1, 0], [2, 1], [0, 1]])
    expect(cornerPoints(1, 0)).toEqual([[1, 0], [3, 0], [2, 1]])
  })

  it('needs a whole edge to match, reading around the tile', () => {
    const cells = [{ id: 1, x: 0, y: 0, corners: [1, 2, 3] as [number, number, number] }]
    const plays = trianglePlays(cells, [1, 2, 5])
    // The shared edge reads 1-2 on one tile, so it has to read 2-1 on the other.
    expect(plays).toHaveLength(0)
    expect(trianglePlays(cells, [2, 2, 5])).toHaveLength(0)
    expect(trianglePlays(cells, [1, 3, 3]).length).toBe(1)
  })

  it('pays for bridges and hexagons', () => {
    // Six triangles around the point (2, 1), all zeros, with one left out at a time.
    const ring = [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1]] as const
    const cells = ring.map(([x, y], id) => ({ id, x, y, corners: [0, 0, 0] as [number, number, number] }))
    for (const [x, y] of ring) expect(cornerPoints(x, y)).toContainEqual([2, 1])
    const close = trianglePlays(cells.slice(0, 5), [0, 0, 0]).find((p) => p.x === 0 && p.y === 1)!
    expect(close).toMatchObject({ hexagons: 1, bridge: false })
    expect(trianglePoints(close)).toBe(50)
    // An edge on the left, and only a corner touching at the far point.
    const apart = [cells[0]!, { id: 9, x: 2, y: -1, corners: [0, 0, 0] as [number, number, number] }]
    const bridge = trianglePlays(apart, [0, 0, 0]).find((p) => p.x === 1 && p.y === 0)!
    expect(bridge).toMatchObject({ bridge: true, hexagons: 0 })
    expect(trianglePoints(bridge)).toBe(40)
  })
  it('charges for draws and passing', () => {
    const s0 = rig('triangle', [[T(1, 5, 5, 5)], [T(2, 0, 0, 1)]], {
      stock: [T(3, 4, 4, 4), T(4, 3, 3, 3), T(5, 4, 4, 5), T(6, 0, 0, 0)],
      cells: [{ id: 9, x: 0, y: 0, corners: [1, 1, 2] }],
    })
    let s = s0
    for (let i = 0; i < 3; i++) s = go(s, { t: 'draw' })
    expect(applyDominoMove(s, { t: 'draw' }).ok).toBe(false)
    s = go(s, { t: 'pass' })
    expect(s.players[0]!.score).toBe(-25)
    expect(s.current).toBe(1)
  })
})

describe('Crossroads', () => {
  const G = (id: number, x: number, y: number, d: number, a: number, b: number) => ({ id, x, y, d, a, b })

  it('plays off the sides as well as the ends', () => {
    // 3-5 lying flat: three open squares beside each half.
    const plays = crossPlays([G(1, 0, 0, 0, 3, 5)], [3, 1])
    const starts = [...playsBySquare(plays).keys()].sort()
    expect(starts).toEqual(['-1,0', '0,-1', '0,1'].sort())
    // Along the side, the 1 would sit under the 5, so that way round is out.
    expect(plays.some((p) => squaresOf(p).some((q) => q.x === 1 && q.y === 1))).toBe(false)
    expect(plays.every((p) => p.matches.length === 1 && crossPoints(p.matches) === 3)).toBe(true)
  })

  it('multiplies by the number of matches', () => {
    // A gap at 1,0 and 2,0 with a 3 on its left, and 5s on its right and above.
    const grid = [G(1, -1, 0, 0, 0, 3), G(2, 3, 0, 0, 5, 1), G(3, 2, -1, 3, 5, 2)]
    const best = crossPlays(grid, [3, 5]).find((p) => p.x === 1 && p.y === 0 && p.d === 0)!
    expect([...best.matches].sort()).toEqual([3, 5, 5])
    expect(crossPoints(best.matches)).toBe(39)
    expect(crossPoints([0, 4])).toBe(8)
    expect(crossPlays(grid, [3, 4]).some((p) => p.x === 1 && p.y === 0 && p.d === 0)).toBe(false)
  })

  it('offers each way of laying a tile once', () => {
    const keys = (sides: number[]) =>
      crossPlays([G(1, 0, 0, 0, 4, 4)], sides).map((p) => squaresOf(p).map((q) => `${q.x},${q.y}=${q.value}`).sort().join(' '))
    for (const sides of [[4, 4], [2, 4]]) expect(new Set(keys(sides)).size).toBe(keys(sides).length)
  })

  it('keeps every touching number matched for a whole match', () => {
    playOut('crossroads', 4, 5, (s) => {
      const at = new Map(s.grid.flatMap((t) => squaresOf(t).map((q) => [`${q.x},${q.y}`, { id: t.id, n: q.value }] as const)))
      expect(at.size).toBe(s.grid.length * 2)
      for (const [k, v] of at) {
        const [x, y] = k.split(',').map(Number) as [number, number]
        for (const o of [at.get(`${x + 1},${y}`), at.get(`${x},${y + 1}`)]) if (o && o.id !== v.id) expect(o.n).toBe(v.n)
      }
    })
  })

  it('scores the play and the tiles left when someone goes out', () => {
    const s = go(rig('crossroads', [[T(1, 3, 5)], [T(2, 6, 4)]], { grid: [G(9, 0, 0, 0, 1, 3)] }), { t: 'play', tile: 1, end: '2,0,0' })
    expect(s.players[0]!.score).toBe(3 + 10)
    expect(s.result).toMatchObject({ winner: 0, reason: 'out' })
  })
})

describe('whole matches', () => {
  for (const v of DOMINO_VARIANTS) {
    it(`${v.label} always finishes with a winner`, () => {
      for (let seed = 1; seed <= 24; seed++) {
        const s = playOut(v.value, 2 + (seed % 3), seed)
        expect(s.phase).toBe('over')
        expect(s.winners.length).toBeGreaterThan(0)
        expect(s.result!.rows.map((r) => r.pips)).toEqual(s.players.map((p) => handPips(p.hand)))
      }
    }, 60000)
  }

  it('never lays one tile on top of another', () => {
    let checked = 0
    let wide = 0
    let tall = 0
    for (const v of ['draw', 'block', 'fives'] as const) {
      for (let seed = 1; seed <= 120; seed++) {
        let last = 0
        playOut(v, 2 + (seed % 3), seed, (s) => {
          if (s.phase === 'play' || s.line.length === last) return
          last = s.line.length
          const { tiles } = layoutLine(s.line, s.spinner)
          checked += 1
          for (let i = 0; i < tiles.length; i++) {
            const p = tiles[i]!
            wide = Math.max(wide, Math.abs(p.x) + p.w / 2)
            tall = Math.max(tall, Math.abs(p.y) + p.h / 2)
            for (let j = 0; j < i; j++) {
              const q = tiles[j]!
              const over = Math.abs(p.x - q.x) * 2 < p.w + q.w - 0.05 && Math.abs(p.y - q.y) * 2 < p.h + q.h - 0.05
              if (over) throw new Error(`${v} seed ${seed}: tile ${j} under ${i}\n${JSON.stringify(s.line)}`)
            }
          }
        })
      }
    }
    expect(checked).toBeGreaterThan(300)
    expect(wide).toBeLessThanOrEqual(16)
    expect(tall).toBeLessThanOrEqual(10)
  }, 60000)
})

describe('tabletop board', () => {
  for (const v of DOMINO_VARIANTS) {
    it(`carries a whole ${v.label} table and stays small`, () => {
      let longest = 0
      for (let seed = 1; seed <= 6; seed++) {
        playOut(v.value, 4, seed, (s) => {
          const b = dominoPublicBoardFromState(s)
          const wire = encodeDominoPublicBoard(b)
          longest = Math.max(longest, wire.length)
          expect(decodeDominoPublicBoard(wire)).toEqual(b)
        })
      }
      expect(longest).toBeLessThan(700)
    }, 30000)
  }
})