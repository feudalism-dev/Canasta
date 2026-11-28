import { buildRowShamBoDeck, shuffleDeck, sortHand } from './deck'
import { directionLabel, rowShamBoConfig, rowShamBoVariantLabel } from './variants'
import type {
  RowShamBoDirection,
  RowShamBoPlayer,
  RowShamBoState,
  RowShamBoVariant,
} from './types'

export const ACTION_TIMEOUT_MS = 60_000

export function cloneRowShamBo(state: RowShamBoState): RowShamBoState {
  return structuredClone(state)
}

export function createRowShamBoMatch(
  names: string[],
  computers: boolean[],
  variant: RowShamBoVariant = 'classic',
  playTo = 100,
  seed = Date.now(),
): RowShamBoState {
  const config = rowShamBoConfig(variant, names.length, playTo)
  const n = config.playerCount
  const useNames = names.slice(0, n)
  while (useNames.length < n) useNames.push(`P${useNames.length + 1}`)
  const useComp = computers.slice(0, n)
  while (useComp.length < n) useComp.push(true)

  const players: RowShamBoPlayer[] = useNames.map((name, i) => ({
    id: `p${i}`,
    name,
    seat: i,
    isComputer: Boolean(useComp[i]),
    hand: [],
    passCardId: null,
    receivedCardId: null,
    playCardId: null,
    gameScore: 0,
    matchScore: 0,
  }))

  const rng = seed
  const button = Math.abs(rng) % n

  const state: RowShamBoState = {
    config,
    players,
    phase: 'chooseDir',
    button,
    direction: null,
    stock: [],
    discard: [],
    tablePlays: players.map(() => null),
    revealed: players.map(() => false),
    passedThisGame: false,
    handNumber: 0,
    gameNumber: 1,
    actionDeadline: null,
    resolveSteps: [],
    resolveStepIndex: -1,
    resolveSubphase: 'idle',
    resolveAckAt: null,
    lastHandScores: null,
    winnerId: null,
    matchTied: false,
    log: [],
    lastMessage: null,
  }
  return dealNewGame(state, seed)
}

export function dealNewGame(state: RowShamBoState, seed: number): RowShamBoState {
  const next = cloneRowShamBo(state)
  next.stock = shuffleDeck(buildRowShamBoDeck(next.config.variant), seed)
  next.discard = []
  next.handNumber = 0
  next.resolveSteps = []
  next.resolveStepIndex = -1
  next.resolveSubphase = 'idle'
  next.resolveAckAt = null
  next.lastHandScores = null
  next.winnerId = null
  next.matchTied = false
  next.actionDeadline = null
  next.passedThisGame = false
  next.tablePlays = next.players.map(() => null)
  next.revealed = next.players.map(() => false)
  for (const pl of next.players) {
    pl.hand = []
    pl.passCardId = null
    pl.receivedCardId = null
    pl.playCardId = null
    pl.gameScore = 0
  }
  // Deal 5 each
  const n = next.players.length
  for (let c = 0; c < 5; c++) {
    for (let p = 0; p < n; p++) {
      const card = next.stock[0]
      if (!card) break
      next.stock = next.stock.slice(1)
      next.players[p]!.hand.push(card)
    }
  }
  for (const pl of next.players) pl.hand = sortHand(pl.hand)
  return startGame(next, seed + 17)
}

export function pickDirection(seed: number): RowShamBoDirection {
  return seed % 2 === 0 ? 'cw' : 'ccw'
}

/** True when CW/CCW are identical (one neighbor each way). */
export function directionIsNoOp(playerCount: number): boolean {
  return playerCount <= 2
}

/** Game open: randomize direction for the once-per-game pass (and round 1 fights). */
export function startGame(state: RowShamBoState, seed: number): RowShamBoState {
  const next = cloneRowShamBo(state)
  next.direction = pickDirection(seed)
  next.passedThisGame = false
  next.handNumber = 0
  next.resolveSteps = []
  next.resolveStepIndex = -1
  next.resolveSubphase = 'idle'
  next.resolveAckAt = null
  next.lastHandScores = null
  next.actionDeadline = null
  next.tablePlays = next.players.map(() => null)
  next.revealed = next.players.map(() => false)
  for (const pl of next.players) {
    pl.passCardId = null
    pl.receivedCardId = null
    pl.playCardId = null
  }
  const label = rowShamBoVariantLabel(next.config.variant)
  const lead = next.players[next.button]!
  if (directionIsNoOp(next.players.length)) {
    // 2p: CW/CCW are the same — skip the randomizer spin.
    drawUpToFive(next)
    next.phase = 'pass'
    next.handNumber = 1
    next.actionDeadline = Date.now() + ACTION_TIMEOUT_MS
    next.log.push(
      `Game ${next.gameNumber} — ${label}. 2 players — direction skipped. Button: ${lead.name}.`,
    )
    next.lastMessage = `Pass once this game, then fight. ${lead.name} has the button.`
    return next
  }
  next.phase = 'chooseDir'
  const dir = directionLabel(next.direction)
  next.log.push(
    `Game ${next.gameNumber} — ${label}. Pass/fight direction: ${dir}. Button: ${lead.name}.`,
  )
  next.lastMessage = `Randomizer… ${dir}! Pass once this game, then fight. ${lead.name} has the button.`
  return next
}

/** Later rounds: re-roll fight direction (no pass). UI spins via chooseDir → ackDir → play. */
export function startRound(state: RowShamBoState, seed = Date.now()): RowShamBoState {
  const next = cloneRowShamBo(state)
  next.handNumber += 1
  next.direction = pickDirection(seed)
  next.resolveSteps = []
  next.resolveStepIndex = -1
  next.resolveSubphase = 'idle'
  next.resolveAckAt = null
  next.lastHandScores = null
  next.actionDeadline = null
  next.tablePlays = next.players.map(() => null)
  next.revealed = next.players.map(() => false)
  for (const pl of next.players) {
    pl.passCardId = null
    pl.receivedCardId = null
    pl.playCardId = null
  }
  const lead = next.players[next.button]!
  if (directionIsNoOp(next.players.length)) {
    drawUpToFive(next)
    next.phase = 'play'
    next.actionDeadline = Date.now() + ACTION_TIMEOUT_MS
    next.log.push(`Round ${next.handNumber} — 2 players, direction skipped. Button: ${lead.name}.`)
    next.lastMessage = `Round ${next.handNumber} — select a card to play face-down.`
    return next
  }
  next.phase = 'chooseDir'
  const dir = directionLabel(next.direction)
  next.log.push(`Round ${next.handNumber} — fight direction: ${dir}. Button: ${lead.name}.`)
  next.lastMessage = `Randomizer… ${dir}! Round ${next.handNumber} — ready to fight.`
  return next
}

export function drawUpToFive(state: RowShamBoState): void {
  for (const pl of state.players) {
    while (pl.hand.length < 5 && state.stock.length > 0) {
      const c = state.stock[0]!
      state.stock = state.stock.slice(1)
      pl.hand.push(c)
    }
    pl.hand = sortHand(pl.hand)
  }
}

export function withPhysicalSeats(state: RowShamBoState, seats: number[]): RowShamBoState {
  const next = cloneRowShamBo(state)
  for (let i = 0; i < next.players.length; i++) {
    next.players[i]!.seat = seats[i] ?? i
  }
  return next
}

/**
 * Player indices in table order for a direction, starting at `startIndex`.
 *
 * Parlor seats: 0 this-side, 1 right, 2 opposite, 3 left.
 * With the local player drawn at south, top-down clockwise walks left:
 * seat 0 → 3 → 2 → 1 → 0 (decreasing seat among whoever is present).
 */
export function playerOrderByDirection(
  players: { seat: number }[],
  startIndex: number,
  dir: RowShamBoDirection,
): number[] {
  const n = players.length
  if (n === 0) return []
  const ranked = players
    .map((p, i) => ({ i, seat: p.seat }))
    .sort((a, b) => a.seat - b.seat || a.i - b.i)
  let startPos = ranked.findIndex((x) => x.i === startIndex)
  if (startPos < 0) startPos = 0
  // cw = decreasing seat; ccw = increasing seat
  const step = dir === 'cw' ? -1 : 1
  const order: number[] = []
  for (let k = 0; k < n; k++) {
    const pos = (startPos + step * k + n * 8) % n
    order.push(ranked[pos]!.i)
  }
  return order
}

/** Next player index one step in `dir` around the physical table. */
export function nextPlayerIndex(
  players: { seat: number }[],
  fromIndex: number,
  dir: RowShamBoDirection,
): number {
  const order = playerOrderByDirection(players, fromIndex, dir)
  return order[1] ?? fromIndex
}

/** @deprecated use nextPlayerIndex — kept name for call-site clarity on passes */
export function passTargetIndex(
  players: { seat: number }[],
  fromIndex: number,
  dir: RowShamBoDirection,
): number {
  return nextPlayerIndex(players, fromIndex, dir)
}
