import { withWinners } from '../core/table/winners'
import { encodePublicBoard, publicBoardFromMatch } from '../core/publicBoard'
import { cloneState } from '../core/state'
import { eventsForMove } from '../core/displayEvents'
import type { GameMove, MatchState } from '../core/types'
import { tableEvent, tableSetBoard, tableSetNames } from './tableApi'

let lastBoardPosted = ''
let lastNamesPosted = ''
let boardTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false
let pending: { state: MatchState; slCap: string; uid: string; seat: number } | null = null

function namesPipe(state: MatchState): string[] {
  const out = ['', '', '', '']
  for (const p of state.players) {
    if (p.seat >= 0 && p.seat < 4) out[p.seat] = p.displayName || ''
  }
  return out
}

async function flushBoard(
  state: MatchState,
  slCap: string,
  uid: string,
  seat: number,
): Promise<void> {
  const names = namesPipe(state)
  const nameKey = names.join('|')
  if (nameKey !== lastNamesPosted) {
    try {
      await tableSetNames(slCap, uid, seat, names)
      lastNamesPosted = nameKey
    } catch {
      lastNamesPosted = ''
    }
  }
  const winners =
    state.phase === 'matchEnd'
      ? state.players.filter((p) => state.winnerTeam < 0 || p.team === state.winnerTeam).map((p) => p.seat)
      : []
  const compact = withWinners(encodePublicBoard(publicBoardFromMatch(state)), winners)
  if (state.phase === 'matchEnd') lastNamesPosted = ''
  if (compact === lastBoardPosted) return
  try {
    await tableSetBoard(slCap, uid, seat, compact)
    lastBoardPosted = compact
  } catch {
    lastBoardPosted = ''
  }
}

async function pumpBoard(): Promise<void> {
  if (flushing) return
  flushing = true
  try {
    while (pending) {
      const job = pending
      pending = null
      await flushBoard(job.state, job.slCap, job.uid, job.seat)
    }
  } finally {
    flushing = false
  }
  if (pending) void pumpBoard()
}

export function emitPublicBoard(
  state: MatchState,
  slCap: string,
  uid: string,
  seat: number,
): void {
  pending = { state, slCap, uid, seat }
  if (boardTimer) return
  boardTimer = setTimeout(() => {
    boardTimer = null
    void pumpBoard()
  }, 280)
}

export async function emitDisplayPipes(
  prev: MatchState | null,
  next: MatchState,
  move: GameMove | null,
  playerIndex: number,
  slCap: string,
  uid: string,
  seat: number,
): Promise<void> {
  if (!prev || !move) return
  const pipes = eventsForMove(prev, next, move, playerIndex)
  for (const p of pipes) {
    try {
      await tableEvent(slCap, uid, seat, p)
    } catch {
      /* CEF / cap blip */
    }
  }
}

export { cloneState }
