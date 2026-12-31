import type { CodeMasterState, CodeMasterVariant } from './types'

/** Points per leftover guess row (including the cracking row). Harder boards pay more. */
const BASE_PER_ROW: Record<CodeMasterVariant, number> = {
  classic: 100,
  deluxe: 125,
  cipher: 150,
  digits: 175,
}

const NO_DUP_BONUS = 50

export type BreakerScoreBreakdown = {
  cracked: boolean
  guessesUsed: number
  maxGuesses: number
  leftoverRows: number
  basePerRow: number
  noDupBonus: number
  points: number
}

/**
 * Breaker (decoder) match score for high-score boards.
 * Crack → (maxGuesses − guessesUsed + 1) × variant rate, plus a small bonus when
 * duplicates are forbidden. Fail / never cracked → 0.
 */
export function breakerMatchScore(opts: {
  cracked: boolean
  guessesUsed: number
  maxGuesses: number
  variant: CodeMasterVariant
  allowDuplicates: boolean
}): BreakerScoreBreakdown {
  const maxGuesses = Math.max(1, opts.maxGuesses)
  const guessesUsed = Math.max(0, Math.min(maxGuesses, Math.floor(opts.guessesUsed)))
  const basePerRow = BASE_PER_ROW[opts.variant] ?? BASE_PER_ROW.classic
  if (!opts.cracked || guessesUsed < 1) {
    return {
      cracked: false,
      guessesUsed,
      maxGuesses,
      leftoverRows: 0,
      basePerRow,
      noDupBonus: 0,
      points: 0,
    }
  }
  const leftoverRows = maxGuesses - guessesUsed + 1
  const noDupBonus = opts.allowDuplicates ? 0 : NO_DUP_BONUS
  return {
    cracked: true,
    guessesUsed,
    maxGuesses,
    leftoverRows,
    basePerRow,
    noDupBonus,
    points: leftoverRows * basePerRow + noDupBonus,
  }
}

/** Score one player from a finished (or in-progress) match. */
export function breakerScoreForPlayer(
  state: CodeMasterState,
  playerId: string,
): BreakerScoreBreakdown {
  const pl = state.players.find((p) => p.id === playerId)
  const guessesUsed = pl?.guesses.length ?? 0
  const cracked = state.winnerId === playerId
  return breakerMatchScore({
    cracked,
    guessesUsed,
    maxGuesses: state.config.maxGuesses,
    variant: state.config.variant,
    allowDuplicates: state.config.house.allowDuplicates,
  })
}

export function breakerScoreLabel(b: BreakerScoreBreakdown): string {
  if (!b.cracked) return '0 pts (not cracked)'
  const bonus = b.noDupBonus > 0 ? ` +${b.noDupBonus} no-dup` : ''
  return `${b.points} pts (${b.guessesUsed}/${b.maxGuesses} guesses${bonus})`
}

/** Harder codes: more distinct symbols, repeats, longer boards, and a larger alphabet. */
export function codeComplexity(
  secret: string[],
  slots: number,
  alphabetSize: number,
): number {
  const distinct = new Set(secret).size
  const repeats = Math.max(0, secret.length - distinct)
  return distinct * 20 + repeats * 30 + slots * 10 + alphabetSize * 5
}

export type DuelRoundScore = {
  breakerPoints: number
  makerPoints: number
  complexity: number
  guessesUsed: number
  cracked: boolean
}

/**
 * Duel round:
 * Breaker scores the usual crack points plus the code's complexity.
 * Maker scores for each guess the breaker needed, or a full-board bonus if the code survives,
 * plus the same complexity.
 */
export function duelRoundScore(opts: {
  cracked: boolean
  guessesUsed: number
  maxGuesses: number
  variant: CodeMasterVariant
  allowDuplicates: boolean
  secret: string[]
  slots: number
  alphabetSize: number
}): DuelRoundScore {
  const complexity = codeComplexity(opts.secret, opts.slots, opts.alphabetSize)
  const breaker = breakerMatchScore(opts)
  const guessesUsed = Math.max(0, Math.floor(opts.guessesUsed))
  const makerPoints = opts.cracked
    ? guessesUsed * 25 + complexity
    : opts.maxGuesses * 40 + complexity
  return {
    breakerPoints: breaker.points > 0 ? breaker.points + complexity : 0,
    makerPoints,
    complexity,
    guessesUsed,
    cracked: opts.cracked,
  }
}
