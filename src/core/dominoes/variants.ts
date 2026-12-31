import type { DominoConfig, DominoVariant } from './types'

export const DOMINO_MAX_PLAYERS = 4
export const DOMINO_MIN_PLAYERS = 2

export type DominoVariantInfo = {
  value: DominoVariant
  label: string
  blurb: string
  goals: number[]
  goalLabel: string
  defaultGoal: number
  rules: string[]
}

export const DOMINO_VARIANTS: DominoVariantInfo[] = [
  {
    value: 'draw',
    label: 'Draw',
    blurb: 'Match an end. If you can’t, draw until you can.',
    goals: [50, 100, 150],
    goalLabel: 'Play to',
    defaultGoal: 100,
    rules: [
      'Match either end of the row. The highest double starts the first round, and the round winner starts the next.',
      'If nothing fits, draw until something does. When the draw pile is empty, you pass.',
      'Go out first to score the dots left in every other hand. If nobody can play, the lightest hand scores the difference.',
    ],
  },
  {
    value: 'block',
    label: 'Block',
    blurb: 'No drawing. Match an end or pass.',
    goals: [50, 100, 150],
    goalLabel: 'Play to',
    defaultGoal: 100,
    rules: [
      'Everyone gets seven tiles and nobody draws. Match either end of the row, or pass.',
      'Go out first to score the dots left in every other hand. If nobody can play, the lightest hand scores the difference.',
    ],
  },
  {
    value: 'fives',
    label: 'All Fives',
    blurb: 'Score whenever the open ends add up to a multiple of five.',
    goals: [100, 150, 250],
    goalLabel: 'Play to',
    defaultGoal: 150,
    rules: [
      'Add up the open ends after you play. If the total divides by five, you score it.',
      'The first double is the spinner. Once both of its sides are covered, you can also build up and down from it.',
      'A double at an end counts both halves. If nothing fits, draw until something does.',
      'Going out scores the dots left in every other hand, rounded to the nearest five.',
    ],
  },
  {
    value: 'mexican',
    label: 'Mexican Train',
    blurb: 'Build your own train from the engine. Lowest score wins.',
    goals: [3, 5, 13],
    goalLabel: 'Rounds',
    defaultGoal: 3,
    rules: [
      'Every train starts from the double in the middle. Play on your own train or on the Mexican Train.',
      'If nothing fits, draw one tile. If that doesn’t fit either, your train opens and anyone can play on it until you add to it again.',
      'After a double, play again to cover it. If you can’t, the next player has to cover it before anything else is played.',
      'Dots left in your hand count against you. The lowest total after the last round wins.',
    ],
  },
  {
    value: 'triangle',
    label: 'Triangle Dominoes',
    blurb: 'Three-sided tiles. Match the edges and build bridges.',
    goals: [200, 400, 600],
    goalLabel: 'Play to',
    defaultGoal: 400,
    rules: [
      'Match two numbers along an edge. Every corner that touches must match too. You score the sum of the tile.',
      'A bridge joins an edge to the corner opposite and scores 40 more. Closing a hexagon scores 50 more.',
      'If nothing fits, draw up to three tiles for 5 points off each. If you still can’t play, lose 10 more.',
      'Going out scores 25 plus every number left in the other hands.',
    ],
  },
  {
    value: 'crossroads',
    label: 'Crossroads',
    blurb: 'Play off any side of a tile. Match more, score more.',
    goals: [100, 150, 250],
    goalLabel: 'Play to',
    defaultGoal: 150,
    rules: [
      'Play against any side of any tile. Every number that touches another tile has to match it.',
      'Add up the numbers you matched, then multiply by how many matches you made. A 3 and a 5 score 8 times 2, or 16.',
      'A blank adds nothing, but it still counts as a match. If nothing fits, draw until something does.',
      'Going out scores the dots left in every other hand.',
    ],
  },
]

export function dominoInfo(v: DominoVariant): DominoVariantInfo {
  return DOMINO_VARIANTS.find((x) => x.value === v) ?? DOMINO_VARIANTS[0]!
}

export function dominoConfig(variant: DominoVariant): DominoConfig {
  return { variant, goal: dominoInfo(variant).defaultGoal }
}

export const DEFAULT_DOMINO: DominoConfig = dominoConfig('draw')

export function normalizeDominoConfig(raw: Partial<DominoConfig> | undefined): DominoConfig {
  const info = dominoInfo(raw?.variant ?? 'draw')
  const goal = Number(raw?.goal)
  return { variant: info.value, goal: info.goals.includes(goal) ? goal : info.defaultGoal }
}

/** Trains and triangles have their own tables. The rest share one row. */
export const isLineGame = (v: DominoVariant) => v === 'draw' || v === 'block' || v === 'fives'

/** Lowest total wins only in Mexican Train. */
export const lowWins = (v: DominoVariant) => v === 'mexican'

export function handSize(v: DominoVariant, players: number): number {
  if (v === 'mexican') return 15
  if (v === 'triangle') return players === 2 ? 9 : 7
  if (v === 'block') return 7
  if (v === 'crossroads') return players === 4 ? 6 : 7
  return players === 2 ? 7 : 5
}
