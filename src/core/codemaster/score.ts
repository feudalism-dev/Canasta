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
