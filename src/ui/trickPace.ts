import type { PlayedCard, TrickState } from '../core/trick/types'

/** How long a finished trick stays on the table before the next lead. */
export const TRICK_HOLD_MS = 2100
/** Shortest gap between two card plays when updates arrive in a burst. */
export const TRICK_STEP_MS = 480

export type FinishedTrick = {
  cards: PlayedCard[]
  winnerSeat: number
  note: string
  /** Points the trick gave its winner (Rooster counters, including the nest on the last trick; Hearts penalties). */
  points: number
}

/**
 * The rules clear `trick` as soon as the last card is played.
 * Rebuild that finished trick from the previous trick plus the card that left a hand.
 */
export function finishedTrick(prev: TrickState, next: TrickState): FinishedTrick | null {
  if (prev.phase !== 'play') return null
  if (prev.trick.length === 0) return null
  if (next.trick.length !== 0) return null
  if (next.phase !== 'play' && next.phase !== 'roundEnd' && next.phase !== 'matchEnd') return null
  if (next.round !== prev.round && next.phase === 'play') return null

  const stillHeld = new Set<string>()
  for (const p of next.players) for (const c of p.hand) stillHeld.add(c.id)
  for (const t of prev.trick) stillHeld.add(t.card.id)

  let last: PlayedCard | null = null
  for (const p of prev.players) {
    const gone = p.hand.filter((c) => !stillHeld.has(c.id))
    if (gone.length === 1) {
      last = { seat: p.seat, card: gone[0]! }
      break
    }
  }
  if (!last && prev.trick.length >= prev.config.playerCount) {
    return {
      cards: prev.trick,
      winnerSeat: next.players[next.trickLeader]?.seat ?? next.trickLeader,
      note: next.lastTrickNote ?? '',
    points: trickPoints(prev, next),
    }
  }
  if (!last) return null

  return {
    cards: [...prev.trick, last],
    winnerSeat: next.players[next.trickLeader]?.seat ?? next.trickLeader,
    note: next.lastTrickNote ?? '',
    points: trickPoints(prev, next),
  }
}

function trickPoints(prev: TrickState, next: TrickState): number {
  if (prev.config.variant !== 'rooster' && prev.config.variant !== 'hearts') return 0
  const i = next.trickLeader
  return Math.max(0, (next.players[i]?.takenThisHand ?? 0) - (prev.players[i]?.takenThisHand ?? 0))
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
