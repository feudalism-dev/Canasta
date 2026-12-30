import { describe, expect, it } from 'vitest'
import { makeCard, type Card } from '../core/cards'
import { applyRummyMove } from '../core/rummy/rules'
import { pickRummyBotMove } from '../ai/rummyBot'
import { createRummyMatch } from '../core/rummy/state'
import type { RummyMove, RummyState, RummyVariant } from '../core/rummy/types'
import { rummyEvents, turnSummary } from './rummyEvents'
import { MELD_STEP, fitMelds } from './rummyFit'
import { rummyHandResult, rummyMatchResult, tablePoints } from './rummyResults'

const c = (code: string, deck = 0): Card => makeCard(deck, code.slice(-1) as 'H', code.slice(0, -1) as '7', 0)
const cards = (codes: string): Card[] => codes.split(' ').map((x) => c(x))

function table(variant: RummyVariant, hands: string[]): RummyState {
  const s = createRummyMatch(['Ann', 'Bob', 'Cy'].slice(0, hands.length), hands.map(() => false), variant, 3)
  hands.forEach((h, i) => { s.players[i]!.hand = cards(h) })
  return s
}

function go(s: RummyState, move: RummyMove): RummyState {
  const r = applyRummyMove(s, move)
  if (!r.ok) throw new Error(r.error)
  return r.state
}

const texts = (a: RummyState, b: RummyState) => rummyEvents(a, b).map((e) => e.text)

describe('rummy events', () => {
  it('names each action in a turn', () => {
    const s = table('standard', ['7H 7D 7S 2C', '9H 9D'])
    s.discard = [c('KD')]
    const took = go(s, { t: 'takeDiscard' })
    expect(texts(s, took)).toEqual(['took the K♦'])
    const melded = go(took, { t: 'meld', cardIds: cards('7H 7D 7S').map((x) => x.id) })
    expect(texts(took, melded)).toEqual(['melded three 7s'])
    const threw = go(melded, { t: 'discard', cardId: c('KD').id })
    expect(texts(melded, threw)).toEqual(['discarded the K♦'])
    expect(rummyEvents(melded, threw)[0]!.player).toBe(0)
  })

  it('reports going out, and a knock with its count', () => {
    const s = table('standard', ['2C', '9H 9D'])
    s.drew = true
    s.phase = 'meld'
    expect(texts(s, go(s, { t: 'discard', cardId: c('2C').id }))).toEqual(['discarded the 2♣', 'went out!'])

    const g = table('gin', ['7H 7D 7S 2C 3C 4C 9S 10S JS 4D KH', '9H 9D KC QC'])
    g.drew = true
    g.phase = 'meld'
    expect(texts(g, go(g, { t: 'knock', cardId: c('KH').id }))).toEqual(['knocks with 4!'])
  })
})

describe('every move is announced', () => {
  it.each(['standard', 'gin', 'oklahoma', 'rummy500', 'kalooki'] as const)('%s', (variant) => {
    let s = createRummyMatch(['Ann', 'Bob'], [true, true], variant, 21)
    for (let i = 0; i < 400 && s.phase !== 'roundEnd' && s.phase !== 'matchEnd'; i++) {
      const move = pickRummyBotMove(s)!
      const next = go(s, move)
      const events = rummyEvents(s, next)
      expect(events.length, JSON.stringify(move)).toBeGreaterThan(0)
      expect(events[0]!.player).toBe(s.current)
      s = next
    }
    expect(['roundEnd', 'matchEnd']).toContain(s.phase)
  })

  it('sums up a busy turn in one short line', () => {
    const s = table('standard', ['7H 7D 7S 8C 8D 8S 7C 2C 3C', '9H 9D'])
    s.stock[0] = c('8H')
    const ids = (codes: string) => cards(codes).map((x) => x.id)
    const seat = s.players[0]!.seat
    const moves: RummyMove[] = [
      { t: 'drawStock' },
      { t: 'meld', cardIds: ids('7H 7D 7S') },
      { t: 'meld', cardIds: ids('8C 8D 8S') },
      { t: 'layoff', meldOwnerSeat: seat, meldId: `m${seat}-0`, cardIds: ids('7C') },
      { t: 'layoff', meldOwnerSeat: seat, meldId: `m${seat}-1`, cardIds: ids('8H') },
      { t: 'discard', cardId: c('2C').id },
    ]
    let at = s
    const events = moves.flatMap((m) => {
      const next = go(at, m)
      const e = rummyEvents(at, next)
      at = next
      return e
    })
    expect(turnSummary(events)).toBe('Drew, melded 3 + 3, laid off 7♣ 8♥, threw 2♣')
  })
})

describe('rummy results', () => {
  const ginHand = '7H 7D 7S 2C 3C 4C 9S 10S JS 4D KH'

  function knock(oppHand: string): RummyState {
    const g = table('gin', [ginHand, oppHand])
    g.drew = true
    g.phase = 'meld'
    return go(g, { t: 'knock', cardId: c('KH').id })
  }

  it('explains a winning knock from both sides', () => {
    const s = knock('9H 8D KC QC')
    expect(rummyHandResult(s, 0).headline).toBe('Your knock wins!')
    expect(rummyHandResult(s, 0).tone).toBe('good')
    expect(rummyHandResult(s, 1).headline).toBe("Ann's knock wins")
    expect(rummyHandResult(s, 1).tone).toBe('bad')
  })

  it('explains an undercut from both sides', () => {
    const s = knock('8H 8C 8S AD')
    expect(rummyHandResult(s, 1).headline).toBe('You undercut Ann!')
    expect(rummyHandResult(s, 0).headline).toBe('Bob undercut you')
    expect(rummyHandResult(s, 0).detail).toContain('25 bonus for the undercut')
  })

  it('ranks the low-score games lowest first and shows what was held', () => {
    const s = table('standard', ['2C', '9H 9D', 'KH'])
    s.drew = true
    s.phase = 'meld'
    const end = go(s, { t: 'discard', cardId: c('2C').id })
    const res = rummyHandResult(end, 1)
    expect(res.headline).toBe('Ann went out')
    expect(res.detail).toBe('You were holding 18 points.')
    expect(res.rows.map((r) => [r.name, r.delta])).toEqual([['Ann', 0], ['Cy', 10], ['You', 18]])
  })

  it('credits Rummy 500 layoffs to whoever played them, matching the engine', () => {
    const s = table('rummy500', ['7C 5H', '2D 3D'])
    s.players[1]!.melds = [{ id: 'm1-0', kind: 'set', cards: cards('7H 7D 7S') }]
    s.drew = true
    s.phase = 'meld'
    const laid = go(s, { t: 'layoff', meldOwnerSeat: s.players[1]!.seat, meldId: 'm1-0', cardIds: [c('7C').id] })
    expect([tablePoints(laid, 0), tablePoints(laid, 1)]).toEqual([7, 21])
    const end = go(laid, { t: 'discard', cardId: c('5H').id })
    expect(end.lastHandScores!.map((l) => l.delta)).toEqual([7, 21 - 5])
    expect(rummyHandResult(end, 0).detail).toBe('You scored 7 on the table.')
  })

  it('names the match winner', () => {
    const s = table('standard', ['2C', '9H'])
    s.players[0]!.score = 40
    s.players[1]!.score = 104
    s.winnerId = s.players[0]!.id
    expect(rummyMatchResult(s, 0)).toMatchObject({ headline: 'You win!', won: true })
    expect(rummyMatchResult(s, 1)).toMatchObject({ headline: 'Ann wins', won: false })
  })
})

describe('meld sizing', () => {
  const opts = { max: 130, min: 24, caption: 26, gap: 13, pad: 6 }

  it('uses the full size when there is room and shrinks when there is not', () => {
    expect(fitMelds([3], { w: 780, h: 440 }, opts)).toBe(130)
    const busy = fitMelds(Array(14).fill(4), { w: 990, h: 260 }, opts)
    expect(busy).toBeLessThan(130)
    expect(busy).toBeGreaterThan(40)
  })

  it('keeps a 14-card run inside the area', () => {
    const cw = fitMelds([14], { w: 780, h: 440 }, opts)
    expect(cw * (1 + 13 * MELD_STEP) + 12).toBeLessThanOrEqual(780)
  })
})
