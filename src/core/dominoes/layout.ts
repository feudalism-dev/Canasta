import type { LineEnd, Placed } from './types'

/** One square is half a domino. `x`,`y` is the middle of the tile. */
export type LaidTile = {
  id: number
  x: number
  y: number
  w: number
  h: number
  /** Values as drawn: left then right, or top then bottom. */
  first: number
  second: number
  end: LineEnd
}

export type Box = { x: number; y: number; w: number; h: number }
type Dir = 'E' | 'W' | 'N' | 'S'
type Head = { x: number; y: number; dir: Dir; double: boolean }

const STEP: Record<Dir, [number, number]> = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }
/** Which way each arm prefers to bend, so arms curl away from each other. */
const BENDS: Record<Exclude<LineEnd, 'S'>, Record<Dir, Dir[]>> = {
  R: { E: ['S', 'N'], S: ['W', 'E'], W: ['S', 'N'], N: ['W', 'E'] },
  L: { W: ['N', 'S'], N: ['E', 'W'], E: ['N', 'S'], S: ['E', 'W'] },
  U: { N: ['E', 'W'], E: ['N', 'S'], W: ['N', 'S'], S: ['E', 'W'] },
  D: { S: ['W', 'E'], W: ['S', 'N'], E: ['S', 'N'], N: ['W', 'E'] },
}
const flat = (d: Dir) => d === 'E' || d === 'W'

type Spot = { tile: Omit<LaidTile, 'id' | 'end'>; head: Head }

/** Put a tile after `h`, heading `dir`. Leaving a vertical stretch steps past its end first, so rows keep a clear gap. */
function spotAfter(h: Head, dir: Dir, a: number, b: number): Spot {
  const double = a === b
  const [dx, dy] = STEP[dir]
  const turning = dir !== h.dir
  let sx: number
  let sy: number
  if (turning && !h.double && !flat(h.dir)) {
    const [px, py] = STEP[h.dir]
    sx = h.x + px - dx * 0.5
    sy = h.y + py - dy * 0.5
  } else {
    const reach = turning && h.double ? 1 : 0.5
    sx = h.x + dx * reach
    sy = h.y + dy * reach
  }
  const long = double ? 1 : 2
  const wide = double ? 2 : 1
  const forward = dir === 'E' || dir === 'S'
  return {
    tile: {
      x: sx + (dx * long) / 2,
      y: sy + (dy * long) / 2,
      w: flat(dir) ? long : wide,
      h: flat(dir) ? wide : long,
      first: forward ? a : b,
      second: forward ? b : a,
    },
    head: { x: sx + dx * (long - 0.5), y: sy + dy * (long - 0.5), dir, double },
  }
}

/** Clear space kept between tiles that aren't joined, so a bend never looks like a match. */
const CLEAR = 0.3

const holds = (t: Box, h: Head) => Math.abs(t.x - h.x) * 2 < t.w && Math.abs(t.y - h.y) * 2 < t.h

/** Whether `p` runs into a tile. The tile it joins on to may touch it. */
function hits(t: Box, p: Box, from: Head): boolean {
  const gap = holds(t, from) ? -0.02 : CLEAR
  return Math.abs(p.x - t.x) * 2 < p.w + t.w + gap * 2 && Math.abs(p.y - t.y) * 2 < p.h + t.h + gap * 2
}
/** Room the row may use before it bends, in half-dominoes either side of the start. The first is shaped like the felt. */
type Room = { w: number; h: number }
const ROOMS: Room[] = [
  { w: 10, h: 4.2 },
  { w: 10, h: 5.6 },
  { w: 13, h: 7 },
  { w: 18, h: 10 },
]

const inside = (t: Box, felt: Room, grow: number) => Math.abs(t.x) + t.w / 2 <= felt.w + grow && Math.abs(t.y) + t.h / 2 <= felt.h + grow

const options = (h: Head, end: Exclude<LineEnd, 'S'>): Dir[] => [h.dir, ...BENDS[end][h.dir]]

/** How many more plain tiles could follow, up to `depth`. Keeps an arm from curling into a dead end. */
function room(h: Head, end: Exclude<LineEnd, 'S'>, blocks: LaidTile[], extra: Spot['tile'][], felt: Room, grow: number, depth: number): number {
  if (depth === 0) return 0
  let best = 0
  for (const dir of options(h, end)) {
    const next = spotAfter(h, dir, 0, 1)
    if (!inside(next.tile, felt, grow) || blocks.some((t) => hits(t, next.tile, h))) continue
    if (extra.some((t) => hits(t, next.tile, h))) continue
    best = Math.max(best, 1 + room(next.head, end, blocks, [...extra, next.tile], felt, grow, depth - 1))
    if (best === depth) break
  }
  return best
}

type Arm = Exclude<LineEnd, 'S'>

/** The first direction that leaves this arm, and every other one, space to carry on. Null when it is boxed in. */
function choose(heads: Map<Arm, Head>, end: Arm, a: number, b: number, blocks: LaidTile[], felt: Room): Spot | null {
  const h = heads.get(end)!
  const others = [...heads].filter(([e]) => e !== end)
  // A double is allowed to poke out a little, since it can't bend.
  const edge = a === b ? 1 : 0
  for (let grow = 0; grow <= 24; grow += 1) {
    let best: Spot | null = null
    let most = -1
    for (const dir of options(h, end)) {
      const spot = spotAfter(h, dir, a, b)
      if (!inside(spot.tile, felt, grow + edge) || blocks.some((t) => hits(t, spot.tile, h))) continue
      let space = room(spot.head, end, blocks, [spot.tile], felt, grow + edge, 4)
      for (const [e, other] of others) space = Math.min(space, room(other, e, blocks, [spot.tile], felt, grow + 1, 2) * 2)
      if (space === 4) return spot
      if (space > most) {
        most = space
        best = spot
      }
    }
    if (best && (most >= 2 || grow === 24)) return best
  }
  return null
}
const straight = (heads: Map<Arm, Head>, end: Arm, a: number, b: number) => spotAfter(heads.get(end)!, heads.get(end)!.dir, a, b)

/**
 * Lay the row out in play order. Each tile's place depends only on the ones before it, so tiles already
 * down stay put. In the rare case that an arm gets boxed in, the row is laid again with more room.
 */
export function layoutLine(line: Placed[], spinner: number | null) {
  for (const felt of ROOMS) {
    const laid = layIn(felt, line, spinner)
    if (laid) return laid
  }
  return layIn(ROOMS[ROOMS.length - 1]!, line, spinner, true)!
}

function layIn(felt: Room, line: Placed[], spinner: number | null, force = false) {
  const tiles: LaidTile[] = []
  const heads = new Map<Arm, Head>()
  const add = (p: Placed) => {
    if (p.end === 'S') {
      const double = p.a === p.b
      tiles.push({ id: p.id, x: 0, y: 0, w: double ? 1 : 2, h: double ? 2 : 1, first: p.a, second: p.b, end: 'S' })
      heads.set('R', { x: double ? 0 : 0.5, y: 0, dir: 'E', double })
      heads.set('L', { x: double ? 0 : -0.5, y: 0, dir: 'W', double })
    } else {
      const spot = choose(heads, p.end, p.a, p.b, tiles, felt) ?? (force ? straight(heads, p.end, p.a, p.b) : null)
      if (!spot) return false
      tiles.push({ ...spot.tile, id: p.id, end: p.end })
      heads.set(p.end, spot.head)
    }
    if (p.id === spinner) {
      const at = tiles[tiles.length - 1]!
      const along = at.h === 2
      // Up and down run off the ends of the spinner, whichever way it lies.
      heads.set('U', along ? { x: at.x, y: at.y - 0.5, dir: 'N', double: false } : { x: at.x + 0.5, y: at.y, dir: 'E', double: false })
      heads.set('D', along ? { x: at.x, y: at.y + 0.5, dir: 'S', double: false } : { x: at.x - 0.5, y: at.y, dir: 'W', double: false })
    }
    return true
  }
  for (const p of line) if (!add(p)) return null
  return {
    tiles,
    /** Where a tile showing `a` then `b` would go. */
    ghost: (end: Arm, a: number, b: number): Box & { first: number; second: number } =>
      (choose(heads, end, a, b, tiles, felt) ?? straight(heads, end, a, b)).tile,
  }
}

export function boundsOf(rects: Box[], minW: number, minH: number, pad = 0.6): Box {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const r of rects) {
    x0 = Math.min(x0, r.x - r.w / 2)
    y0 = Math.min(y0, r.y - r.h / 2)
    x1 = Math.max(x1, r.x + r.w / 2)
    y1 = Math.max(y1, r.y + r.h / 2)
  }
  if (!rects.length) x0 = y0 = x1 = y1 = 0
  const w = Math.max(minW, x1 - x0 + pad * 2)
  const h = Math.max(minH, y1 - y0 + pad * 2)
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h }
}
