import type { CodeMasterSymbol } from './types'

/**
 * Peg counting (Code Master parlor convention):
 * - exact → white peg: symbol is correct AND in the correct slot
 * - near  → black peg: symbol appears in the secret, but in a different slot
 *
 * Algorithm: lock exact matches first, then match leftovers by symbol count
 * so one secret peg cannot score both white and black.
 */
export function gradeGuess(
  secret: CodeMasterSymbol[],
  guess: CodeMasterSymbol[],
): { exact: number; near: number } {
  const n = Math.min(secret.length, guess.length)
  let exact = 0
  const secretLeft: CodeMasterSymbol[] = []
  const guessLeft: CodeMasterSymbol[] = []
  for (let i = 0; i < n; i++) {
    if (secret[i] === guess[i]) {
      exact += 1
    } else {
      secretLeft.push(secret[i]!)
      guessLeft.push(guess[i]!)
    }
  }
  const pool = new Map<CodeMasterSymbol, number>()
  for (const s of secretLeft) pool.set(s, (pool.get(s) ?? 0) + 1)
  let near = 0
  for (const g of guessLeft) {
    const c = pool.get(g) ?? 0
    if (c > 0) {
      near += 1
      pool.set(g, c - 1)
    }
  }
  return { exact, near }
}
