import type { Cell } from './types'

/** Triangles sit on a grid. One points up when x + y is even. */
export const pointsUp = (x: number, y: number) => (x + y) % 2 === 0

/** Grid points of a triangle, in the same clockwise order as its corners. */
export function cornerPoints(x: number, y: number): [number, number][] {
  return pointsUp(x, y)
    ? [
        [x + 1, y],
        [x + 2, y + 1],
        [x, y + 1],
      ]
    : [
        [x, y],
        [x + 2, y],
        [x + 1, y + 1],
      ]
}

function edgeNeighbors(x: number, y: number): [number, number][] {
  return [
    [x - 1, y],
    [x + 1, y],
    [x, pointsUp(x, y) ? y + 1 : y - 1],
  ]
}

export type TrianglePlay = { x: number; y: number; r: number; corners: [number, number, number]; bridge: boolean; hexagons: number }

export const TRIANGLE_BRIDGE = 40
export const TRIANGLE_HEXAGON = 50

const key = (x: number, y: number) => `${x},${y}`

export function rotate(sides: number[], r: number): [number, number, number] {
  return [sides[r % 3]!, sides[(r + 1) % 3]!, sides[(r + 2) % 3]!]
}

/** Every place a triangle fits, with the bonuses it would earn. */
export function trianglePlays(cells: Cell[], sides: number[]): TrianglePlay[] {
  const turns = sides[0] === sides[1] && sides[1] === sides[2] ? [0] : [0, 1, 2]
  if (cells.length === 0) return [{ x: 0, y: 0, r: 0, corners: rotate(sides, 0), bridge: false, hexagons: 0 }]
  const taken = new Set(cells.map((c) => key(c.x, c.y)))
  const values = new Map<string, number>()
  const around = new Map<string, number>()
  for (const c of cells) {
    cornerPoints(c.x, c.y).forEach(([px, py], i) => {
      const k = key(px, py)
      values.set(k, c.corners[i]!)
      around.set(k, (around.get(k) ?? 0) + 1)
    })
  }
  const spots = new Map<string, [number, number]>()
  for (const c of cells) {
    for (const [x, y] of edgeNeighbors(c.x, c.y)) if (!taken.has(key(x, y))) spots.set(key(x, y), [x, y])
  }
  const out: TrianglePlay[] = []
  for (const [x, y] of spots.values()) {
    const points = cornerPoints(x, y).map(([px, py]) => key(px, py))
    const edges = edgeNeighbors(x, y).filter(([ex, ey]) => taken.has(key(ex, ey))).length
    const touching = points.filter((p) => values.has(p)).length
    const hexagons = points.filter((p) => around.get(p) === 5).length
    for (const r of turns) {
      const corners = rotate(sides, r)
      if (points.some((p, i) => values.has(p) && values.get(p) !== corners[i])) continue
      out.push({ x, y, r, corners, hexagons, bridge: hexagons === 0 && edges === 1 && touching === 3 })
    }
  }
  return out
}

export function trianglePoints(p: TrianglePlay): number {
  const sum = p.corners[0] + p.corners[1] + p.corners[2]
  return sum + p.hexagons * TRIANGLE_HEXAGON + (p.bridge ? TRIANGLE_BRIDGE : 0)
}
