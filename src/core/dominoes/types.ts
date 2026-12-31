/** Dominoes & More: Draw, Block, All Fives, Mexican Train, Triangle Dominoes and Crossroads. */

export type DominoVariant = 'draw' | 'block' | 'fives' | 'mexican' | 'triangle' | 'crossroads'

export type DominoConfig = {
  variant: DominoVariant
  /** Target score, or the number of rounds in Mexican Train. */
  goal: number
}

/** Two sides for a domino, three (clockwise, lowest first) for a triangle. Hidden tiles have none. */
export type Tile = { id: number; sides: number[] }

/** A domino on the table. `a` faces back toward the start of its row, `b` faces out. */
export type Placed = { id: number; a: number; b: number; end: LineEnd }

/** Row ends in Draw, Block and All Fives. `S` is the first tile. */
export type LineEnd = 'S' | 'L' | 'R' | 'U' | 'D'

export type Train = {
  /** Player index, or -1 for the Mexican Train anyone may use. */
  owner: number
  tiles: { id: number; a: number; b: number }[]
  open: boolean
}

/** A triangle on the grid. Corners run clockwise: top, right, left when it points up; left, right, bottom when down. */
export type Cell = { id: number; x: number; y: number; corners: [number, number, number] }

/** Crossroads: a domino on the square grid. `a` covers `x`,`y` and `b` the square `d` quarter turns clockwise from the right. */
export type GridTile = { id: number; x: number; y: number; d: number; a: number; b: number }

export type DominoPlayer = {
  id: string
  name: string
  seat: number
  isBot: boolean
  hand: Tile[]
  score: number
  /** Points gained since this round was dealt. */
  gained: number
}

export type DominoEvent = {
  seq: number
  player: number
  kind: 'play' | 'draw' | 'pass' | 'deal'
  /** The tile played. A drawn tile is never named. */
  sides?: number[]
  tileId?: number
  end?: string
  points: number
  /** Why the points were scored, or what changed: "bridge", "train open". */
  note: string
}

export type DominoRow = {
  player: number
  left: Tile[]
  pips: number
  /** Change to the match score over the whole round. */
  delta: number
  /** The part of `delta` awarded when the round ended. */
  bonus: number
  total: number
}

export type DominoResult = {
  /** Who won the round, or null when it was a tie. */
  winner: number | null
  reason: 'out' | 'blocked'
  rows: DominoRow[]
}

export type DominoPhase = 'play' | 'roundEnd' | 'over'

export type DominoState = {
  config: DominoConfig
  players: DominoPlayer[]
  stock: Tile[]
  /** Dominoes in the order they were played. */
  line: Placed[]
  /** All Fives: the first double, which can be built on all four sides. */
  spinner: number | null
  /** Mexican Train: the double in the middle that every train starts from. */
  engine: number | null
  trains: Train[]
  /** Mexican Train: index of the train ending in an uncovered double. */
  mustCover: number | null
  cells: Cell[]
  grid: GridTile[]
  phase: DominoPhase
  current: number
  round: number
  /** Tiles drawn so far this turn. */
  drawn: number
  /** The only tile that may open the round, or null for a free choice. */
  lead: number | null
  /** Passes in a row with nothing left to draw. */
  passes: number
  events: DominoEvent[]
  result: DominoResult | null
  winners: string[]
}

export type DominoPlay = {
  tile: number
  /** A row end, `T<n>` for a train, `x,y,r` for a triangle, or `x,y,d` in Crossroads. */
  end: string
  points: number
}

export type DominoMove = { t: 'play'; tile: number; end: string } | { t: 'draw' } | { t: 'pass' } | { t: 'next' }

export type DominoOutcome = { ok: true; state: DominoState } | { ok: false; error: string }

export type Rng = () => number
