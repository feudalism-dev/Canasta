import { canDraw, isDouble, legalPlays, openEnds, tilePips, trainEnd } from './engine'
import type { DominoMove, DominoPlay, DominoState, Tile } from './types'

/** Longest run of tiles that can be laid one after another from `from`. Bounded, so it never stalls the HUD. */
export function longestTrain(hand: Tile[], from: number, budget = 4000): Tile[] {
  let best: Tile[] = []
  let bestPips = -1
  let left = budget
  const path: Tile[] = []
  const used = new Set<number>()
  const walk = (end: number, pips: number) => {
    if (path.length > best.length || (path.length === best.length && pips > bestPips)) {
      best = [...path]
      bestPips = pips
    }
    if (left-- <= 0) return
    for (const t of hand) {
      if (used.has(t.id) || !t.sides.includes(end)) continue
      used.add(t.id)
      path.push(t)
      walk(t.sides[0] === end ? t.sides[1]! : t.sides[0]!, pips + tilePips(t))
      path.pop()
      used.delete(t.id)
    }
  }
  walk(from, 0)
  return best
}

function trainValue(s: DominoState, play: DominoPlay): number {
  const me = s.current
  const hand = s.players[me]!.hand
  const tile = hand.find((t) => t.id === play.tile)!
  const at = Number(play.end.slice(1))
  const mine = s.trains[at]!.owner === me
  const plan = longestTrain(hand, trainEnd(s, me))
  let v = tilePips(tile) / 4
  if (mine) {
    v += plan[0]?.id === tile.id ? 14 : -4
    if (s.trains[me]!.open) v += 12
  } else {
    // Tiles that don't belong in the plan go on other trains first.
    v += plan.some((t) => t.id === tile.id) ? -6 : 18
  }
  if (isDouble(tile.sides)) {
    const cover = hand.some((t) => t.id !== tile.id && t.sides.includes(tile.sides[0]!))
    v += cover || hand.length === 1 ? 6 : -10
  }
  return v
}

function lineValue(s: DominoState, play: DominoPlay): number {
  const hand = s.players[s.current]!.hand
  const tile = hand.find((t) => t.id === play.tile)!
  const rest = hand.filter((t) => t.id !== tile.id)
  // The number this play would leave open, and the ends it leaves alone.
  const ends = openEnds(s)
  const at = ends.find((e) => e.end === play.end)
  const fresh = at ? (tile.sides[0] === at.value ? tile.sides[1]! : tile.sides[0]!) : tile.sides[1]!
  const open = [fresh, ...ends.filter((e) => e.end !== play.end).map((e) => e.value)]
  const follow = rest.filter((t) => t.sides.some((n) => open.includes(n))).length
  return play.points * 2 + tilePips(tile) * 0.7 + (isDouble(tile.sides) ? 5 : 0) + follow * 2
}

/** Take the points, and shed heavy tiles when scores are close. */
function crossValue(s: DominoState, play: DominoPlay): number {
  const tile = s.players[s.current]!.hand.find((t) => t.id === play.tile)!
  return play.points + tilePips(tile) * 0.6
}

export function dominoBotMove(s: DominoState): DominoMove {
  if (s.phase === 'roundEnd') return { t: 'next' }
  const plays = legalPlays(s)
  if (!plays.length) return canDraw(s) ? { t: 'draw' } : { t: 'pass' }
  const v = s.config.variant
  const value = (p: DominoPlay) => (v === 'mexican' ? trainValue(s, p) : v === 'triangle' ? p.points : v === 'crossroads' ? crossValue(s, p) : lineValue(s, p))
  let best = plays[0]!
  let top = -Infinity
  for (const p of plays) {
    const n = value(p)
    if (n > top) {
      top = n
      best = p
    }
  }
  return { t: 'play', tile: best.tile, end: best.end }
}
