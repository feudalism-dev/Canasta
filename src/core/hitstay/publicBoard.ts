import { clipWire } from '../table/winners'
import type { BetAction, Card, ClientCardView, Phase, PlayerState, RoomState } from './types'

/** Fits both the full engine state (solo) and the host's own view (multiplayer). */
export type HitStayTableState = Omit<RoomState, 'players' | 'deckRemaining'> & {
  players: (Omit<PlayerState, 'hand'> & { hand: (Card | ClientCardView)[] })[]
}

export type HitStayPublicPlayer = {
  name: string
  seat: number
  chips: number
  bet: number
  folded: boolean
  stayed: boolean
  out: boolean
  /** Card values; null is a card nobody else may see. */
  cards: (number | null)[]
}

export type HitStayPublicBoard = {
  round: number
  limit: number
  pot: number
  phase: Phase
  activeSeat: number | null
  lastBet: { seat: number; kind: BetAction['kind']; added: number } | null
  wins: { seat: number; amount: number }[]
  reason: string
  players: HitStayPublicPlayer[]
}

const PHASES: Record<Phase, string> = {
  LOBBY: 'l',
  ANTE_AND_ROLL: 'a',
  CHOOSE_REVEAL: 'c',
  BETTING_1: '1',
  HIT_STAY: 'h',
  BETTING_2: '2',
  SHOWDOWN: 's',
  ROUND_END: 'r',
  GAME_OVER: 'g',
}
const BETS: BetAction['kind'][] = ['BET', 'RAISE', 'CALL', 'CHECK', 'FOLD']

/** Goes by each card's public flag, never by who is looking: the host's view includes their own hidden cards. */
export function hitStayPublicBoardFromState(view: HitStayTableState): HitStayPublicBoard {
  const showdown = view.phase === 'SHOWDOWN' || view.phase === 'ROUND_END' || view.phase === 'GAME_OVER'
  return {
    round: view.roundNumber,
    limit: view.targetLimit,
    pot: view.pot,
    phase: view.phase,
    activeSeat: view.activeSeat,
    lastBet: view.lastBet
      ? { seat: view.lastBet.seatIndex, kind: view.lastBet.kind, added: view.lastBet.added }
      : null,
    wins: view.lastWinners.map((w) => ({ seat: w.seatIndex, amount: w.amount })),
    reason: clipWire(view.lastWinners[0]?.reason ?? '', 48),
    players: view.players.map((p) => ({
      name: clipWire(p.displayName, 16),
      seat: p.seatIndex,
      chips: p.chips,
      bet: p.currentBet,
      folded: p.folded,
      stayed: p.stayed,
      out: p.eliminated,
      cards: p.hand.map((c) => (c.isPublic || (showdown && !p.folded) ? c.value : null)),
    })),
  }
}

const cardChar = (v: number | null) => (v == null ? 'x' : v < 0 ? 'm' : String(v))

/** H1~round~limit~pot~phase~active~bet~wins~reason^players */
export function encodeHitStayPublicBoard(b: HitStayPublicBoard): string {
  const head = [
    'H1',
    b.round,
    b.limit,
    b.pot,
    PHASES[b.phase],
    b.activeSeat ?? '-',
    b.lastBet ? [b.lastBet.seat, BETS.indexOf(b.lastBet.kind), b.lastBet.added].join('.') : '-',
    b.wins.map((w) => `${w.seat}.${w.amount}`).join(';') || '-',
    b.reason,
  ].join('~')
  const players = b.players
    .map((p) => {
      const flags = `${p.folded ? 'f' : ''}${p.stayed ? 's' : ''}${p.out ? 'e' : ''}` || '-'
      return [p.name, p.seat, p.chips, p.bet, flags, p.cards.map(cardChar).join('')].join(':')
    })
    .join(',')
  return `${head}^${players}`
}

export function isHitStayBoardPayload(raw: string): boolean {
  return raw.startsWith('H1~')
}

export function decodeHitStayPublicBoard(raw: string): HitStayPublicBoard | null {
  const [headPart = '', playersPart = ''] = raw.split('^')
  const h = headPart.split('~')
  if (h[0] !== 'H1' || h.length < 9) return null
  const bet = h[6] === '-' ? null : h[6]!.split('.').map(Number)
  return {
    round: Number(h[1]) || 1,
    limit: Number(h[2]) || 0,
    pot: Number(h[3]) || 0,
    phase: (Object.keys(PHASES) as Phase[]).find((k) => PHASES[k] === h[4]) ?? 'LOBBY',
    activeSeat: h[5] === '-' ? null : Number(h[5]),
    lastBet: bet ? { seat: bet[0] ?? 0, kind: BETS[bet[1] ?? 0] ?? 'BET', added: bet[2] ?? 0 } : null,
    wins:
      h[7] === '-'
        ? []
        : h[7]!.split(';').map((tok) => {
            const [seat, amount] = tok.split('.').map(Number)
            return { seat: seat ?? 0, amount: amount ?? 0 }
          }),
    reason: h[8] || '',
    players: playersPart
      .split(',')
      .filter(Boolean)
      .map((tok) => {
        const p = tok.split(':')
        const flags = p[4] || ''
        return {
          name: p[0] || '',
          seat: Number(p[1]) || 0,
          chips: Number(p[2]) || 0,
          bet: Number(p[3]) || 0,
          folded: flags.includes('f'),
          stayed: flags.includes('s'),
          out: flags.includes('e'),
          cards: [...(p[5] || '')].map((ch) => (ch === 'x' ? null : ch === 'm' ? -1 : Number(ch) || 0)),
        }
      }),
  }
}
