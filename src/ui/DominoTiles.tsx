import { useMemo, type KeyboardEvent } from 'react'
import { TURNS, crossPoints, squaresOf, type CrossPlay } from '../core/dominoes/crossroads'
import { boundsOf, layoutLine, type Box } from '../core/dominoes/layout'
import { cornerPoints, pointsUp } from '../core/dominoes/triangle'
import type { Cell, GridTile, LineEnd, Placed, Train } from '../core/dominoes/types'
import { useSize } from './useSize'
import '../styles/dominoes.css'

/** Pip places in half-tile units, for a half whose tile stands upright. */
const S = 0.26
const PIPS: Record<number, [number, number][]> = {
  0: [],
  1: [[0, 0]],
  2: [[-S, -S], [S, S]],
  3: [[-S, -S], [0, 0], [S, S]],
  4: [[-S, -S], [S, -S], [-S, S], [S, S]],
  5: [[-S, -S], [S, -S], [0, 0], [-S, S], [S, S]],
  6: [[-S, -S], [S, -S], [-S, 0], [S, 0], [-S, S], [S, S]],
}

function Half({ value, x, y, flat, numerals }: { value: number; x: number; y: number; flat: boolean; numerals?: boolean }) {
  if (numerals)
    return (
      <text x={x} y={y} className={`dm-num n-${value}`}>
        {value}
      </text>
    )
  return (
    <>
      {PIPS[value]?.map(([px, py], i) => (
        <circle key={i} className="dm-pip" cx={x + (flat ? -py : px)} cy={y + (flat ? px : py)} r={0.105} />
      ))}
    </>
  )
}

type TileProps = Box & { first: number; second: number; numerals?: boolean; className?: string }

/** A domino in a drawing, centered on `x`,`y`. One unit is half a tile. */
function Tile({ x, y, w, h, first, second, numerals, className = '' }: TileProps) {
  const flat = w > h
  const i = 0.035
  return (
    <g className={`dm-tile ${className}`} transform={`translate(${x} ${y})`}>
      <rect className="dm-edge" x={-w / 2 + i} y={-h / 2 + i + 0.05} width={w - i * 2} height={h - i * 2} rx={0.16} />
      <rect className="dm-face" x={-w / 2 + i} y={-h / 2 + i} width={w - i * 2} height={h - i * 2 - 0.04} rx={0.16} />
      <line className="dm-split" x1={flat ? 0 : -0.36} y1={flat ? -0.36 : 0} x2={flat ? 0 : 0.36} y2={flat ? 0.36 : 0} />
      <Half value={first} x={flat ? -0.5 : 0} y={flat ? 0 : -0.5} flat={flat} numerals={numerals} />
      <Half value={second} x={flat ? 0.5 : 0} y={flat ? 0 : 0.5} flat={flat} numerals={numerals} />
    </g>
  )
}

/** One domino or triangle on its own, for the rack and the results. */
export function TileFace({ sides, numerals, flat }: { sides: number[]; numerals?: boolean; flat?: boolean }) {
  if (sides.length === 3)
    return (
      <svg className="dm-svg" viewBox="-0.03 -0.03 2.06 1.8" aria-hidden>
        <Triangle x={0} y={0} corners={sides as [number, number, number]} />
      </svg>
    )
  if (sides.length === 2)
    return (
      <svg className="dm-svg" viewBox={flat ? '-1 -0.5 2 1.02' : '-0.5 -1 1 2.02'} aria-hidden>
        <Tile x={0} y={0} w={flat ? 2 : 1} h={flat ? 1 : 2} first={sides[0]!} second={sides[1]!} numerals={numerals} />
      </svg>
    )
  return (
    <svg className="dm-svg" viewBox="-0.5 -1 1 2.02" aria-hidden>
      <g className="dm-tile is-back">
        <rect className="dm-edge" x={-0.465} y={-0.915} width={0.93} height={1.93} rx={0.16} />
        <rect className="dm-face" x={-0.465} y={-0.965} width={0.93} height={1.89} rx={0.16} />
        <rect className="dm-inlay" x={-0.3} y={-0.8} width={0.6} height={1.56} rx={0.08} />
      </g>
    </svg>
  )
}

function target(label: string, act: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: act,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      act()
    },
  }
}

const boxOf = (b: Box) => `${b.x} ${b.y} ${b.w} ${b.h}`

/** Grow the view in steps, so it doesn't creep with every tile. */
function steady(b: Box, step = 1): Box {
  const x = Math.floor(b.x / step) * step
  const y = Math.floor(b.y / step) * step
  return { x, y, w: Math.ceil((b.x + b.w) / step) * step - x, h: Math.ceil((b.y + b.h) / step) * step - y }
}

export type LineSpot = { end: LineEnd; a: number; b: number; points: number }

/** The shared row in Draw, Block and All Fives. */
export function LineView({
  line,
  spinner,
  lastId,
  spots = [],
  onPlay,
}: {
  line: Placed[]
  spinner: number | null
  lastId?: number
  spots?: LineSpot[]
  onPlay?: (end: string) => void
}) {
  const laid = useMemo(() => layoutLine(line, spinner), [line, spinner])
  const ghosts = spots.map((s) => {
    if (s.end === 'S') {
      const double = s.a === s.b
      return { ...s, box: { x: 0, y: 0, w: double ? 1 : 2, h: double ? 2 : 1, first: s.a, second: s.b } }
    }
    return { ...s, box: laid.ghost(s.end, s.a, s.b) }
  })
  const view = steady(boundsOf([...laid.tiles, ...ghosts.map((g) => g.box)], 14, 7, 0.35))
  return (
    <svg className="dm-svg dm-board" viewBox={boxOf(view)} role="group" aria-label={line.length ? `Row of ${line.length} dominoes` : 'Empty table'}>
      {laid.tiles.map((t) => (
        <g key={t.id} className={t.id === lastId ? 'dm-new' : ''}>
          <Tile {...t} className={`${t.id === spinner ? 'is-spinner' : ''}${t.id === lastId ? ' is-last' : ''}`} />
        </g>
      ))}
      {ghosts.map((g) => (
        <g key={g.end} className="dm-spot" {...target(`Play here${g.points ? ` for ${g.points} points` : ''}`, () => onPlay?.(g.end))}>
          <Tile {...g.box} />
          <rect className="dm-ring" x={g.box.x - g.box.w / 2} y={g.box.y - g.box.h / 2} width={g.box.w} height={g.box.h} rx={0.18} />
          {g.points ? (
            <g className="dm-tag" transform={`translate(${g.box.x} ${g.box.y})`}>
              <rect x={-0.62} y={-0.34} width={1.24} height={0.68} rx={0.34} />
              <text>+{g.points}</text>
            </g>
          ) : null}
        </g>
      ))}
    </svg>
  )
}

/** A grid tile as a box, with its halves in reading order. */
function gridBox(t: Pick<GridTile, 'x' | 'y' | 'd' | 'a' | 'b'>) {
  const [dx, dy] = TURNS[t.d]!
  const back = dx + dy < 0
  return { x: t.x + dx / 2, y: t.y + dy / 2, w: dx ? 2 : 1, h: dx ? 1 : 2, first: back ? t.b : t.a, second: back ? t.a : t.b }
}

export type CrossSquare = { x: number; y: number; points: number; key: string }

/** Crossroads: tiles on a square grid, the squares a chosen tile can start from, and where it would lie. */
export function CrossView({
  grid,
  lastId,
  squares = [],
  options = [],
  aim,
  onSquare,
  onAim,
}: {
  grid: GridTile[]
  lastId?: number
  squares?: CrossSquare[]
  /** Every way to lay the tile from the chosen square, so turning it doesn't move the view. */
  options?: CrossPlay[]
  aim?: CrossPlay
  onSquare?: (key: string) => void
  onAim?: () => void
}) {
  const covered = new Set(aim ? squaresOf(aim).map((q) => `${q.x},${q.y}`) : [])
  const one = squares.map((q) => ({ x: q.x, y: q.y, w: 1, h: 1 }))
  const view = steady(boundsOf([...grid.map(gridBox), ...options.map(gridBox), ...one], 13, 7, 0.3))
  const ghost = aim ? gridBox(aim) : null
  return (
    <svg className="dm-svg dm-board" viewBox={boxOf(view)} role="group" aria-label={grid.length ? `${grid.length} dominoes on the table` : 'Empty table'}>
      {grid.map((t) => (
        <g key={t.id} className={t.id === lastId ? 'dm-new' : ''}>
          <Tile {...gridBox(t)} className={t.id === lastId ? 'is-last' : ''} />
        </g>
      ))}
      {squares
        .filter((q) => !covered.has(q.key))
        .map((q) => (
          <g key={q.key} className="dm-spot dm-square" {...target(`Place it here for up to ${q.points} points`, () => onSquare?.(q.key))}>
            <rect className="dm-ring" x={q.x - 0.42} y={q.y - 0.42} width={0.84} height={0.84} rx={0.16} />
            <text x={q.x} y={q.y}>{q.points}</text>
          </g>
        ))}
      {aim && ghost ? (
        <g className="dm-spot is-aim" {...target(options.length > 1 ? `Turn the tile. Now worth ${crossPoints(aim.matches)} points` : `Play here for ${crossPoints(aim.matches)} points`, () => onAim?.())}>
          <Tile {...ghost} />
          <rect className="dm-ring" x={ghost.x - ghost.w / 2} y={ghost.y - ghost.h / 2} width={ghost.w} height={ghost.h} rx={0.18} />
        </g>
      ) : null}
    </svg>
  )
}

const TALL = Math.sqrt(3) / 2
const at = ([x, y]: [number, number]): [number, number] => [x, y * TALL * 2]
const toward = ([x, y]: [number, number], [cx, cy]: [number, number], k: number): [number, number] => [cx + (x - cx) * k, cy + (y - cy) * k]
const path = (pts: [number, number][]) => `M${pts.map((p) => p.map((n) => n.toFixed(3)).join(' ')).join('L')}Z`

function shape(x: number, y: number) {
  const pts = cornerPoints(x, y).map(at)
  const mid: [number, number] = [(pts[0]![0] + pts[1]![0] + pts[2]![0]) / 3, (pts[0]![1] + pts[1]![1] + pts[2]![1]) / 3]
  return { pts, mid }
}

function Triangle({ x, y, corners, className = '' }: { x: number; y: number; corners: [number, number, number]; className?: string }) {
  const { pts, mid } = shape(x, y)
  const face = path(pts.map((p) => toward(p, mid, 0.93)))
  return (
    <g className={`dm-tile dm-tri ${className}`}>
      <path className="dm-edge" d={face} transform="translate(0 0.05)" />
      <path className="dm-face" d={face} />
      {corners.map((n, i) => {
        const [tx, ty] = toward(pts[i]!, mid, 0.46)
        return (
          <text key={i} x={tx} y={ty + (pointsUp(x, y) ? 0.01 : -0.01)} className={`dm-num n-${n}`}>
            {n}
          </text>
        )
      })}
    </g>
  )
}

export type TriangleSpot = { x: number; y: number; corners: [number, number, number]; points: number; end: string }

export function TriangleView({
  cells,
  lastId,
  spots = [],
  onPlay,
}: {
  cells: Cell[]
  lastId?: number
  spots?: TriangleSpot[]
  onPlay?: (end: string) => void
}) {
  const boxes = [...cells, ...spots].map(({ x, y }) => ({ x: x + 1, y: (y + 0.5) * TALL * 2, w: 2, h: TALL * 2 }))
  const view = steady(boundsOf(boxes, 11, 5, 0.3))
  return (
    <svg className="dm-svg dm-board" viewBox={boxOf(view)} role="group" aria-label={cells.length ? `${cells.length} triangles on the table` : 'Empty table'}>
      {cells.map((c) => (
        <g key={c.id} className={c.id === lastId ? 'dm-new' : ''}>
          <Triangle {...c} className={c.id === lastId ? 'is-last' : ''} />
        </g>
      ))}
      {spots.map((s) => {
        const { pts, mid } = shape(s.x, s.y)
        return (
          <g key={s.end} className="dm-spot" {...target(`Play here for ${s.points} points`, () => onPlay?.(s.end))}>
            <Triangle x={s.x} y={s.y} corners={s.corners} />
            <path className="dm-ring" d={path(pts.map((p) => toward(p, mid, 0.97)))} />
            <g className="dm-tag" transform={`translate(${mid[0]} ${mid[1]})`}>
              <rect x={-0.5} y={-0.27} width={1} height={0.54} rx={0.27} />
              <text>+{s.points}</text>
            </g>
          </g>
        )
      })}
    </svg>
  )
}

export type TrainRow = { index: number; name: string; note: string; train: Train; next: number; yours?: boolean; cover?: boolean; open?: boolean }

/** One row per train, showing as many of the latest tiles as fit. */
export function TrainsView({
  rows,
  lastId,
  spots = [],
  picking,
  onPlay,
}: {
  rows: TrainRow[]
  lastId?: number
  spots?: number[]
  /** A tile is selected, so rows that won't take it step back. */
  picking?: boolean
  onPlay?: (end: string) => void
}) {
  const [ref, size] = useSize()
  const gap = size.h * 0.02
  const rowH = Math.min((size.h - gap * (rows.length - 1)) / rows.length, size.w * 0.13)
  const label = Math.max(Math.min(size.w * 0.2, rowH * 2.6), 92)
  const tile = Math.min(rowH * 0.78, size.w * 0.075)
  const fits = (spare: number) => Math.max(1, Math.floor((size.w - label - tile * spare) / (tile * 2)))
  return (
    <div ref={ref} className={`dm-trains${rowH < 27 ? ' is-tight' : ''}`} style={{ gap, '--row': `${rowH}px`, '--lbl': `${label}px`, '--half': `${tile}px` } as React.CSSProperties}>
      {size.h
        ? rows.map((r) => {
            const all = r.train.tiles
            const hidden = all.length > fits(1.1) ? all.length - fits(2) : 0
            const live = spots.includes(r.index)
            const cls = `dm-train${r.yours ? ' is-yours' : ''}${r.open ? ' is-open' : ''}${r.cover ? ' is-cover' : ''}${live ? ' is-live' : ''}${picking && !live ? ' is-off' : ''}`
            const body = (
              <>
                <span className="dm-who">
                  <strong>{r.name}</strong>
                  <small>{r.note}</small>
                </span>
                <span className="dm-cars">
                  {hidden ? <span className="dm-more">+{hidden}</span> : null}
                  {all.slice(hidden).map((t) => (
                    <span key={t.id} className={`dm-car${t.id === lastId ? ' is-last dm-new' : ''}`}>
                      <TileFace sides={[t.a, t.b]} numerals flat />
                    </span>
                  ))}
                  <span className="dm-next">
                    <b className={`n-${r.next}`}>{r.next}</b>
                  </span>
                </span>
              </>
            )
            return live ? (
              <button key={r.index} type="button" className={cls} onClick={() => onPlay?.(`T${r.index}`)} aria-label={`Play on ${r.name}`}>
                {body}
              </button>
            ) : (
              <div key={r.index} className={cls}>
                {body}
              </div>
            )
          })
        : null}
    </div>
  )
}
