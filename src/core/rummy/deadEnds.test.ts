import { describe, expect, it } from 'vitest'
import { makeCard } from '../cards'
import { usableDiscards } from './melds'
import { autoLayoffs } from './partition'
import { applyRummyMove } from './rules'
import { createRummyMatch, dealNextRummyRound } from './state'

describe('turns that could never end', () => {
  it('Rummy 500 refuses a discard the player cannot use', () => {
    const s = createRummyMatch(['A', 'B'], [false, false], 'rummy500', 1)
    s.players[0]!.hand = [makeCard(0, 'C', '4', 0), makeCard(0, 'S', '9', 0)]
    s.discard = [makeCard(0, 'H', '8', 0), makeCard(0, 'D', '3', 0)]
    expect(usableDiscards(s)).toEqual([false, false])
    expect(applyRummyMove(s, { t: 'takeDiscardDeep', fromIndex: 0 }).ok).toBe(false)
    expect(applyRummyMove(s, { t: 'takeDiscard' }).ok).toBe(false)
  })

  it('Rummy 500 allows a card that melds with others from the pile, or lays off through a card in hand', () => {
    const s = createRummyMatch(['A', 'B'], [false, false], 'rummy500', 1)
    s.players[0]!.hand = [makeCard(0, 'C', '8', 0), makeCard(0, 'H', '6', 0)]
    s.players[1]!.melds = [{ id: 'm1-0', kind: 'run', cards: ['3', '4', '5'].map((r) => makeCard(0, 'H', r as '3', 0)) }]
    s.discard = [makeCard(0, 'D', '8', 0), makeCard(0, 'S', '8', 0), makeCard(0, 'H', '7', 0), makeCard(0, 'S', 'K', 0)]
    expect(usableDiscards(s)).toEqual([true, false, true, false])
  })

  it('Kalooki lets a hand of only jokers discard one', () => {
    const s = createRummyMatch(['A', 'B'], [false, false], 'kalooki', 1)
    const jokers = [makeCard(0, 'J', 'JOKER', 0), makeCard(1, 'J', 'JOKER', 0)]
    s.players[0]!.hand = [...jokers, makeCard(0, 'S', '9', 0)]
    s.drew = true
    s.phase = 'meld'
    expect(applyRummyMove(s, { t: 'discard', cardId: jokers[0]!.id }).ok).toBe(false)
    s.players[0]!.hand = jokers
    expect(applyRummyMove(s, { t: 'discard', cardId: jokers[0]!.id }).ok).toBe(true)
  })

  it('passes the opening turn around the table', () => {
    let s = createRummyMatch(['A', 'B', 'C'], [false, false, false], 'standard', 1)
    const openers = [s.current]
    for (let i = 0; i < 3; i++) {
      s = dealNextRummyRound(s, i)
      openers.push(s.current)
    }
    expect(openers).toEqual([0, 1, 2, 0])
  })
})

describe('laying off after a gin knock', () => {
  const run = { id: 'm0-0', kind: 'run' as const, cards: (['9', '10', 'J'] as const).map((r) => makeCard(0, 'S', r, 0)) }
  const config = createRummyMatch(['A', 'B'], [false, false], 'gin', 1).config

  it('keeps the defender\'s own melds whole', () => {
    const hand = [...(['H', 'C', 'S'] as const).map((s) => makeCard(0, s, '8', 0)), makeCard(0, 'D', 'A', 0)]
    expect(autoLayoffs(hand, [run], config).laid).toEqual([])
  })

  it('still lays off loose cards one after another', () => {
    const hand = [makeCard(0, 'S', '7', 0), makeCard(0, 'S', '8', 0), makeCard(0, 'D', 'A', 0)]
    expect(autoLayoffs(hand, [run], config).laid.map((c) => c.rank)).toEqual(['8', '7'])
  })
})
