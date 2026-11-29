/** Code Master — Mastermind-style parlor family. */

export type CodeMasterVariant = 'classic' | 'deluxe' | 'cipher' | 'digits'

export type CodeMasterPhase = 'play' | 'gameEnd'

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
}

export type CodeMasterState = {
  config: CodeMasterConfig
  players: CodeMasterPlayer[]
  phase: CodeMasterPhase
  /** Secret code — never shown to guessers until gameEnd. */
  secret: CodeMasterSymbol[]
  current: number
  winnerId: string | null
  log: string[]
  lastMessage: string
  startedAt: number
}

export type CodeMasterMove =
  | { type: 'setDraft'; playerId: string; slot: number; symbol: CodeMasterSymbol | null }
  | { type: 'clearDraft'; playerId: string }
  | { type: 'submitGuess'; playerId: string; code: CodeMasterSymbol[] }
