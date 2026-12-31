import { crossPlays, crossPoints } from './crossroads'
import { trianglePlays, trianglePoints } from './triangle'
import type {
  DominoConfig,
  DominoEvent,
  DominoMove,
  DominoOutcome,
  DominoPlay,
  DominoResult,
  DominoState,
  LineEnd,
  Placed,
  Rng,
  Tile,
} from './types'
import { DOMINO_MAX_PLAYERS, handSize, isLineGame, lowWins, normalizeDominoConfig } from './variants'

const EVENTS_KEPT = 24
const TRIANGLE_DRAWS = 3

export const isDouble = (sides: number[]) => sides.length === 2 && sides[0] === sides[1]
export const isTriple = (sides: number[]) => sides.length === 3 && sides[0] === sides[1] && sides[1] === sides[2]
export const tilePips = (t: Tile) => t.sides.reduce((s, n) => s + n, 0)
export const handPips = (hand: Tile[]) => hand.reduce((s, t) => s + tilePips(t), 0)

/** The full set for a game: 28 dominoes, 91 for Mexican Train, or 56 triangles. */
export function fullSet(config: DominoConfig): Tile[] {
  const out: Tile[] = []
  if (config.variant === 'triangle') {
    for (let a = 0; a <= 5; a++) for (let b = a; b <= 5; b++) for (let c = b; c <= 5; c++) out.push({ id: out.length, sides: [a, b, c] })
    return out
  }
  const high = config.variant === 'mexican' ? 12 : 6
  for (let a = 0; a <= high; a++) for (let b = a; b <= high; b++) out.push({ id: out.length, sides: [a, b] })
  return out
}

function shuffle(tiles: Tile[], rng: Rng): Tile[] {
  const out = [...tiles]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

function emit(s: DominoState, e: Omit<DominoEvent, 'seq' | 'player' | 'points' | 'note'> & Partial<DominoEvent>) {
  const seq = (s.events[s.events.length - 1]?.seq ?? 0) + 1
  s.events = [...s.events.slice(1 - EVENTS_KEPT), { player: s.current, points: 0, note: '', ...e, seq }]
}

/* ---------- Row games ---------- */

export type OpenEnd = { end: Exclude<LineEnd, 'S'>; value: number; last: Placed }

const lastAt = (line: Placed[], end: LineEnd) => {
  for (let i = line.length - 1; i >= 0; i--) if (line[i]!.end === end) return line[i]
  return undefined
}

/**
 * Where the row can grow. In All Fives the spinner may sit inside an arm: the first double
 * played is the spinner, and tiles above and below it wait until both of its sides are covered.
 */
export function openEnds(s: Pick<DominoState, 'line' | 'spinner'>): OpenEnd[] {
  const root = s.line[0]
  if (!root) return []
  const left = lastAt(s.line, 'L')
  const right = lastAt(s.line, 'R')
  const out: OpenEnd[] = [
    { end: 'L', value: left ? left.b : root.a, last: left ?? root },
    { end: 'R', value: right ? right.b : root.b, last: right ?? root },
  ]
  const spin = s.spinner == null ? undefined : s.line.find((p) => p.id === s.spinner)
  if (spin && spinnerCovered(s.line, spin)) {
    for (const end of ['U', 'D'] as const) {
      const last = lastAt(s.line, end) ?? spin
      out.push({ end, value: last.b, last })
    }
  }
  return out
}

function spinnerCovered(line: Placed[], spin: Placed): boolean {
  if (spin.end === 'S') return Boolean(lastAt(line, 'L') && lastAt(line, 'R'))
  return lastAt(line, spin.end)!.id !== spin.id
}

/** All Fives: what the open ends add up to. A double at an end counts both halves. */
export function endsTotal(s: Pick<DominoState, 'line' | 'spinner'>): number {
  const root = s.line[0]
  if (!root) return 0
  if (s.line.length === 1) return root.a + root.b
  let sum = 0
  for (const e of openEnds(s)) {
    // Bare spinner sides above and below are not ends yet.
    if ((e.end === 'U' || e.end === 'D') && e.last.id === s.spinner) continue
    sum += e.last.a === e.last.b ? e.value * 2 : e.value
  }
  return sum
}

function placeLine(s: DominoState, tile: Tile, end: string) {
  const [x, y] = tile.sides as [number, number]
  if (s.line.length === 0) s.line = [{ id: tile.id, a: x, b: y, end: 'S' }]
  else {
    const at = openEnds(s).find((e) => e.end === end)!
    s.line = [...s.line, { id: tile.id, a: at.value, b: x === at.value ? y : x, end: at.end }]
  }
  if (s.config.variant === 'fives' && s.spinner == null && x === y) s.spinner = tile.id
}

const fivesPoints = (line: Placed[], spinner: number | null) => {
  const sum = endsTotal({ line, spinner })
  return sum % 5 === 0 ? sum : 0
}

function linePlays(s: DominoState, tile: Tile): DominoPlay[] {
  const spots = s.line.length === 0 ? ['S'] : openEnds(s).filter((e) => tile.sides.includes(e.value)).map((e) => e.end as string)
  return spots.map((end) => {
    if (s.config.variant !== 'fives') return { tile: tile.id, end, points: 0 }
    const trial = { ...s }
    placeLine(trial, tile, end)
    return { tile: tile.id, end, points: fivesPoints(trial.line, trial.spinner) }
  })
}

/* ---------- Mexican Train ---------- */

export function trainEnd(s: Pick<DominoState, 'trains' | 'engine'>, i: number): number {
  const t = s.trains[i]!
  return t.tiles[t.tiles.length - 1]?.b ?? s.engine ?? 0
}

/** Trains a player may build on right now. */
export function trainsFor(s: DominoState, player: number): number[] {
  if (s.mustCover != null) return [s.mustCover]
  return s.trains.flatMap((t, i) => (t.owner === -1 || t.owner === player || t.open ? [i] : []))
}

/* ---------- Shared ---------- */

/** Every legal play for a player's hand, as if it were their turn. */
export function legalPlays(s: DominoState, player = s.current): DominoPlay[] {
  const hand = s.players[player]?.hand ?? []
  const v = s.config.variant
  return hand.flatMap((tile): DominoPlay[] => {
    if (!tile.sides.length || (s.lead != null && tile.id !== s.lead)) return []
    if (v === 'triangle') {
      return trianglePlays(s.cells, tile.sides).map((p) => ({
        tile: tile.id,
        end: `${p.x},${p.y},${p.r}`,
        points: s.cells.length ? trianglePoints(p) : openingPoints(tile.sides),
      }))
    }
    if (v === 'crossroads') {
      return crossPlays(s.grid, tile.sides).map((p) => ({ tile: tile.id, end: `${p.x},${p.y},${p.d}`, points: crossPoints(p.matches) }))
    }
    if (v === 'mexican') {
      return trainsFor(s, player)
        .filter((i) => tile.sides.includes(trainEnd(s, i)))
        .map((i) => ({ tile: tile.id, end: `T${i}`, points: 0 }))
    }
    return linePlays(s, tile)
  })
}

/** A triple opens for 10 extra, and triple zero for 40. */
function openingPoints(sides: number[]): number {
  const sum = sides[0]! + sides[1]! + sides[2]!
  return sum + (isTriple(sides) ? (sum === 0 ? 40 : 10) : 0)
}

export function canDraw(s: DominoState): boolean {
  if (s.phase !== 'play' || s.stock.length === 0 || s.config.variant === 'block') return false
  if (s.config.variant === 'mexican') return s.drawn < 1
  if (s.config.variant === 'triangle') return s.drawn < TRIANGLE_DRAWS
  return true
}

function deal(s: DominoState, starter: number | null, rng: Rng) {
  const v = s.config.variant
  let set = fullSet(s.config)
  s.engine = null
  s.trains = []
  if (v === 'mexican') {
    const high = 12 - ((s.round - 1) % 13)
    s.engine = high
    set = set.filter((t) => !(isDouble(t.sides) && t.sides[0] === high))
    s.trains = [...s.players.map((_, owner) => ({ owner, tiles: [], open: false })), { owner: -1, tiles: [], open: true }]
  }
  const size = handSize(v, s.players.length)
  const pile = shuffle(set, rng)
  s.players = s.players.map((p, i) => ({ ...p, hand: pile.slice(i * size, (i + 1) * size), gained: 0 }))
  s.stock = pile.slice(s.players.length * size)
  s.line = []
  s.cells = []
  s.grid = []
  s.spinner = null
  s.mustCover = null
  s.phase = 'play'
  s.drawn = 0
  s.passes = 0
  s.lead = null
  s.result = null
  if (starter != null) s.current = starter
  else {
    const best = openingTile(s)
    s.current = best.player
    s.lead = best.tile.id
  }
  emit(s, { kind: 'deal' })
}

/** The first round opens with the highest double (or triple), or the heaviest tile when nobody has one. */
function openingTile(s: DominoState): { player: number; tile: Tile } {
  const rank = (t: Tile) => (isDouble(t.sides) || isTriple(t.sides) ? 1000 : 0) + tilePips(t)
  let best = { player: 0, tile: s.players[0]!.hand[0]! }
  s.players.forEach((p, player) => {
    for (const tile of p.hand) if (rank(tile) > rank(best.tile)) best = { player, tile }
  })
  return best
}

export function createDominoes(
  roster: { id: string; name: string; seat: number; isBot: boolean }[],
  config: Partial<DominoConfig> = {},
  rng: Rng = Math.random,
): DominoState {
  const cfg = normalizeDominoConfig(config)
  const s: DominoState = {
    config: cfg,
    players: roster.slice(0, DOMINO_MAX_PLAYERS).map((r) => ({ ...r, hand: [], score: 0, gained: 0 })),
    stock: [],
    line: [],
    spinner: null,
    engine: null,
    trains: [],
    mustCover: null,
    cells: [],
    grid: [],
    phase: 'play',
    current: 0,
    round: 1,
    drawn: 0,
    lead: null,
    passes: 0,
    events: [],
    result: null,
    winners: [],
  }
  // Nobody holds the engine in Mexican Train, so the first starter is drawn at random.
  deal(s, cfg.variant === 'mexican' ? Math.floor(rng() * s.players.length) : null, rng)
  return s
}

function award(s: DominoState, player: number, points: number) {
  s.players = s.players.map((p, i) => (i === player ? { ...p, score: p.score + points, gained: p.gained + points } : p))
}

function endRound(s: DominoState, out: number | null) {
  const v = s.config.variant
  const pips = s.players.map((p) => handPips(p.hand))
  const low = Math.min(...pips)
  const lightest = pips.flatMap((n, i) => (n === low ? [i] : []))
  const winner = out ?? (lightest.length === 1 ? lightest[0]! : null)
  const bonus = s.players.map(() => 0)
  const total = pips.reduce((a, b) => a + b, 0)
  if (v === 'mexican') pips.forEach((n, i) => (bonus[i] = n))
  else if (winner != null) {
    // The winner's own tiles come off when the round was blocked.
    let points = Math.max(0, total - (out == null ? 2 : 1) * pips[winner]!)
    if (v === 'fives') points = Math.round(points / 5) * 5
    if (v === 'triangle' && out != null) points += 25
    bonus[winner] = points
  }
  bonus.forEach((n, i) => n && award(s, i, n))
  const rows: DominoResult['rows'] = s.players.map((p, i) => ({
    player: i,
    left: p.hand,
    pips: pips[i]!,
    delta: p.gained,
    bonus: bonus[i]!,
    total: p.score,
  }))
  s.result = { winner, reason: out == null ? 'blocked' : 'out', rows }
  s.mustCover = null
  s.lead = null
  const scores = s.players.map((p) => p.score)
  const over = v === 'mexican' ? s.round >= s.config.goal : Math.max(...scores) >= s.config.goal
  s.phase = over ? 'over' : 'roundEnd'
  if (over) {
    const best = lowWins(v) ? Math.min(...scores) : Math.max(...scores)
    s.winners = s.players.filter((p) => p.score === best).map((p) => p.id)
  }
}

function nextTurn(s: DominoState) {
  s.current = (s.current + 1) % s.players.length
  s.drawn = 0
}

export function applyDominoMove(state: DominoState, move: DominoMove, rng: Rng = Math.random): DominoOutcome {
  if (state.phase === 'over') return { ok: false, error: 'The match is over.' }
  const s: DominoState = { ...state }
  const v = s.config.variant

  if (move.t === 'next') {
    if (s.phase !== 'roundEnd') return { ok: false, error: 'This round is still going.' }
    const starter = s.result?.winner ?? (s.current + 1) % s.players.length
    s.round += 1
    deal(s, starter, rng)
    return { ok: true, state: s }
  }
  if (s.phase !== 'play') return { ok: false, error: 'Deal the next round first.' }

  const me = s.players[s.current]!
  const plays = legalPlays(s)

  if (move.t === 'draw') {
    if (v === 'block') return { ok: false, error: 'There is no drawing in Block.' }
    if (plays.length) return { ok: false, error: 'You already have a tile that fits.' }
    if (!canDraw(s)) return { ok: false, error: s.stock.length ? 'You can’t draw again this turn.' : 'The draw pile is empty.' }
    const [tile, ...rest] = s.stock
    s.stock = rest
    s.players = s.players.map((p, i) => (i === s.current ? { ...p, hand: [...p.hand, tile!] } : p))
    s.drawn += 1
    s.passes = 0
    if (v === 'triangle') award(s, s.current, -5)
    emit(s, { kind: 'draw', points: v === 'triangle' ? -5 : 0 })
    return { ok: true, state: s }
  }

  if (move.t === 'pass') {
    if (plays.length) return { ok: false, error: 'You have a tile that fits.' }
    if (canDraw(s)) return { ok: false, error: 'Draw a tile first.' }
    let note = ''
    if (v === 'mexican') {
      const mine = s.trains[s.current]!
      if (!mine.open) note = 'train open'
      s.trains = s.trains.map((t, i) => (i === s.current ? { ...t, open: true } : t))
    }
    if (v === 'triangle') award(s, s.current, -10)
    emit(s, { kind: 'pass', points: v === 'triangle' ? -10 : 0, note })
    s.passes = s.stock.length && v !== 'block' ? 0 : s.passes + 1
    if (s.passes >= s.players.length && s.players.every((_, i) => legalPlays(s, i).length === 0)) {
      endRound(s, null)
      return { ok: true, state: s }
    }
    nextTurn(s)
    return { ok: true, state: s }
  }

  const tile = me.hand.find((t) => t.id === move.tile)
  if (!tile) return { ok: false, error: 'That tile isn’t in your hand.' }
  if (s.lead != null && tile.id !== s.lead) return { ok: false, error: `The ${tile.sides.length === 3 ? 'highlighted' : 'highest'} tile has to start this round.` }
  const play = plays.find((p) => p.tile === move.tile && p.end === move.end)
  if (!play) {
    return { ok: false, error: s.mustCover != null ? 'The open double has to be covered first.' : 'That tile doesn’t fit there.' }
  }

  s.players = s.players.map((p, i) => (i === s.current ? { ...p, hand: p.hand.filter((t) => t.id !== tile.id) } : p))
  s.passes = 0
  s.lead = null
  let note = ''
  let again = false
  if (isLineGame(v)) {
    placeLine(s, tile, play.end)
    if (play.points) note = `ends make ${play.points}`
  } else if (v === 'mexican') {
    const at = Number(play.end.slice(1))
    const from = trainEnd(s, at)
    const [x, y] = tile.sides as [number, number]
    const placed = { id: tile.id, a: from, b: x === from ? y : x }
    s.trains = s.trains.map((t, i) =>
      i === at ? { ...t, tiles: [...t.tiles, placed], open: t.owner === s.current ? false : t.open } : t,
    )
    s.mustCover = null
    if (x === y) {
      s.mustCover = at
      s.drawn = 0
      again = true
      note = 'double'
    }
  } else if (v === 'crossroads') {
    const [x, y, d] = play.end.split(',').map(Number) as [number, number, number]
    const spot = crossPlays(s.grid, tile.sides).find((p) => p.x === x && p.y === y && p.d === d)!
    if (spot.matches.length > 1) note = `${spot.matches.length} matches`
    s.grid = [...s.grid, { id: tile.id, x, y, d, a: spot.a, b: spot.b }]
  } else {
    const [x, y, r] = play.end.split(',').map(Number) as [number, number, number]
    const spot = trianglePlays(s.cells, tile.sides).find((p) => p.x === x && p.y === y && p.r === r)!
    if (spot.hexagons) note = spot.hexagons > 1 ? 'double hexagon' : 'hexagon'
    else if (spot.bridge) note = 'bridge'
    s.cells = [...s.cells, { id: tile.id, x, y, corners: spot.corners }]
  }
  if (play.points) award(s, s.current, play.points)
  emit(s, { kind: 'play', sides: tile.sides, tileId: tile.id, end: play.end, points: play.points, note })

  if (s.players[s.current]!.hand.length === 0) {
    endRound(s, s.current)
    return { ok: true, state: s }
  }
  if (!again) nextTurn(s)
  return { ok: true, state: s }
}

/** What one player is allowed to see. Everyone's tiles are shown once the round ends. */
export function projectDominoes(s: DominoState, viewerId: string): DominoState {
  const hide = (n: number): Tile[] => Array.from({ length: n }, (_, i) => ({ id: -1 - i, sides: [] }))
  return {
    ...s,
    stock: hide(s.stock.length),
    lead: s.players[s.current]?.id === viewerId ? s.lead : null,
    players: s.phase === 'play' ? s.players.map((p) => (p.id === viewerId ? p : { ...p, hand: hide(p.hand.length) })) : s.players,
  }
}
