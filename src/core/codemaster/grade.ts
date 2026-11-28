import type { CodeMasterSymbol } from './types'

/** Standard Mastermind mark: exact first, then near from leftovers. */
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
