import type { Card, Rank } from '../cards'
import { rankRunValueHighAce, rankRunValueLow, sameSuit } from './deck'
import type { RummyConfig, RummyState } from './types'

function naturals(cards: Card[]): Card[] {
  return cards.filter((c) => c.rank !== 'JOKER')
}

function jokerCount(cards: Card[]): number {
  return cards.filter((c) => c.rank === 'JOKER').length
}

function allSameRankNatural(cards: Card[]): Rank | null {
  const nat = naturals(cards)
  if (nat.length === 0) return null
  const r = nat[0]!.rank
  if (nat.some((c) => c.rank !== r)) return null
  return r
}

/** Set: 3–4 of a rank. With jokers: need ≥2 naturals of that rank. */
export function isSet(cards: Card[], allowJokers = false): boolean {
  if (cards.length < 3 || cards.length > 4) return false
  if (!allowJokers || jokerCount(cards) === 0) {
    const r = cards[0]!.rank
    if (r === 'JOKER') return false
    return cards.every((c) => c.rank === r)
  }
  const rank = allSameRankNatural(cards)
  if (rank == null) return false
  if (naturals(cards).length < 2) return false
  return true
}

function isConsecutive(values: number[]): boolean {
  const sorted = [...values].sort((a, b) => a - b)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]! !== sorted[i - 1]! + 1) return false
  }
  return true
}

/** Can jokers fill gaps so naturals form a consecutive same-suit run of `cards.length`? */
function isRunWithJokers(cards: Card[]): boolean {
  const nat = naturals(cards)
  const jokers = jokerCount(cards)
  if (nat.length + jokers < 3) return false
  if (nat.length === 0) return false
  const suit = sameSuit(nat)
  if (suit == null) return false

  const tryValues = (vals: number[]): boolean => {
    if (new Set(vals).size !== vals.length) return false
    const sorted = [...vals].sort((a, b) => a - b)
    const span = sorted[sorted.length - 1]! - sorted[0]! + 1
    const gaps = span - sorted.length
    if (gaps > jokers) return false
    // Remaining jokers extend ends — always OK if total length matches
    return sorted.length + jokers === cards.length && gaps <= jokers
  }

  const low = nat.map((c) => rankRunValueLow(c.rank))
  if (tryValues(low)) return true
  if (nat.some((c) => c.rank === 'A')) {
    const high = nat.map((c) => rankRunValueHighAce(c.rank))
    if (tryValues(high)) return true
  }
  return false
}

/** Run: 3+ same suit, consecutive. Ace high or low, not wrapping. */
export function isRun(cards: Card[], allowJokers = false): boolean {
  if (cards.length < 3) return false
  if (allowJokers && jokerCount(cards) > 0) return isRunWithJokers(cards)
  if (sameSuit(cards) == null) return false
  if (cards.some((c) => c.rank === 'JOKER')) return false
  const low = cards.map((c) => rankRunValueLow(c.rank))
  if (new Set(low).size !== cards.length) return false
  if (isConsecutive(low)) return true
  const hasAce = cards.some((c) => c.rank === 'A')
  if (!hasAce) return false
  const high = cards.map((c) => rankRunValueHighAce(c.rank))
  if (new Set(high).size !== cards.length) return false
  return isConsecutive(high)
}

export function classifyMeld(cards: Card[], config?: RummyConfig): 'set' | 'run' | null {
  const j = Boolean(config?.allowJokersInMelds)
  if (isSet(cards, j)) return 'set'
  if (isRun(cards, j)) return 'run'
  return null
}

/**
 * Order a run low→high for display / storage.
 * Ace-high runs (…QKA) sort Ace at the end; Ace-low (A23…) keep Ace first.
 * Jokers fill internal gaps, then extend the high end.
 */
export function sortRunCards(cards: Card[]): Card[] {
  if (cards.length <= 1) return [...cards]
  const jokers = cards.filter((c) => c.rank === 'JOKER')
  const nat = cards.filter((c) => c.rank !== 'JOKER')
  if (nat.length === 0) return [...jokers]

  const tryBuild = (valueOf: (rank: Rank) => number): Card[] | null => {
    const vals = nat.map((c) => valueOf(c.rank))
    if (new Set(vals).size !== vals.length) return null
    const sorted = [...nat].sort((a, b) => valueOf(a.rank) - valueOf(b.rank) || a.id.localeCompare(b.id))
    const sortedVals = sorted.map((c) => valueOf(c.rank))
    const min = sortedVals[0]!
    const max = sortedVals[sortedVals.length - 1]!
    const span = max - min + 1
    const gaps = span - sorted.length
    if (gaps < 0 || gaps > jokers.length) return null
    if (sorted.length + jokers.length !== cards.length) return null

    const out: Card[] = []
    let ji = 0
    let ni = 0
    for (let v = min; v <= max; v++) {
      if (ni < sorted.length && sortedVals[ni] === v) {
        out.push(sorted[ni++]!)
      } else {
        out.push(jokers[ji++]!)
      }
    }
    while (ji < jokers.length) out.push(jokers[ji++]!)
    return out
  }

  return (
    tryBuild(rankRunValueLow) ??
    (nat.some((c) => c.rank === 'A') ? tryBuild(rankRunValueHighAce) : null) ??
    [...nat, ...jokers]
  )
}

/** Normalize meld card order (runs sorted; sets unchanged). */
export function orderMeldCards(kind: 'set' | 'run', cards: Card[]): Card[] {
  return kind === 'run' ? sortRunCards(cards) : [...cards]
}

export function canLayOff(
  meldCards: Card[],
  kind: 'set' | 'run',
  add: Card[],
  config?: RummyConfig,
): string | null {
  if (add.length === 0) return 'No cards to add'
  if (meldCards.length < 3) return 'Not a complete meld'
  const next = [...meldCards, ...add]
  const j = Boolean(config?.allowJokersInMelds)
  if (kind === 'set') {
    if (next.length > 4) return 'Sets may have at most 4 cards'
    if (!isSet(next, j)) return 'Layoff must match the set rank'
    return null
  }
  if (!isRun(next, j)) return 'Layoff must extend the run'
  return null
}

/** Runs of neighbouring cards in `hand` (same suit) that include `card`, longest first. */
function chainsThrough(hand: Card[], card: Card): Card[][] {
  const out: Card[][] = []
  for (const valueOf of [rankRunValueLow, rankRunValueHighAce]) {
    const byValue = new Map<number, Card>()
    for (const c of hand) if (c.suit === card.suit) byValue.set(valueOf(c.rank), c)
    const at = valueOf(card.rank)
    byValue.set(at, card)
    let lo = at
    let hi = at
    while (byValue.has(lo - 1)) lo -= 1
    while (byValue.has(hi + 1)) hi += 1
    for (let a = lo; a <= at; a++) {
      for (let b = hi; b >= at; b--) {
        const chain: Card[] = []
        for (let v = a; v <= b; v++) chain.push(byValue.get(v)!)
        out.push(chain)
      }
    }
  }
  return out
}

/** Can `card` be melded or laid off right now, using the rest of `hand` if needed? (No wild cards.) */
export function canUseCard(
  hand: Card[],
  card: Card,
  players: { melds: { kind: 'set' | 'run'; cards: Card[] }[] }[],
  config?: RummyConfig,
): boolean {
  const rest = hand.filter((c) => c.id !== card.id)
  if (rest.filter((c) => c.rank === card.rank).length >= 2) return true
  const chains = chainsThrough(rest, card)
  if (chains.some((c) => isRun(c))) return true
  return players.some((p) =>
    p.melds.some((m) => [[card], ...chains].some((add) => canLayOff(m.cards, m.kind, add, config) == null)),
  )
}

/** Rummy 500: which discards the player to move could take and use this turn. */
export function usableDiscards(state: RummyState): boolean[] {
  const me = state.players[state.current]
  if (!me) return []
  return state.discard.map((card, i) =>
    canUseCard([...me.hand, ...state.discard.slice(i)], card, state.players, state.config),
  )
}

/** Melds that accept these hand cards as a layoff (any player's table melds). */
export function layoffTargets(
  players: { seat: number; name: string; melds: { id: string; kind: 'set' | 'run'; cards: Card[] }[] }[],
  add: Card[],
  config?: RummyConfig,
): { seat: number; meldId: string; ownerName: string; kind: 'set' | 'run' }[] {
  if (add.length === 0) return []
  const out: { seat: number; meldId: string; ownerName: string; kind: 'set' | 'run' }[] = []
  for (const pl of players) {
    for (const m of pl.melds) {
      if (canLayOff(m.cards, m.kind, add, config) == null) {
        out.push({ seat: pl.seat, meldId: m.id, ownerName: pl.name, kind: m.kind })
      }
    }
  }
  return out
}
