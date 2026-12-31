/**
 * Tells the table who scored or won when a match ends, for the wall scoreboard.
 * One message per match: `RESULT|<board>|<s or w>|<id>|<seat>:<value>,…`
 *   s = high scores (value is the score), w = matches won (value is always 1).
 */
import type { BattleFleetState } from '../core/battlefleet/types'
import { breakerScoreForPlayer } from '../core/codemaster/score'
import type { CodeMasterState } from '../core/codemaster/types'
import type { DominoState } from '../core/dominoes/types'
import type { GreedyState } from '../core/greedy/engine'
import { isBolivia, isHandAndFoot, isSamba } from '../core/houseRules'
import type { IchiState } from '../core/ichi/types'
import type { PhaseItState } from '../core/phaseit/types'
import type { RowShamBoState } from '../core/rowshambo/types'
import type { RummyState } from '../core/rummy/types'
import type { SkippoState } from '../core/skippo/types'
import { winnerSeats } from '../core/table/winners'
import type { TrickState } from '../core/trick/types'
import type { MatchState } from '../core/types'
import type { WarfrontState } from '../core/warfront/types'
import type { YotsyState } from '../core/yotsy/types'
import { rowShamBoWinnerSeats } from './rowshamboDisplaySync'
import { isWinsGame, type ScoreGame } from './scoresApi'
import { skippoWinnerSeats } from './skippoDisplaySync'
import { tableEvent, type TableStatus } from './tableApi'
import { trickWinnerSeats } from './trickDisplaySync'
import { yotsyScoresPipe } from './yotsyDisplaySync'

export type MatchFacts = {
  board: ScoreGame
  over: boolean
  players: { seat: number; human: boolean; won: boolean; score: number }[]
}

type Target = { slCap: string; uid: string; seat: number }

export function canastaFacts(s: MatchState): MatchFacts {
  const v = s.config.variant
  return {
    board: isHandAndFoot(v) ? 'h' : isBolivia(v) ? 'b' : isSamba(v) ? 's' : 'c',
    over: s.phase === 'matchEnd',
    players: s.players.map((p) => ({
      seat: p.seat,
      human: p.isHuman,
      won: p.team === s.winnerTeam,
      score: s.teams[p.team]?.score ?? 0,
    })),
  }
}

type Seated = { seat: number; isComputer: boolean }

function bySeat(board: ScoreGame, over: boolean, players: Seated[], winners: number[], scores: number[] = []): MatchFacts {
  return {
    board,
    over,
    players: players.map((p) => ({
      seat: p.seat,
      human: !p.isComputer,
      won: winners.includes(p.seat),
      score: scores[p.seat] ?? 0,
    })),
  }
}

export const rummyFacts = (s: RummyState) => bySeat('r', s.phase === 'matchEnd', s.players, winnerSeats(s))
export const trickFacts = (s: TrickState) => bySeat('t', s.phase === 'matchEnd', s.players, trickWinnerSeats(s))
export const ichiFacts = (s: IchiState) => bySeat('i', s.phase === 'matchEnd', s.players, winnerSeats(s))
export const skippoFacts = (s: SkippoState) => bySeat('o', s.phase === 'matchEnd', s.players, skippoWinnerSeats(s))
export const phaseItFacts = (s: PhaseItState) => bySeat('p', s.phase === 'matchEnd', s.players, winnerSeats(s))
export const rowShamBoFacts = (s: RowShamBoState) =>
  bySeat('w', s.phase === 'matchEnd', s.players, rowShamBoWinnerSeats(s))
export const yotsyFacts = (s: YotsyState) =>
  bySeat('y', s.phase === 'matchEnd', s.players, winnerSeats(s), yotsyScoresPipe(s))

type Sided = {
  phase: string
  winnerId: string | null
  winnerTeamId: 'A' | 'B' | null
  players: (Seated & { id: string; teamId: 'A' | 'B' | null })[]
}

function sidedFacts(board: ScoreGame, s: Sided): MatchFacts {
  const won = s.players.filter((p) => (s.winnerTeamId ? p.teamId === s.winnerTeamId : p.id === s.winnerId))
  return bySeat(board, s.phase === 'gameEnd', s.players, won.map((p) => p.seat))
}

export const battleFleetFacts = (s: BattleFleetState) => sidedFacts('f', s)
export const warfrontFacts = (s: WarfrontState) => sidedFacts('v', s)

export function greedyFacts(s: GreedyState): MatchFacts {
  return {
    board: 'g',
    over: s.phase === 'over',
    players: s.players.map((p) => ({ seat: p.seat, human: !p.isBot, won: s.winners.includes(p.id), score: p.score })),
  }
}

export function dominoFacts(s: DominoState): MatchFacts {
  return {
    board: 'd',
    over: s.phase === 'over',
    players: s.players.map((p) => ({ seat: p.seat, human: !p.isBot, won: s.winners.includes(p.id), score: p.score })),
  }
}

/** Works on the engine state and on the host's own view of it. */
export function hitStayFacts(s: {
  phase: string
  players: { seatIndex: number; isBot: boolean; chips: number }[]
  lastWinners: { seatIndex: number }[]
}): MatchFacts {
  const won = s.lastWinners.map((w) => w.seatIndex)
  return {
    board: 'x',
    over: s.phase === 'GAME_OVER',
    players: s.players.map((p) => ({
      seat: p.seatIndex,
      human: !p.isBot,
      won: won.includes(p.seatIndex),
      score: p.chips,
    })),
  }
}

export function codeMasterFacts(s: CodeMasterState): MatchFacts {
  return {
    board: 'm',
    over: s.phase === 'gameEnd',
    players: s.players.map((p) => ({
      seat: p.seat,
      human: !p.isComputer,
      won: p.id === s.winnerId,
      score:
        s.config.mode === 'duel'
          ? (s.scores[s.players.findIndex((pl) => pl.id === p.id)] ?? 0)
          : breakerScoreForPlayer(s, p.id).points,
    })),
  }
}

export type LiveMatch = { facts: MatchFacts; solo: boolean }

/** The match this HUD speaks for: its own solo game, or one it hosts. */
export function liveMatch<S>(
  local: { state: S | null } | null,
  peer: { isHost: boolean; state: S | null } | null,
  facts: (s: S) => MatchFacts,
): LiveMatch | null {
  if (local?.state) return { facts: facts(local.state), solo: true }
  if (peer?.isHost && peer.state) return { facts: facts(peer.state), solo: false }
  return null
}

/**
 * Seats and values to put on the board, or none.
 * A win needs a real opponent who lost, so solo games and all-human-partner wins over bots do not count.
 */
export function resultRows(facts: MatchFacts, humansSeen: ReadonlySet<number>, soloChair?: number): [number, number][] {
  const humans = facts.players
    .filter((p) => p.human)
    .map((p) => (soloChair === undefined ? p : { ...p, seat: soloChair }))
    .filter((p) => p.seat >= 0 && p.seat <= 3)
  if (!isWinsGame(facts.board)) {
    return humans.filter((p) => p.score > 0).map((p) => [p.seat, Math.round(p.score)])
  }
  if (soloChair !== undefined) return []
  const winners = facts.players.filter((p) => p.won).map((p) => p.seat)
  if (![...humansSeen].some((seat) => !winners.includes(seat))) return []
  return humans.filter((p) => p.won).map((p) => [p.seat, 1])
}

const RETRY_MS = [1500, 4000, 9000]

export function createMatchReporter(send: (to: Target, pipe: string) => Promise<TableStatus>) {
  /** True once this HUD has watched the current match being played. */
  let playing = false
  let humans = new Set<number>()

  const post = async (to: Target, pipe: string) => {
    for (let i = 0; ; i++) {
      try {
        if ((await send(to, pipe)).ok) return
      } catch {
        /* the table may still have it; the id stops it counting twice */
      }
      const wait = RETRY_MS[i]
      if (wait === undefined) return
      await new Promise((r) => setTimeout(r, wait))
    }
  }

  return {
    observe(match: LiveMatch, to: Target) {
      const { facts, solo } = match
      if (!facts.over) {
        if (!playing) humans = new Set()
        playing = true
        // Someone who leaves is replaced by a bot, but they were still an opponent.
        for (const p of facts.players) if (p.human) humans.add(p.seat)
        return
      }
      if (!playing) return
      playing = false
      const rows = resultRows(facts, humans, solo ? to.seat : undefined)
      if (!rows.length) return
      const id = Math.random().toString(36).slice(2, 10)
      const kind = isWinsGame(facts.board) ? 'w' : 's'
      void post(to, `RESULT|${facts.board}|${kind}|${id}|${rows.map((r) => r.join(':')).join(',')}`)
    },
    /** Call when a session starts or ends. */
    reset() {
      playing = false
      humans = new Set()
    },
  }
}

export const matchReporter = createMatchReporter((to, pipe) => tableEvent(to.slCap, to.uid, to.seat, pipe))
