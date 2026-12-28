export type Phase =
  | 'LOBBY'
  | 'ANTE_AND_ROLL'
  | 'CHOOSE_REVEAL'
  | 'BETTING_1'
  | 'HIT_STAY'
  | 'BETTING_2'
  | 'SHOWDOWN'
  | 'ROUND_END'
  | 'GAME_OVER'

export interface Card {
  id: string
  value: number
  isPublic: boolean
}

export interface PlayerState {
  seatIndex: number
  uuid: string
  displayName: string
  chips: number
  currentBet: number
  hand: Card[]
  hasRevealedInitial: boolean
  folded: boolean
  stayed: boolean
  eliminated: boolean
  connected: boolean
  actedThisBettingRound: boolean
  isBot: boolean
}

export interface WinnerAward {
  seatIndex: number
  amount: number
  reason: string
}

export interface BetAction {
  seq: number
  seatIndex: number
  kind: 'BET' | 'RAISE' | 'CALL' | 'CHECK' | 'FOLD'
  /** Chips added by this action. */
  added: number
  /** The player's total for the round after this action. */
  total: number
}

export interface RoomState {
  lastBet?: BetAction | null
  roomId: string
  phase: Phase
  roundNumber: number
  currentAnte: number
  targetLimit: number
  pot: number
  tableHighBet: number
  shortestStackCap: number
  firstPlayerSeat: number
  activeSeat: number | null
  turnDeadlineMs: number | null
  deckRemaining: number
  players: PlayerState[]
  lastWinners: WinnerAward[]
  hostUuid: string
}

export interface ClientCardView {
  id: string
  value: number | null
  isPublic: boolean
}

export interface ClientPlayerView {
  seatIndex: number
  uuid: string
  displayName: string
  chips: number
  currentBet: number
  hand: ClientCardView[]
  hasRevealedInitial: boolean
  folded: boolean
  stayed: boolean
  eliminated: boolean
  connected: boolean
  actedThisBettingRound: boolean
  isBot: boolean
  handSum: number | null
  publicSum: number
}

export interface ClientRoomState {
  lastBet?: BetAction | null
  roomId: string
  phase: Phase
  roundNumber: number
  currentAnte: number
  targetLimit: number
  pot: number
  tableHighBet: number
  shortestStackCap: number
  firstPlayerSeat: number
  activeSeat: number | null
  turnDeadlineMs: number | null
  deckRemaining: number
  players: ClientPlayerView[]
  lastWinners: WinnerAward[]
  hostUuid: string
  youSeat: number | null
  publicRankCounts: Record<string, number>
}

export const DECK_COMPOSITION: Record<number, number> = {
  [-1]: 7,
  1: 7,
  2: 6,
  3: 5,
  4: 4,
  5: 3,
  6: 2,
  7: 1,
}

export const STARTING_CHIPS = 30
export const MAX_SEATS = 5
/** Physical table seats. Humans may only sit here. */
export const TABLE_SEATS = 4
/** The fifth seat is reserved for an optional computer player. */
export const EXTRA_BOT_SEAT = 4
export const MIN_PLAYERS = 2
export const LIMIT_MIN = 5
export const LIMIT_MAX = 12

export const ANTE_MS = 2000
export const REVEAL_MS = 30000
export const BET_MS = 45000
export const HIT_MS = 40000
/** Pause between each player's hand in the showdown reveal. */
export const REVEAL_STEP_MS = 650
export const SHOWDOWN_MS = 8000
export const ROUND_END_MS = 4000
