import { canDraw, legalPlays } from '../core/dominoes/engine'
import type { DominoEvent, DominoState } from '../core/dominoes/types'
import { isLineGame, lowWins } from '../core/dominoes/variants'

/** Highest side first, the way people say it: "six-four". */
export const sayTile = (sides: number[]) => (sides.length === 2 ? [...sides].sort((a, b) => b - a) : sides).join('-')

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What a player has done since their turn last came round. */
export function lastTurn(s: DominoState, player: number): string {
  const mine: DominoEvent[] = []
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i]!
    if (e.kind === 'deal') break
    if (e.player === player) mine.unshift(e)
    else if (mine.length) break
  }
  if (!mine.length) return ''
  const draws = mine.filter((e) => e.kind === 'draw').length
  const played = mine.filter((e) => e.kind === 'play').map((e) => sayTile(e.sides!))
  const passed = mine.some((e) => e.kind === 'pass')
  const points = mine.reduce((n, e) => n + e.points, 0)
  const words = [draws ? `drew ${draws}` : '', played.length ? `played ${played.join(', ')}` : '', passed ? 'passed' : ''].filter(Boolean).join(', ')
  return `${words[0]!.toUpperCase()}${words.slice(1)}${points ? ` (${points > 0 ? '+' : '−'}${Math.abs(points)})` : ''}`
}

/** One line for the thing that just happened. */
export function eventLine(s: DominoState, e: DominoEvent, name: string): string {
  if (e.kind === 'deal') return `${name} ${name === 'You' ? 'start' : 'starts'} round ${s.round}`
  if (e.kind === 'draw') return `${name} drew a tile`
  if (e.kind === 'pass') {
    if (e.note === 'train open') return `${name} passed. ${name === 'You' ? 'Your' : 'Their'} train is open`
    return `${name} passed`
  }
  const tile = sayTile(e.sides!)
  if (e.points > 0) {
    const why = isLineGame(s.config.variant) ? '' : e.note === 'bridge' || e.note.includes('hexagon') ? ` with a ${e.note}` : e.note.includes('matches') ? ` with ${e.note}` : ''
    return `${name} played ${tile}${why} for ${e.points}`
  }
  if (e.note === 'double') return `${name} played a double, ${tile}, and ${name === 'You' ? 'go' : 'goes'} again`
  return `${name} played ${tile}`
}

/** What the player at this HUD should do now. */
export function prompt(s: DominoState, picked: number | null): string {
  const v = s.config.variant
  const plays = legalPlays(s)
  if (!plays.length) {
    const why = s.mustCover != null ? 'You can’t cover the double.' : 'Nothing fits.'
    if (canDraw(s)) return `${why} Draw a tile${v === 'triangle' ? ' for 5 points off' : ''}`
    if (v === 'mexican') return s.trains[s.current]!.open ? `${why} Pass your turn` : `${why} Pass, and your train opens`
    return `${why} Pass${v === 'triangle' ? ' for 10 points off' : ' your turn'}`
  }
  const tile = picked == null ? null : s.players[s.current]!.hand.find((t) => t.id === picked)
  if (s.lead != null) {
    const lead = s.players[s.current]!.hand.find((t) => t.id === s.lead)
    return lead ? `You start with your highest tile, ${sayTile(lead.sides)}` : 'You start'
  }
  if (tile && v === 'crossroads') return `Tap a green square to place ${sayTile(tile.sides)}`
  if (tile) {
    const spots = plays.filter((p) => p.tile === tile.id).length
    const place = v === 'mexican' ? 'train' : 'spot'
    return `Tap ${spots > 1 ? 'a' : 'the'} green ${place} to play ${sayTile(tile.sides)}`
  }
  if (s.mustCover != null) return 'Cover the double before anything else'
  return s.line.length || s.cells.length || s.grid.length || s.trains.some((t) => t.tiles.length) ? 'Your turn. Choose a lit tile' : 'You start. Choose a tile'
}

/** Headline and reason for the results card. */
export function roundSummary(s: DominoState, me: number): { headline: string; detail: string; tone: 'good' | 'bad' | 'even' } {
  const r = s.result!
  const v = s.config.variant
  const who = r.winner == null ? '' : s.players[r.winner]!.name
  const won = r.winner === me
  const points = r.winner == null ? 0 : r.rows[r.winner]!.bonus
  const unit = v === 'triangle' ? 'points' : 'dots'
  if (r.winner == null)
    return {
      headline: 'Nobody could play',
      detail: v === 'mexican' ? 'Everyone adds the dots left in their hand.' : 'The lightest hands tied, so nobody scores for the round.',
      tone: 'even',
    }
  const headline = `${won ? 'You win' : `${who} wins`} the round`
  const tone = won ? 'good' : 'bad'
  if (v === 'mexican')
    return {
      headline: r.reason === 'out' ? `${won ? 'You' : who} went out` : `Nobody could play. ${won ? 'You have' : `${who} has`} the lightest hand`,
      detail: 'Dots left in your hand are added to your score.',
      tone,
    }
  if (r.reason === 'blocked') return { headline, detail: `Nobody could play. The lightest hand scores the difference, ${count(points, 'point')}.`, tone }
  return {
    headline,
    detail:
      v === 'triangle'
        ? `${won ? 'You' : who} went out for 25, plus ${points - 25} left in the other hands.`
        : `${won ? 'You' : who} went out and ${won ? 'score' : 'scores'} ${points} for the ${unit} left in the other hands.`,
    tone,
  }
}

export function goalLine(s: DominoState): string {
  if (lowWins(s.config.variant)) return 'Lowest score wins'
  return `First to ${s.config.goal} wins`
}
