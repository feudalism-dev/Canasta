import type { GridTile } from './types'

/** Which way the second half lies from the first: right, down, left, up. */
export const TURNS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

export type Square = { x: number; y: number; value: number }

/** The two squares a tile covers, `a` first. */
export function squaresOf(t: Pick<GridTile, 'x' | 'y' | 'd' | 'a' | 'b'>): [Square, Square] {
  const [dx, dy] = TURNS[t.d]!
  return [
    { x: t.x, y: t.y, value: t.a },
    { x: t.x + dx, y: t.y + dy, value: t.b },
  ]
}

export type CrossPlay = Omit<GridTile, 'id'> & {
  /** Whether each half touches the table. */
  touch: [boolean, boolean]
  /** Numbers matched, one for every pair of squares that touch. */
  matches: number[]
}

const key = (x: number, y: number) => `${x},${y}`

/** Every place a domino fits: it has to touch the table, and every square that touches has to match. */
export function crossPlays(grid: GridTile[], sides: number[]): CrossPlay[] {
  const [a, b] = sides as [number, number]
  if (!grid.length) return [{ x: 0, y: 0, d: 0, a, b, touch: [true, true], matches: [] }]
  const taken = new Map<string, number>()
  for (const t of grid) for (const q of squaresOf(t)) taken.set(key(q.x, q.y), q.value)
  const seen = new Set<string>()
  const out: CrossPlay[] = []
  const consider = (x: number, y: number, d: number) => {
    const k = `${key(x, y)},${d}`
    if (seen.has(k)) return
    seen.add(k)
    const squares = squaresOf({ x, y, d, a, b })
    if (squares.some((q) => taken.has(key(q.x, q.y)))) return
    const matches: number[] = []
    const touch: [boolean, boolean] = [false, false]
    for (const [i, q] of squares.entries()) {
      for (const [dx, dy] of TURNS) {
        const n = taken.get(key(q.x + dx, q.y + dy))
        if (n == null) continue
        if (n !== q.value) return
        matches.push(n)
        touch[i] = true
      }
    }
    if (matches.length) out.push({ x, y, d, a, b, touch, matches })
  }
  for (const t of grid) {
    for (const q of squaresOf(t)) {
      for (const [dx, dy] of TURNS) {
        const x = q.x + dx
        const y = q.y + dy
        if (taken.has(key(x, y))) continue
        TURNS.forEach(([ex, ey], d) => {
          // A double reads the same both ways, so it only needs half of the turns.
          if (q.value === a && (a !== b || d < 2)) consider(x, y, d)
          if (q.value === b) {
            if (a !== b) consider(x + ex, y + ey, (d + 2) % 4)
            else if (d < 2) consider(x - ex, y - ey, d)
          }
        })
      }
    }
  }
  return out
}

/** Plays grouped by the squares they can be started from, best score first. */
export function playsBySquare(plays: CrossPlay[]): Map<string, CrossPlay[]> {
  const out = new Map<string, CrossPlay[]>()
  for (const p of plays) {
    squaresOf(p).forEach((q, i) => {
      if (p.touch[i]) out.set(key(q.x, q.y), [...(out.get(key(q.x, q.y)) ?? []), p])
    })
  }
  for (const list of out.values()) list.sort((p, q) => crossPoints(q.matches) - crossPoints(p.matches))
  return out
}

/** The matched numbers added up, times how many there are. */
export const crossPoints = (matches: number[]) => matches.reduce((n, m) => n + m, 0) * matches.length