import { upperFace } from '../core/yotsy/categories'
import type { YotsyCategory, YotsyVariant } from '../core/yotsy/types'

/** Short scoring hint printed beside a scorecard row. */
export function yotsyHint(c: YotsyCategory, v: YotsyVariant): string {
  const face = upperFace(c)
  if (face != null) return `Count ${face}s`
  if (v === 'kismet') {
    const k: Partial<Record<YotsyCategory, string>> = {
      twoPairColor: 'Dice total',
      threeKind: 'Dice total',
      straight: '30',
      flush: '35',
      fullHouse: 'Total + 15',
      fullHouseColor: 'Total + 20',
      fourKind: 'Total + 25',
      yarborough: 'Dice total',
      kismet: 'Total + 50',
    }
    return k[c] ?? ''
  }
  if (v === 'yacht') {
    const y: Partial<Record<YotsyCategory, string>> = {
      fullHouse: 'Dice total',
      fourKind: 'Four dice',
      smallStraight: '1–5 · 30',
      largeStraight: '2–6 · 30',
      chance: 'Dice total',
      yahtzee: '50',
    }
    return y[c] ?? ''
  }
  if (v === 'generala') {
    const g: Partial<Record<YotsyCategory, string>> = {
      straight: '20 · 25 served',
      fullHouse: '30 · 35 served',
      fourKind: '40 · 45 served',
      generala: '60',
      doubleGenerala: '100',
    }
    return g[c] ?? ''
  }
  const k: Partial<Record<YotsyCategory, string>> = {
    threeKind: 'Dice total',
    fourKind: 'Dice total',
    fullHouse: '25',
    smallStraight: '30',
    largeStraight: '40',
    yahtzee: '50',
    chance: 'Dice total',
  }
  return k[c] ?? ''
}

export function yotsyBonusGoal(sub: number, v: YotsyVariant): { goal: number; reward: number } | null {
  if (v === 'kismet') {
    if (sub < 63) return { goal: 63, reward: 35 }
    if (sub < 71) return { goal: 71, reward: 55 }
    if (sub < 78) return { goal: 78, reward: 75 }
    return null
  }
  if (v === 'classic' && sub < 63) return { goal: 63, reward: 35 }
  return null
}
