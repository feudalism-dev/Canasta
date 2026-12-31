import { codeMasterPublicBoardFromState, encodeCodeMasterPublicBoard } from '../core/codemaster/publicBoard'
import type { CodeMasterState } from '../core/codemaster/types'
import { dominoPublicBoardFromState, encodeDominoPublicBoard } from '../core/dominoes/publicBoard'
import type { DominoState } from '../core/dominoes/types'
import { encodeGreedyPublicBoard, greedyPublicBoardFromState } from '../core/greedy/publicBoard'
import type { GreedyState } from '../core/greedy/engine'
import { encodeHitStayPublicBoard, hitStayPublicBoardFromState, type HitStayTableState } from '../core/hitstay/publicBoard'
import { withWinners } from '../core/table/winners'
import { tableEvent, tableSetBoard, tableSetNames, type TableStatus } from './tableApi'

type Target = { slCap: string; uid: string; seat: number }

export type TableSnapshot = {
  /** Rows for the in-world name plates, by physical seat. */
  names: string[]
  scores: number[]
  /** Seat to highlight, or -1. */
  turnSeat: number
  board: string
}

/** Solo games number seats from 0. Move the player to the chair they are really in, and bots to the others. */
export function seatPlayers<T>(
  players: T[],
  seatOf: (p: T) => number,
  isLocal: (p: T) => boolean,
  chair: number,
): Map<number, number> {
  const map = new Map<number, number>()
  const free = [0, 1, 2, 3].filter((s) => s !== chair)
  for (const p of players) {
    const from = seatOf(p)
    map.set(from, isLocal(p) ? chair : from > 3 ? from : (free.shift() ?? from))
  }
  return map
}

function plates<T>(players: T[], seat: (p: T) => number, name: (p: T) => string, score: (p: T) => number) {
  const names = ['', '', '', '']
  const scores = [0, 0, 0, 0]
  for (const p of players) {
    const s = seat(p)
    if (s < 0 || s > 3) continue
    names[s] = name(p).replace(/\|/g, ' ')
    scores[s] = score(p)
  }
  return { names, scores }
}

export function greedySnapshot(state: GreedyState, chair: number, localId?: string): TableSnapshot {
  let s = state
  if (localId) {
    const map = seatPlayers(s.players, (p) => p.seat, (p) => p.id === localId, chair)
    s = { ...s, players: s.players.map((p) => ({ ...p, seat: map.get(p.seat)! })) }
  }
  const winners = s.players.filter((p) => s.winners.includes(p.id)).map((p) => p.seat)
  return {
    ...plates(s.players, (p) => p.seat, (p) => p.name, (p) => p.score),
    turnSeat: s.phase === 'over' ? -1 : (s.players[s.current]?.seat ?? -1),
    board: withWinners(encodeGreedyPublicBoard(greedyPublicBoardFromState(s)), s.phase === 'over' ? winners : []),
  }
}

export function dominoSnapshot(state: DominoState, chair: number, localId?: string): TableSnapshot {
  let s = state
  if (localId) {
    const map = seatPlayers(s.players, (p) => p.seat, (p) => p.id === localId, chair)
    s = { ...s, players: s.players.map((p) => ({ ...p, seat: map.get(p.seat)! })) }
  }
  const winners = s.phase === 'over' ? s.players.filter((p) => s.winners.includes(p.id)).map((p) => p.seat) : []
  return {
    ...plates(s.players, (p) => p.seat, (p) => p.name, (p) => p.score),
    turnSeat: s.phase === 'play' ? (s.players[s.current]?.seat ?? -1) : -1,
    board: withWinners(encodeDominoPublicBoard(dominoPublicBoardFromState(s)), winners),
  }
}

export function hitStaySnapshot(state: HitStayTableState, chair: number, localId?: string): TableSnapshot {
  let s = state
  if (localId) {
    const map = seatPlayers(s.players, (p) => p.seatIndex, (p) => p.uuid === localId, chair)
    const move = (seat: number) => map.get(seat) ?? seat
    s = {
      ...s,
      activeSeat: s.activeSeat == null ? null : move(s.activeSeat),
      players: s.players.map((p: HitStayTableState['players'][number]) => ({ ...p, seatIndex: move(p.seatIndex) })),
      lastWinners: s.lastWinners.map((w) => ({ ...w, seatIndex: move(w.seatIndex) })),
      lastBet: s.lastBet ? { ...s.lastBet, seatIndex: move(s.lastBet.seatIndex) } : s.lastBet,
    }
  }
  const winners = s.phase === 'GAME_OVER' ? s.lastWinners.map((w) => w.seatIndex) : []
  return {
    ...plates(s.players, (p) => p.seatIndex, (p) => p.displayName, (p) => p.chips),
    turnSeat: s.activeSeat ?? -1,
    board: withWinners(encodeHitStayPublicBoard(hitStayPublicBoardFromState(s)), winners),
  }
}

export function codeMasterSnapshot(state: CodeMasterState, chair: number, localId?: string): TableSnapshot {
  let s = state
  if (localId) {
    const map = seatPlayers(s.players, (p) => p.seat, (p) => p.id === localId, chair)
    s = { ...s, players: s.players.map((p) => ({ ...p, seat: map.get(p.seat)! })) }
  }
  const over = s.phase === 'gameEnd'
  const winners = over ? s.players.filter((p) => p.id === s.winnerId).map((p) => p.seat) : []
  return {
    ...plates(
      s.players,
      (p) => p.seat,
      (p) => p.name,
      (p) =>
        s.config.mode === 'duel'
          ? (s.scores[s.players.findIndex((pl) => pl.id === p.id)] ?? 0)
          : p.guesses.length,
    ),
    turnSeat: over ? -1 : (s.players[s.current]?.seat ?? -1),
    board: withWinners(encodeCodeMasterPublicBoard(codeMasterPublicBoardFromState(s)), winners),
  }
}

const SETTLE_MS = 280
const RETRY_MS = 1500

/** Keeps the name plates and the tabletop screen in step with one game, sending only what changed. */
export function createTableSync<S>(snapshot: (state: S, chair: number, localId?: string) => TableSnapshot) {
  let sent: Record<string, string> = {}
  let next: { snap: TableSnapshot; to: Target } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let busy = false

  const post = async (key: string, value: string, send: () => Promise<TableStatus>): Promise<boolean> => {
    const log = sent
    if (log[key] === value) return true
    try {
      const res = await send()
      if (!res.ok) return false
      log[key] = value
      return true
    } catch {
      return false
    }
  }

  const flush = async () => {
    timer = null
    if (busy || !next) return
    busy = true
    const job = next
    next = null
    const { snap, to } = job
    const turn = snap.turnSeat
    const done = [
      await post('board', snap.board, () => tableSetBoard(to.slCap, to.uid, to.seat, snap.board)),
      await post('names', snap.names.join('|'), () => tableSetNames(to.slCap, to.uid, to.seat, snap.names)),
      await post('scores', snap.scores.join('|'), () =>
        tableEvent(to.slCap, to.uid, to.seat, `SCORE|${snap.scores.join('|')}`),
      ),
      await post('turn', String(turn), () =>
        tableEvent(to.slCap, to.uid, to.seat, `TURN|${turn < 0 || turn > 3 ? 0 : turn + 1}|0|NONE|0|`),
      ),
    ]
    busy = false
    const failed = done.includes(false)
    if (failed && !next) next = job
    if (next && !timer) timer = setTimeout(() => void flush(), failed ? RETRY_MS : SETTLE_MS)
  }

  return {
    sync(state: S, to: Target, localId?: string) {
      next = { snap: snapshot(state, to.seat, localId), to }
      if (!timer && !busy) timer = setTimeout(() => void flush(), SETTLE_MS)
    },
    /** Call when a session changes: the table forgets its screen between games. */
    reset() {
      if (timer) clearTimeout(timer)
      timer = null
      next = null
      sent = {}
    },
  }
}

export const greedyTable = createTableSync(greedySnapshot)
export const dominoTable = createTableSync(dominoSnapshot)
export const hitStayTable = createTableSync(hitStaySnapshot)
export const codeMasterTable = createTableSync(codeMasterSnapshot)
