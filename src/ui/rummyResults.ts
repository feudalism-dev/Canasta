import type { Card } from '../core/cards'
import { cardsPoints, handDeadwood } from '../core/rummy/score'
import type { RummyMeld, RummyState } from '../core/rummy/types'
import { isGinStyle } from '../core/rummy/variants'
import { signed, type ResultTone } from './trickResults'

export type RummyResultRow = {
  key: string
  name: string
  ours: boolean
  detail: string
  delta: number
  total: number
  leader: boolean
  /** Cards still held when the hand ended. */
  left: Card[]
  /** Gin and Oklahoma only: melds shown after the knock. */
  melds: RummyMeld[]
}

export type RummyHandResult = {
  headline: string
  detail: string
  tone: ResultTone
  rows: RummyResultRow[]
}

/** Rummy 500: points a player earned from cards on the table, layoffs included. */
export function tablePoints(state: RummyState, index: number): number {
  const me = state.players[index]!
  const laidByOthers = new Set(state.players.filter((p) => p !== me).flatMap((p) => p.scoredLayoffs.map((c) => c.id)))
  const own = me.melds.flatMap((m) => m.cards).filter((c) => !laidByOthers.has(c.id))
  return cardsPoints(own, state.config) + cardsPoints(me.scoredLayoffs, state.config)
}

function rowsOf(state: RummyState, localIndex: number): RummyResultRow[] {
  const low = state.config.scoreAscending
  const gin = isGinStyle(state.config.variant)
  const shown = state.players.some((p) => p.melds.length > 0)
  const best = (low ? Math.min : Math.max)(...state.players.map((p) => p.score))
  return state.players
    .map((p, i) => {
      const held = handDeadwood(p.hand, state.config)
      let detail = held ? `Left holding ${held}` : 'Nothing left in hand'
      if (gin) detail = shown ? `${held} deadwood` : ''
      else if (state.config.meldScoring) detail = `Melds ${tablePoints(state, i)}, hand ${signed(-held)}`
      return {
        key: p.id,
        name: i === localIndex ? 'You' : p.name,
        ours: i === localIndex,
        detail,
        delta: state.lastHandScores?.find((l) => l.playerId === p.id)?.delta ?? 0,
        total: p.score,
        leader: p.score === best,
        left: gin && !shown ? [] : p.hand,
        melds: gin ? p.melds : [],
      }
    })
    .sort((a, b) => (low ? a.total - b.total : b.total - a.total))
}

/** What the hand meant for this player, plus a row for everyone. */
export function rummyHandResult(state: RummyState, localIndex: number): RummyHandResult {
  const rows = rowsOf(state, localIndex)
  const mine = rows.find((r) => r.ours)!
  const me = state.players[localIndex]!

  if (isGinStyle(state.config.variant)) {
    const knocker = state.current
    const other = state.players.findIndex((_, i) => i !== knocker)
    const winner = state.players.findIndex((p) => state.lastHandScores?.some((l) => l.playerId === p.id && l.delta > 0))
    if (winner < 0) {
      const tied = state.players.some((p) => p.melds.length > 0)
      return {
        headline: tied ? 'No score' : 'The stock ran out',
        detail: 'Nobody scores this hand.',
        tone: 'even',
        rows,
      }
    }
    const opp = state.players[localIndex === knocker ? other : knocker]!
    const won = winner === localIndex
    const wentGin = state.players[knocker]!.hand.length === 0
    const undercut = winner !== knocker
    const theirs = handDeadwood(opp.hand, state.config)
    const yours = handDeadwood(me.hand, state.config)
    const bonus = wentGin ? state.config.ginBonus : undercut ? state.config.undercutBonus : 0
    const extra = [
      bonus ? `${bonus} bonus for ${wentGin ? 'gin' : 'the undercut'}.` : '',
      state.scoreMultThisHand > 1 ? 'Spade upcard: double score.' : '',
    ]
    return {
      headline: wentGin
        ? won ? 'Gin!' : `${opp.name} has gin`
        : undercut
          ? won ? `You undercut ${opp.name}!` : `${opp.name} undercut you`
          : won ? 'Your knock wins!' : `${opp.name}'s knock wins`,
      detail: [`Deadwood: you ${yours}, ${opp.name} ${theirs}.`, ...extra].filter(Boolean).join(' '),
      tone: won ? 'good' : 'bad',
      rows,
    }
  }

  const outIdx = state.players.findIndex((p) => p.hand.length === 0)
  const held = handDeadwood(me.hand, state.config)
  if (state.config.meldScoring) {
    return {
      headline: outIdx < 0 ? 'The stock ran out' : outIdx === localIndex ? 'You went out!' : `${state.players[outIdx]!.name} went out`,
      detail: held
        ? `You scored ${tablePoints(state, localIndex)} on the table and lost ${held} for cards in hand.`
        : `You scored ${tablePoints(state, localIndex)} on the table.`,
      tone: mine.delta > 0 ? 'good' : mine.delta < 0 ? 'bad' : 'even',
      rows,
    }
  }
  if (outIdx < 0) {
    return { headline: 'The stock ran out', detail: 'Nobody scores this hand.', tone: 'even', rows }
  }
  const won = outIdx === localIndex
  return {
    headline: won ? 'You went out!' : `${state.players[outIdx]!.name} went out`,
    detail: won ? 'You add nothing. Everyone else adds the cards they held.' : `You were holding ${held} points.`,
    tone: won ? 'good' : 'bad',
    rows,
  }
}

export function rummyMatchResult(state: RummyState, localIndex: number): { headline: string; detail: string; won: boolean } {
  const winner = state.players.findIndex((p) => p.id === state.winnerId)
  const won = winner === localIndex
  const mine = state.players[localIndex]!.score
  return {
    headline: won ? 'You win!' : `${state.players[winner]?.name ?? 'Nobody'} wins`,
    detail: `You finished with ${mine < 0 ? signed(mine) : mine}. ${state.config.scoreAscending ? 'Lowest' : 'Highest'} score wins.`,
    won,
  }
}
