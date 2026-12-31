/** Code Master — Mastermind-style parlor family. */

export type CodeMasterVariant = 'classic' | 'deluxe' | 'cipher' | 'digits'

export type CodeMasterPhase = 'setCode' | 'play' | 'roundEnd' | 'gameEnd'

export type CodeMasterMode = 'race' | 'duel'

export type CodeMasterSymbol = string

export type CodeMasterGuess = {
  code: CodeMasterSymbol[]
  exact: number
  near: number
}

export type CodeMasterPlayer = {
  id: string
  name: string
  seat: number
  isComputer: boolean
  guesses: CodeMasterGuess[]
  eliminated: boolean
}

export type CodeMasterHouse = {
  /** When false, secret and guesses must use each symbol at most once. */
  allowDuplicates: boolean
}

export type CodeMasterConfig = {
  variant: CodeMasterVariant
  playerCount: number
  slots: number
  maxGuesses: number
  alphabet: CodeMasterSymbol[]
  house: CodeMasterHouse
  /** Race: everyone guesses one hidden code. Duel: players alternate maker and breaker. */
  mode: CodeMasterMode
}

export type CodeMasterRoundScore = {
  breakerId: string
  makerId: string
  breakerPoints: number
  makerPoints: number
  guessesUsed: number
  cracked: boolean
  complexity: number
}

export type CodeMasterState = {
  config: CodeMasterConfig
  players: CodeMasterPlayer[]
  phase: CodeMasterPhase
  /** Secret code — hidden from the breaker until the round ends. */
  secret: CodeMasterSymbol[]
  current: number
  winnerId: string | null
  log: string[]
  lastMessage: string
  startedAt: number
  /** Duel: who is setting the code this round. */
  makerIndex: number
  /** Duel: 0 then 1, one round for each maker. */
  round: number
  /** Duel match totals. */
  scores: number[]
  roundScore: CodeMasterRoundScore | null
}

export type CodeMasterMove =
  | { type: 'setDraft'; playerId: string; slot: number; symbol: CodeMasterSymbol | null }
  | { type: 'clearDraft'; playerId: string }
  | { type: 'submitGuess'; playerId: string; code: CodeMasterSymbol[] }
  | { type: 'submitCode'; playerId: string; code: CodeMasterSymbol[] }
  | { type: 'nextRound'; playerId: string }
