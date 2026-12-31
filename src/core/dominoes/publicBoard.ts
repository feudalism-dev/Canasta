import { clipWire } from '../table/winners'
import { endsTotal } from './engine'
import type { Cell, DominoPhase, DominoState, DominoVariant, GridTile, LineEnd, Placed, Train } from './types'
import { DOMINO_VARIANTS, isLineGame } from './variants'

export type DominoPublicEvent = {
  seat: number
  kind: 'play' | 'draw' | 'pass' | 'deal'
  sides: number[]
  points: number
  note: string
}

/** What everyone at the table can see. Tile ids are just their play order. */
export type DominoPublicBoard = {
  variant: DominoVariant
  goal: number
  round: number
  phase: DominoPhase
  currentSeat: number
  stock: number
  line: Placed[]
  spinner: number | null
  ends: number
  engine: number | null
  trains: Train[]
  mustCover: number | null
  cells: Cell[]
  grid: GridTile[]
  last: DominoPublicEvent | null
  /** Who won the round just played, or null for a tie. */
  roundWinner: number | null
  players: { name: string; seat: number; score: number; hand: number; gained: number }[]
}

export function dominoPublicBoardFromState(s: DominoState): DominoPublicBoard {
  const seatOf = (i: number) => s.players[i]?.seat ?? i
  const last = s.events[s.events.length - 1]
  const spin = s.line.findIndex((p) => p.id === s.spinner)
  return {
    variant: s.config.variant,
    goal: s.config.goal,
    round: s.round,
    phase: s.phase,
    currentSeat: seatOf(s.current),
    stock: s.stock.length,
    line: s.line.map((p, id) => ({ ...p, id })),
    spinner: spin < 0 ? null : spin,
    ends: s.config.variant === 'fives' ? endsTotal(s) : 0,
    engine: s.engine,
    trains: s.trains.map((t) => ({ owner: t.owner < 0 ? -1 : seatOf(t.owner), open: t.open, tiles: t.tiles.map((x, id) => ({ ...x, id })) })),
    mustCover: s.mustCover,
    cells: s.cells.map((c, id) => ({ ...c, id })),
    grid: s.grid.map((t, id) => ({ ...t, id })),
    last: last
      ? { seat: seatOf(last.player), kind: last.kind, sides: last.sides ?? [], points: last.points, note: last.note }
      : null,
    roundWinner: s.result?.winner == null ? null : seatOf(s.result.winner),
    players: s.players.map((p) => ({ name: clipWire(p.name, 16), seat: p.seat, score: p.score, hand: p.hand.length, gained: p.gained })),
  }
}

const VARIANT_CODES = DOMINO_VARIANTS.map((v) => v.value)
const PHASES: DominoPhase[] = ['play', 'roundEnd', 'over']
const KINDS: DominoPublicEvent['kind'][] = ['play', 'draw', 'pass', 'deal']
const b36 = (n: number) => n.toString(36)
const un = (ch: string | undefined) => parseInt(ch ?? '0', 36) || 0
const orDash = (n: number | null) => (n == null ? '-' : String(n))
const unDash = (s: string | undefined) => (!s || s === '-' ? null : Number(s))
/** Grid places can be negative, so they are shifted to fit two characters. */
const SHIFT = 600
const place = (n: number) => b36(n + SHIFT).padStart(2, '0')

/** D1~variant~goal~round~phase~seat~stock~spinner~ends~engine~mustCover~roundWinner~last^tiles^players */
export function encodeDominoPublicBoard(b: DominoPublicBoard): string {
  const e = b.last
  const head = [
    'D1',
    VARIANT_CODES.indexOf(b.variant),
    b.goal,
    b.round,
    PHASES.indexOf(b.phase),
    b.currentSeat,
    b.stock,
    orDash(b.spinner),
    b.ends,
    orDash(b.engine),
    orDash(b.mustCover),
    orDash(b.roundWinner),
    e ? [e.seat, KINDS.indexOf(e.kind), e.sides.map(b36).join('') || '-', e.points, clipWire(e.note, 16)].join('*') : '-',
  ].join('~')
  const tiles =
    b.variant === 'mexican'
      ? b.trains.map((t) => `${t.owner < 0 ? 'm' : t.owner}${t.open ? 1 : 0}${t.tiles.map((x) => b36(x.b)).join('')}`).join(';')
      : b.variant === 'triangle'
        ? b.cells.map((c) => place(c.x) + place(c.y) + c.corners.join('')).join('')
        : b.variant === 'crossroads'
          ? b.grid.map((t) => place(t.x) + place(t.y) + t.d + t.a + t.b).join('')
          : b.line.map((p) => p.end + b36(p.a) + b36(p.b)).join('')
  const players = b.players.map((p) => [p.name, p.seat, p.score, p.hand, p.gained].join(':')).join(',')
  return `${head}^${tiles}^${players}`
}

export const isDominoBoardPayload = (raw: string) => raw.startsWith('D1~')

const chunks = (s: string, n: number) => Array.from({ length: Math.floor(s.length / n) }, (_, i) => s.slice(i * n, (i + 1) * n))

export function decodeDominoPublicBoard(raw: string): DominoPublicBoard | null {
  const [headPart = '', tiles = '', playersPart = ''] = raw.split('^')
  const h = headPart.split('~')
  const variant = VARIANT_CODES[Number(h[1])]
  if (h[0] !== 'D1' || h.length < 13 || !variant) return null
  const engine = unDash(h[9])
  const e = h[12] === '-' ? null : h[12]!.split('*')
  return {
    variant,
    goal: Number(h[2]) || 0,
    round: Number(h[3]) || 1,
    phase: PHASES[Number(h[4])] ?? 'play',
    currentSeat: Number(h[5]) || 0,
    stock: Number(h[6]) || 0,
    spinner: unDash(h[7]),
    ends: Number(h[8]) || 0,
    engine,
    mustCover: unDash(h[10]),
    roundWinner: unDash(h[11]),
    last: e
      ? {
          seat: Number(e[0]) || 0,
          kind: KINDS[Number(e[1])] ?? 'deal',
          sides: e[2] === '-' ? [] : [...e[2]!].map(un),
          points: Number(e[3]) || 0,
          note: e[4] ?? '',
        }
      : null,
    line:
      !isLineGame(variant)
        ? []
        : chunks(tiles, 3).map((t, id) => ({ id, end: t[0] as LineEnd, a: un(t[1]), b: un(t[2]) })),
    trains:
      variant !== 'mexican'
        ? []
        : tiles
            .split(';')
            .filter(Boolean)
            .map((t) => {
              let from = engine ?? 0
              return {
                owner: t[0] === 'm' ? -1 : Number(t[0]) || 0,
                open: t[1] === '1',
                tiles: [...t.slice(2)].map((ch, id) => {
                  const a = from
                  from = un(ch)
                  return { id, a, b: from }
                }),
              }
            }),
    cells:
      variant !== 'triangle'
        ? []
        : chunks(tiles, 7).map((t, id) => ({
            id,
            x: parseInt(t.slice(0, 2), 36) - SHIFT,
            y: parseInt(t.slice(2, 4), 36) - SHIFT,
            corners: [un(t[4]), un(t[5]), un(t[6])] as [number, number, number],
          })),
    grid:
      variant !== 'crossroads'
        ? []
        : chunks(tiles, 7).map((t, id) => ({
            id,
            x: parseInt(t.slice(0, 2), 36) - SHIFT,
            y: parseInt(t.slice(2, 4), 36) - SHIFT,
            d: un(t[4]),
            a: un(t[5]),
            b: un(t[6]),
          })),
    players: playersPart
      .split(',')
      .filter(Boolean)
      .map((tok) => {
        const p = tok.split(':')
        return { name: p[0] || '', seat: Number(p[1]) || 0, score: Number(p[2]) || 0, hand: Number(p[3]) || 0, gained: Number(p[4]) || 0 }
      }),
  }
}
