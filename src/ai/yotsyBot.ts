import { UPPER_CATEGORIES, fiveKindCategory } from '../core/yotsy/categories'
import { isYahtzee, valuesOf } from '../core/yotsy/dice'
import { applyYotsyMove } from '../core/yotsy/rules'
import { openCategories, scoreWithJoker } from '../core/yotsy/score'
import { currentPlayer } from '../core/yotsy/state'
import type { YotsyCategory, YotsyMove, YotsyState } from '../core/yotsy/types'

function bestScore(state: YotsyState): { category: YotsyCategory; pts: number } | null {
  const pl = currentPlayer(state)
  const variant = state.config.variant
  const vals = valuesOf(state.dice)
  const open = openCategories(pl.card, variant)
  if (!open.length) return null
  const served = state.rollsLeft === 2
  let best: { category: YotsyCategory; pts: number } | null = null
  for (const c of open) {
    const pts = scoreWithJoker(vals, c, pl.card, variant, { served })
    if (!best || pts > best.pts) best = { category: c, pts }
  }
  if (best && best.pts === 0) {
    const scratchPrefs: YotsyCategory[] =
      variant === 'kismet'
        ? ['yarborough']
        : variant === 'generala'
          ? ['doubleGenerala', 'ones']
          : ['chance']
    for (const s of scratchPrefs) {
      if (open.includes(s)) return { category: s, pts: 0 }
    }
    const upperOpen = UPPER_CATEGORIES.filter((c) => open.includes(c))
    if (upperOpen.length) return { category: upperOpen[upperOpen.length - 1]!, pts: 0 }
  }
  return best
}

function shouldKeepRolling(state: YotsyState): boolean {
  if (state.rollsLeft <= 0) return false
  const vals = valuesOf(state.dice)
  if (isYahtzee(vals)) return false
  const best = bestScore(state)
  if (!best) return false
  if (best.pts >= 25) return false
  if (best.pts >= 15 && state.rollsLeft === 1) return false
  return true
}

function holdForTarget(state: YotsyState): YotsyMove[] {
  const vals = valuesOf(state.dice)
  const counts = [0, 0, 0, 0, 0, 0, 0]
  for (const v of vals) counts[v]!++
  let target = 1
  let bestN = 0
  for (let f = 1; f <= 6; f++) {
    if ((counts[f] ?? 0) >= bestN) {
      bestN = counts[f]!
      target = f
    }
  }
  // Prefer holding toward an open five-kind / high face if close
  const five = fiveKindCategory(state.config.variant)
  const pl = currentPlayer(state)
  if (bestN >= 3 && pl.card[five] == null) {
    /* keep of-a-kind target */
  }
  const moves: YotsyMove[] = []
  for (const d of state.dice) {
    const wantHeld = d.value === target
    if (d.held !== wantHeld) moves.push({ t: 'toggleHold', dieId: d.id })
  }
  return moves
}

export function pickYotsyBotMove(state: YotsyState): YotsyMove | null {
  if (state.phase !== 'play') return null
  const me = currentPlayer(state)
  if (!me.isComputer) return null

  if (!state.hasRolled) return { t: 'roll' }

  if (shouldKeepRolling(state)) {
    const holds = holdForTarget(state)
    if (holds.length) return holds[0]!
    return { t: 'roll' }
  }

  const best = bestScore(state)
  if (!best) return null
  return { t: 'score', category: best.category }
}

export function stepYotsyBot(state: YotsyState): YotsyState | null {
  const move = pickYotsyBotMove(state)
  if (!move) return null
  const res = applyYotsyMove(state, move)
  return res.ok ? res.state : null
}

const THINK_MS_MIN = 900
const THINK_MS_MAX = 1600

function thinkDelayMs(): number {
  return THINK_MS_MIN + Math.floor(Math.random() * (THINK_MS_MAX - THINK_MS_MIN + 1))
}

export async function pumpYotsyBots(
  state: YotsyState,
  opts: {
    isCancelled: () => boolean
    onThinking: (on: boolean) => void
    onStep: (next: YotsyState) => void
    getState?: () => YotsyState
  },
): Promise<YotsyState> {
  let cur = state
  opts.onThinking(true)
  try {
    while (!opts.isCancelled()) {
      if (opts.getState) cur = opts.getState()
      if (cur.phase === 'matchEnd') break
      if (!cur.players[cur.current]?.isComputer) break

      const upcoming = pickYotsyBotMove(cur)
      const wait = upcoming?.t === 'toggleHold' ? 280 : thinkDelayMs()
      await new Promise((r) => window.setTimeout(r, wait))
      if (opts.isCancelled()) break
      if (opts.getState) cur = opts.getState()
      if (cur.phase === 'matchEnd') break
      if (!cur.players[cur.current]?.isComputer) break

      const next = stepYotsyBot(cur)
      if (!next) break
      cur = next
      opts.onStep(cur)
    }
  } finally {
    opts.onThinking(false)
  }
  return cur
}
