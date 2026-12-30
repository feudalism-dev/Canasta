import { suitGlyph, type Card } from '../core/cards'
import { rankRunValueLow } from '../core/rummy/deck'
import { handDeadwood } from '../core/rummy/score'
import { isGinStyle } from '../core/rummy/variants'
import type { RummyState } from '../core/rummy/types'

export type RummyEvent = {
  /** Engine index of the player who acted. */
  player: number
  kind: 'draw' | 'take' | 'meld' | 'layoff' | 'discard' | 'knock' | 'out'
  cards: Card[]
  /** Follows the player's name: "took the K♦". */
  text: string
}

const COUNT = ['no', 'one', 'two', 'three', 'four']

export function cardLabel(card: Card): string {
  return card.rank === 'JOKER' ? 'Joker' : `${card.rank}${suitGlyph(card.suit)}`
}

function rankPlural(card: Card): string {
  const names: Partial<Record<Card['rank'], string>> = { A: 'Aces', K: 'Kings', Q: 'Queens', J: 'Jacks' }
  return names[card.rank] ?? `${card.rank}s`
}

/** "three 7s" or "a run of 4". */
export function meldLabel(kind: 'set' | 'run', cards: Card[]): string {
  if (kind === 'run') return `a run of ${cards.length}`
  const natural = cards.find((c) => c.rank !== 'JOKER') ?? cards[0]!
  return `${COUNT[cards.length] ?? cards.length} ${rankPlural(natural)}`
}

/** What changed between two states of the same hand, in the order it happened. */
export function rummyEvents(prev: RummyState, next: RummyState): RummyEvent[] {
  if (prev.round !== next.round || prev.phase === 'roundEnd' || prev.phase === 'matchEnd') return []
  const player = prev.current
  const over = next.phase === 'roundEnd' || next.phase === 'matchEnd'
  const out: RummyEvent[] = []

  const nextDiscard = new Set(next.discard.map((c) => c.id))
  const taken = prev.discard.filter((c) => !nextDiscard.has(c.id))
  if (taken.length) {
    out.push({
      player,
      kind: 'take',
      cards: taken,
      text: taken.length === 1 ? `took the ${cardLabel(taken[0]!)}` : `took ${taken.length} discards`,
    })
  } else if (next.stock.length < prev.stock.length) {
    out.push({ player, kind: 'draw', cards: [], text: 'drew from the stock' })
  }

  const prevDiscard = new Set(prev.discard.map((c) => c.id))
  const thrown = next.discard.filter((c) => !prevDiscard.has(c.id))

  if (isGinStyle(next.config.variant)) {
    if (over && next.players.some((p) => p.melds.length)) {
      const left = handDeadwood(next.players[player]!.hand, next.config)
      out.push({ player, kind: 'knock', cards: thrown, text: left ? `knocks with ${left}!` : 'has gin!' })
      return out
    }
  } else {
    for (const pl of next.players) {
      const before = new Map((prev.players.find((p) => p.id === pl.id)?.melds ?? []).map((m) => [m.id, m]))
      for (const m of pl.melds) {
        const old = before.get(m.id)
        if (!old) {
          out.push({ player, kind: 'meld', cards: m.cards, text: `melded ${meldLabel(m.kind, m.cards)}` })
          continue
        }
        const had = new Set(old.cards.map((c) => c.id))
        const added = m.cards.filter((c) => !had.has(c.id))
        if (added.length) {
          out.push({ player, kind: 'layoff', cards: added, text: `laid off ${added.map(cardLabel).join(' ')}` })
        }
      }
    }
  }

  if (thrown.length) {
    out.push({ player, kind: 'discard', cards: thrown, text: `discarded the ${cardLabel(thrown[thrown.length - 1]!)}` })
  }
  if (over && next.players[player]!.hand.length === 0) {
    out.push({ player, kind: 'out', cards: [], text: 'went out!' })
  }
  return out
}

/** One player's whole turn in a line short enough for their tile. */
export function turnSummary(events: RummyEvent[]): string {
  const of = (kind: RummyEvent['kind']) => events.filter((e) => e.kind === kind)
  const parts: string[] = []
  if (of('draw').length) parts.push('drew')
  for (const e of of('take')) parts.push(e.cards.length === 1 ? `took ${cardLabel(e.cards[0]!)}` : `took ${e.cards.length}`)
  const melds = of('meld')
  if (melds.length) parts.push(`melded ${melds.map((e) => e.cards.length).join(' + ')}`)
  const laid = of('layoff').flatMap((e) => e.cards)
  if (laid.length) parts.push(`laid off ${laid.length > 2 ? laid.length : laid.map(cardLabel).join(' ')}`)
  for (const e of of('discard')) parts.push(`threw ${cardLabel(e.cards[0]!)}`)
  for (const e of of('knock')) parts.push(e.text.replace('knocks', 'knocked').replace('has gin', 'got gin').replace('!', ''))
  if (of('out').length) parts.push('went out')
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const SUIT_ORDER = 'SHCDJ'

export function sortBySuit(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || rankRunValueLow(a.rank) - rankRunValueLow(b.rank),
  )
}

export function sortByRank(cards: Card[]): Card[] {
  const value = (c: Card) => (c.rank === 'JOKER' ? 99 : rankRunValueLow(c.rank))
  return [...cards].sort((a, b) => value(a) - value(b) || SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit))
}
