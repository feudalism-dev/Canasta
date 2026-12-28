/**
 * Hit, Stay — pure, unit-testable state machine.
 * Server-authoritative. Callers pass `now` and an RNG so tests stay deterministic.
 */
import {
  ANTE_MS,
  BET_MS,
  DECK_COMPOSITION,
  EXTRA_BOT_SEAT,
  HIT_MS,
  LIMIT_MAX,
  LIMIT_MIN,
  MAX_SEATS,
  MIN_PLAYERS,
  REVEAL_MS,
  ROUND_END_MS,
  SHOWDOWN_MS,
  STARTING_CHIPS,
  TABLE_SEATS,
  type Card,
  type Phase,
  type PlayerState,
  type RoomState,
  type WinnerAward,
} from './types'

export type Rng = () => number

export type EngineState = RoomState & {
  /** Private draw pile — never ship this on a socket. */
  deck: Card[]
}

export type EngineResult =
  | { ok: true; state: EngineState; toasts: Toast[] }
  | { ok: false; error: string }

export type Toast = { text: string; tone: 'info' | 'win' | 'bust' }

export type BetType = 'FOLD' | 'CHECK' | 'CALL' | 'RAISE'
export type TurnType = 'HIT' | 'STAY'

export { DECK_COMPOSITION }

export function cloneEngine(state: EngineState): EngineState {
  return structuredClone(state)
}

export function defaultRng(): number {
  return Math.random()
}

export function randomInt(rng: Rng, min: number, max: number): number {
  const span = max - min + 1
  return min + Math.floor(rng() * span)
}

export function buildDeck(): Card[] {
  const cards: Card[] = []
  let n = 0
  const ranks = [-1, 1, 2, 3, 4, 5, 6, 7]
  for (const value of ranks) {
    const count = DECK_COMPOSITION[value] ?? 0
    for (let i = 0; i < count; i++) {
      cards.push({ id: `c_${n}`, value, isPublic: false })
      n += 1
    }
  }
  return cards
}

export function shuffleDeck(deck: Card[], rng: Rng): Card[] {
  const next = deck.map((c) => ({ ...c }))
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = next[i]!
    next[i] = next[j]!
    next[j] = tmp
  }
  return next
}

export function anteForRound(roundNumber: number): number {
  return 1 + Math.floor((roundNumber - 1) / 10)
}

export function handSum(hand: Card[]): number {
  return hand.reduce((acc, c) => acc + c.value, 0)
}

export function isBust(hand: Card[], targetLimit: number): boolean {
  return handSum(hand) > targetLimit
}

function emptyPlayer(
  seatIndex: number,
  uuid: string,
  displayName: string,
  isBot: boolean,
): PlayerState {
  return {
    seatIndex,
    uuid,
    displayName,
    chips: STARTING_CHIPS,
    currentBet: 0,
    hand: [],
    hasRevealedInitial: false,
    folded: false,
    stayed: false,
    eliminated: false,
    connected: true,
    actedThisBettingRound: false,
    isBot,
  }
}

export function createLobby(roomId: string, hostUuid: string, hostName: string): EngineState {
  return {
    roomId,
    phase: 'LOBBY',
    roundNumber: 0,
    currentAnte: 1,
    targetLimit: 0,
    pot: 0,
    tableHighBet: 0,
    shortestStackCap: 0,
    firstPlayerSeat: 0,
    activeSeat: null,
    turnDeadlineMs: null,
    deckRemaining: 0,
    players: [emptyPlayer(0, hostUuid, hostName || 'Host', false)],
    lastWinners: [],
    hostUuid,
    deck: [],
  }
}

function playerByUuid(state: EngineState, uuid: string): PlayerState | undefined {
  return state.players.find((p) => p.uuid === uuid)
}

function playerAt(state: EngineState, seat: number): PlayerState | undefined {
  return state.players.find((p) => p.seatIndex === seat)
}

function seatedPlayers(state: EngineState): PlayerState[] {
  return [...state.players].sort((a, b) => a.seatIndex - b.seatIndex)
}

function livePlayers(state: EngineState): PlayerState[] {
  return seatedPlayers(state).filter((p) => !p.eliminated)
}

function bettingPlayers(state: EngineState): PlayerState[] {
  return livePlayers(state).filter((p) => !p.folded)
}

function nextFreeSeat(state: EngineState, limit = MAX_SEATS): number | null {
  const used = new Set(state.players.map((p) => p.seatIndex))
  for (let s = 0; s < limit; s++) {
    if (!used.has(s)) return s
  }
  return null
}

function clockwiseFrom(fromSeat: number, step: number): number {
  return (fromSeat + step + MAX_SEATS * 8) % MAX_SEATS
}

function nextMatchingSeat(
  state: EngineState,
  fromSeat: number,
  pred: (p: PlayerState) => boolean,
  includeFrom = false,
): number | null {
  const start = includeFrom ? 0 : 1
  for (let i = start; i < start + MAX_SEATS; i++) {
    const seat = clockwiseFrom(fromSeat, i)
    const p = playerAt(state, seat)
    if (p && pred(p)) return seat
  }
  return null
}

export function shortestStackCap(state: EngineState): number {
  const active = bettingPlayers(state)
  if (active.length === 0) return 0
  return Math.min(...active.map((p) => p.chips + p.currentBet))
}

function refreshCap(state: EngineState): void {
  state.shortestStackCap = shortestStackCap(state)
}

function isAllInOrCapped(p: PlayerState, cap: number): boolean {
  if (p.chips <= 0) return true
  if (p.currentBet >= cap) return true
  return false
}

function toast(toasts: Toast[], text: string, tone: Toast['tone'] = 'info'): void {
  toasts.push({ text, tone })
}

export function joinRoom(
  state: EngineState,
  uuid: string,
  displayName: string,
  opts?: { isBot?: boolean },
): EngineResult {
  const next = cloneEngine(state)
  const existing = playerByUuid(next, uuid)
  if (existing) {
    existing.connected = true
    existing.displayName = displayName || existing.displayName
    return { ok: true, state: next, toasts: [] }
  }
  if (next.phase !== 'LOBBY') {
    return { ok: false, error: 'Match already started.' }
  }
  if (next.players.length >= MAX_SEATS) {
    return { ok: false, error: 'Table is full.' }
  }
  const seat = nextFreeSeat(next, opts?.isBot ? MAX_SEATS : TABLE_SEATS)
  if (seat == null) return { ok: false, error: 'Table is full.' }
  next.players.push(emptyPlayer(seat, uuid, displayName || `Seat ${seat + 1}`, Boolean(opts?.isBot)))
  next.players.sort((a, b) => a.seatIndex - b.seatIndex)
  return { ok: true, state: next, toasts: [] }
}

export function fillBots(state: EngineState, count: number): EngineResult {
  let cur = state
  const want = Math.max(0, Math.min(MAX_SEATS, count))
  while (cur.players.length < want) {
    const n = cur.players.length
    const res = joinRoom(cur, `bot-${n}`, `Bot ${n}`, { isBot: true })
    if (!res.ok) return res
    cur = res.state
  }
  return { ok: true, state: cur, toasts: [] }
}

/** Build a lobby whose players keep their physical table seats (0–3); seat 4 is bot-only. */
export function createSeatedLobby(
  roomId: string,
  hostUuid: string,
  seats: { seatIndex: number; uuid: string; displayName: string; isBot: boolean }[],
): EngineState {
  const lobby = createLobby(roomId, hostUuid, '')
  lobby.players = seats
    .filter((s) => (s.seatIndex >= 0 && s.seatIndex < TABLE_SEATS) || (s.seatIndex === EXTRA_BOT_SEAT && s.isBot))
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((s) => emptyPlayer(s.seatIndex, s.uuid, s.displayName || `Seat ${s.seatIndex + 1}`, s.isBot))
  return lobby
}

/** Seat the optional computer player in the reserved fifth seat. */
export function addExtraBot(state: EngineState, displayName = 'Computer'): EngineResult {
  if (state.phase !== 'LOBBY') return { ok: false, error: 'Match already started.' }
  if (playerAt(state, EXTRA_BOT_SEAT)) return { ok: false, error: 'The extra seat is taken.' }
  const next = cloneEngine(state)
  next.players.push(emptyPlayer(EXTRA_BOT_SEAT, 'bot-extra', displayName, true))
  next.players.sort((a, b) => a.seatIndex - b.seatIndex)
  return { ok: true, state: next, toasts: [] }
}

function resetRoundFlags(p: PlayerState): void {
  p.currentBet = 0
  p.hand = []
  p.hasRevealedInitial = false
  p.folded = false
  p.stayed = false
  p.actedThisBettingRound = false
}

function dealHands(state: EngineState): void {
  const active = livePlayers(state)
  for (const p of active) p.hand = []
  for (let round = 0; round < 3; round++) {
    for (const p of active) {
      const card = state.deck.pop()
      if (!card) return
      p.hand.push({ ...card, isPublic: false })
    }
  }
  state.deckRemaining = state.deck.length
}

function enterAnteAndRoll(state: EngineState, rng: Rng, now: number, toasts: Toast[]): void {
  state.phase = 'ANTE_AND_ROLL'
  state.roundNumber += 1
  state.currentAnte = anteForRound(state.roundNumber)
  state.pot = 0
  state.tableHighBet = 0
  state.lastWinners = []
  state.lastBet = null
  state.activeSeat = null

  for (const p of state.players) {
    resetRoundFlags(p)
    if (p.eliminated || p.chips <= 0) {
      p.folded = true
      continue
    }
    const pay = Math.min(state.currentAnte, p.chips)
    p.chips -= pay
    p.currentBet = pay
    state.pot += pay
    if (pay > state.tableHighBet) state.tableHighBet = pay
  }

  state.targetLimit = randomInt(rng, LIMIT_MIN, LIMIT_MAX)
  // Renumber after shuffling so a card id never reveals its rank.
  state.deck = shuffleDeck(buildDeck(), rng).map((c, i) => ({ ...c, id: `c_${i}` }))
  dealHands(state)
  refreshCap(state)
  state.turnDeadlineMs = now + ANTE_MS
  toast(toasts, `Round ${state.roundNumber} · Ante ${state.currentAnte} · Limit ${state.targetLimit}`)
}

function enterChooseReveal(state: EngineState, now: number): void {
  state.phase = 'CHOOSE_REVEAL'
  state.activeSeat = null
  state.turnDeadlineMs = now + REVEAL_MS
}

function startBetting(state: EngineState, phase: 'BETTING_1' | 'BETTING_2', now: number): void {
  state.phase = phase
  for (const p of state.players) p.actedThisBettingRound = false
  refreshCap(state)
  // Skip seats that are already all-in / capped — they cannot act.
  const seat = nextMatchingSeat(state, state.firstPlayerSeat, (p) => needsBetAction(state, p), true)
  if (seat == null || bettingRoundComplete(state)) {
    finishBetting(state, now)
    return
  }
  state.activeSeat = seat
  state.turnDeadlineMs = now + BET_MS
}

function bettingRoundComplete(state: EngineState): boolean {
  const active = bettingPlayers(state)
  if (active.length <= 1) return true
  refreshCap(state)
  return active.every((p) => {
    if (!p.actedThisBettingRound && p.chips > 0 && p.currentBet < state.shortestStackCap) {
      return false
    }
    if (p.currentBet >= state.tableHighBet) return true
    if (isAllInOrCapped(p, state.shortestStackCap)) return true
    return false
  })
}

function finishBetting(state: EngineState, now: number): void {
  const remaining = bettingPlayers(state)
  if (remaining.length <= 1) {
    awardFoldWin(state, remaining[0] ?? null, now)
    return
  }
  if (state.phase === 'BETTING_1') {
    enterHitStay(state, now)
    return
  }
  enterShowdown(state, now)
}

function awardFoldWin(state: EngineState, winner: PlayerState | null, now: number): void {
  if (winner) {
    winner.chips += state.pot
    state.lastWinners = [
      { seatIndex: winner.seatIndex, amount: state.pot, reason: 'Everyone else folded' },
    ]
    state.pot = 0
  }
  enterRoundEnd(state, now)
  // No showdown ran, so leave time for the reveal and winner display.
  if (state.phase === 'ROUND_END') state.turnDeadlineMs = now + SHOWDOWN_MS
}

function enterHitStay(state: EngineState, now: number): void {
  state.phase = 'HIT_STAY'
  for (const p of bettingPlayers(state)) p.stayed = false
  if (state.deck.length === 0) {
    for (const p of bettingPlayers(state)) p.stayed = true
    startBetting(state, 'BETTING_2', now)
    return
  }
  const first = nextMatchingSeat(
    state,
    state.firstPlayerSeat,
    (p) => !p.eliminated && !p.folded && !p.stayed,
    true,
  )
  if (first == null) {
    startBetting(state, 'BETTING_2', now)
    return
  }
  state.activeSeat = first
  state.turnDeadlineMs = now + HIT_MS
}

function hitStayComplete(state: EngineState): boolean {
  if (state.deck.length === 0) return true
  return bettingPlayers(state).every((p) => p.stayed)
}

export type ShowdownEval = {
  winners: PlayerState[]
  reason: string
}

export function evaluateShowdown(players: PlayerState[], targetLimit: number): ShowdownEval {
  const remaining = players.filter((p) => !p.folded && !p.eliminated)
  if (remaining.length === 0) return { winners: [], reason: 'No players' }
  if (remaining.length === 1) {
    return { winners: remaining, reason: 'Last player standing' }
  }

  const scored = remaining.map((p) => ({
    player: p,
    sum: handSum(p.hand),
    bust: handSum(p.hand) > targetLimit,
    len: p.hand.length,
  }))
  const live = scored.filter((s) => !s.bust)
  if (live.length === 0) {
    return { winners: remaining, reason: 'All bust — chop' }
  }
  const bestSum = Math.max(...live.map((s) => s.sum))
  const bySum = live.filter((s) => s.sum === bestSum)
  const bestLen = Math.max(...bySum.map((s) => s.len))
  const winners = bySum.filter((s) => s.len === bestLen).map((s) => s.player)
  if (winners.length === 1) {
    const w = winners[0]!
    return {
      winners,
      reason: `Best hand ${handSum(w.hand)} with ${w.hand.length} cards`,
    }
  }
  return { winners, reason: 'Chop — tied sum and length' }
}

export function splitPot(
  pot: number,
  winners: PlayerState[],
  firstPlayerSeat: number,
): WinnerAward[] {
  if (winners.length === 0 || pot <= 0) return []
  const ordered = [...winners].sort((a, b) => a.seatIndex - b.seatIndex)
  const share = Math.floor(pot / ordered.length)
  let rem = pot % ordered.length
  const awards = new Map<number, number>()
  for (const w of ordered) awards.set(w.seatIndex, share)

  // Odd chips: clockwise starting at firstPlayerSeat, one chip at a time to winners.
  let cursor = firstPlayerSeat
  let guard = 0
  while (rem > 0 && guard < MAX_SEATS * 4) {
    const w = ordered.find((p) => p.seatIndex === cursor)
    if (w) {
      awards.set(w.seatIndex, (awards.get(w.seatIndex) ?? 0) + 1)
      rem -= 1
    }
    cursor = clockwiseFrom(cursor, 1)
    guard += 1
  }

  return ordered.map((w) => ({
    seatIndex: w.seatIndex,
    amount: awards.get(w.seatIndex) ?? 0,
    reason: '',
  }))
}

function enterShowdown(state: EngineState, now: number, toasts: Toast[] = []): void {
  state.phase = 'SHOWDOWN'
  state.activeSeat = null
  for (const p of bettingPlayers(state)) {
    for (const c of p.hand) c.isPublic = true
  }
  const evaled = evaluateShowdown(state.players, state.targetLimit)
  const awards = splitPot(state.pot, evaled.winners, state.firstPlayerSeat)
  for (const a of awards) {
    const p = playerAt(state, a.seatIndex)
    if (p) p.chips += a.amount
    a.reason = evaled.reason
  }
  state.lastWinners = awards
  const paid = awards.reduce((s, a) => s + a.amount, 0)
  state.pot = Math.max(0, state.pot - paid)

  for (const p of bettingPlayers(state)) {
    if (isBust(p.hand, state.targetLimit)) {
      toast(toasts, `${p.displayName} busted!`, 'bust')
    }
  }
  if (evaled.winners.length === 1) {
    toast(toasts, `${evaled.winners[0]!.displayName} wins the pot`, 'win')
  } else if (evaled.winners.length > 1) {
    toast(toasts, `Chop — pot split ${evaled.winners.length} ways`, 'win')
  }
  state.turnDeadlineMs = now + SHOWDOWN_MS
}

function nextFirstPlayer(state: EngineState): number {
  const nxt = nextMatchingSeat(state, state.firstPlayerSeat, (p) => !p.eliminated)
  return nxt ?? state.firstPlayerSeat
}

function enterRoundEnd(state: EngineState, now: number): void {
  state.phase = 'ROUND_END'
  state.activeSeat = null
  for (const p of state.players) {
    if (p.chips <= 0) p.eliminated = true
  }
  const solvent = state.players.filter((p) => p.chips > 0)
  if (solvent.length <= 1) {
    state.phase = 'GAME_OVER'
    state.turnDeadlineMs = null
    if (solvent[0]) {
      state.lastWinners = [
        {
          seatIndex: solvent[0].seatIndex,
          amount: solvent[0].chips,
          reason: 'Last player with chips',
        },
      ]
    }
    return
  }
  state.firstPlayerSeat = nextFirstPlayer(state)
  state.turnDeadlineMs = now + ROUND_END_MS
}

export function startMatch(state: EngineState, rng: Rng, now: number): EngineResult {
  if (state.phase !== 'LOBBY') return { ok: false, error: 'Match already started.' }
  if (state.players.length < MIN_PLAYERS) {
    return { ok: false, error: 'Need at least 2 players.' }
  }
  const next = cloneEngine(state)
  const toasts: Toast[] = []
  const live = next.players.filter((p) => !p.eliminated)
  const pick = live[Math.floor(rng() * live.length)] ?? live[0]!
  next.firstPlayerSeat = pick.seatIndex
  enterAnteAndRoll(next, rng, now, toasts)
  return { ok: true, state: next, toasts }
}

export function applyReveal(
  state: EngineState,
  uuid: string,
  cardId: string,
  now: number,
): EngineResult {
  if (state.phase !== 'CHOOSE_REVEAL') return { ok: false, error: 'Not the reveal phase.' }
  const next = cloneEngine(state)
  const p = playerByUuid(next, uuid)
  if (!p || p.eliminated || p.folded) return { ok: false, error: 'You are not in this hand.' }
  if (p.hasRevealedInitial) return { ok: false, error: 'Already revealed a card.' }
  const card = p.hand.find((c) => c.id === cardId)
  if (!card) return { ok: false, error: 'Card is not in your hand.' }
  card.isPublic = true
  p.hasRevealedInitial = true
  const toasts: Toast[] = []
  toast(toasts, `${p.displayName} shows ${formatValue(card.value)}`)
  maybeFinishReveal(next, now)
  return { ok: true, state: next, toasts }
}

function formatValue(v: number): string {
  return v > 0 ? `+${v}` : `${v}`
}

function maybeFinishReveal(state: EngineState, now: number): void {
  const pending = livePlayers(state).filter((p) => !p.hasRevealedInitial)
  if (pending.length === 0) startBetting(state, 'BETTING_1', now)
}

function autoReveal(state: EngineState, now: number, toasts: Toast[]): void {
  for (const p of livePlayers(state)) {
    if (p.hasRevealedInitial) continue
    const card = p.hand[0]
    if (!card) continue
    card.isPublic = true
    p.hasRevealedInitial = true
    toast(toasts, `${p.displayName} timed out — showed first card`)
  }
  maybeFinishReveal(state, now)
}

function payToward(p: PlayerState, targetBet: number, cap: number, state: EngineState): number {
  const want = Math.min(targetBet, cap)
  const need = Math.max(0, want - p.currentBet)
  const pay = Math.min(need, p.chips)
  p.chips -= pay
  p.currentBet += pay
  state.pot += pay
  return pay
}

export function applyBet(
  state: EngineState,
  uuid: string,
  type: BetType,
  raiseTo: number | undefined,
  now: number,
): EngineResult {
  if (state.phase !== 'BETTING_1' && state.phase !== 'BETTING_2') {
    return { ok: false, error: 'Not a betting phase.' }
  }
  const next = cloneEngine(state)
  const actor = playerByUuid(next, uuid)
  if (!actor) return { ok: false, error: 'Unknown player.' }
  if (actor.eliminated || actor.folded) return { ok: false, error: 'You are out of this hand.' }
  if (next.activeSeat !== actor.seatIndex) return { ok: false, error: 'Not your turn.' }

  refreshCap(next)
  const cap = next.shortestStackCap
  const before = actor.currentBet
  const owed = next.tableHighBet - before
  const toasts: Toast[] = []

  if (type === 'FOLD') {
    actor.folded = true
    actor.actedThisBettingRound = true
    toast(toasts, `${actor.displayName} folded`)
  } else if (type === 'CHECK') {
    if (actor.currentBet < next.tableHighBet && actor.chips > 0 && actor.currentBet < cap) {
      return { ok: false, error: 'Cannot check — you must call, raise, or fold.' }
    }
    actor.actedThisBettingRound = true
    toast(toasts, `${actor.displayName} checks`)
  } else if (type === 'CALL') {
    payToward(actor, next.tableHighBet, cap, next)
    actor.actedThisBettingRound = true
    toast(toasts, `${actor.displayName} calls ${actor.currentBet}`)
  } else if (type === 'RAISE') {
    const minRaise = next.tableHighBet + 1
    const target = raiseTo == null ? minRaise : Math.floor(raiseTo)
    if (minRaise > cap) {
      return { ok: false, error: `Betting is already at the cap of ${cap}.` }
    }
    if (target < minRaise) {
      return { ok: false, error: `Raise to at least ${minRaise}.` }
    }
    if (target > cap) {
      return { ok: false, error: `Shortest-stack cap is ${cap}.` }
    }
    const maxAfford = actor.currentBet + actor.chips
    if (target > maxAfford) {
      return { ok: false, error: 'Not enough chips to raise that high.' }
    }
    if (target <= actor.currentBet) {
      return { ok: false, error: 'Raise must increase your bet.' }
    }
    payToward(actor, target, cap, next)
    if (actor.currentBet > next.tableHighBet) {
      next.tableHighBet = actor.currentBet
      for (const p of next.players) {
        if (p.uuid !== actor.uuid && !p.folded && !p.eliminated) {
          p.actedThisBettingRound = false
        }
      }
    }
    actor.actedThisBettingRound = true
    toast(toasts, `${actor.displayName} raises to ${actor.currentBet}`)
  } else {
    return { ok: false, error: 'Unknown bet action.' }
  }

  next.lastBet = {
    seq: (next.lastBet?.seq ?? 0) + 1,
    seatIndex: actor.seatIndex,
    kind: type === 'RAISE' ? (owed > 0 ? 'RAISE' : 'BET') : type === 'CALL' && owed <= 0 ? 'CHECK' : type,
    added: actor.currentBet - before,
    total: actor.currentBet,
  }
  refreshCap(next)
  afterBetAction(next, actor.seatIndex, now)
  return { ok: true, state: next, toasts }
}

function needsBetAction(state: EngineState, p: PlayerState): boolean {
  if (p.eliminated || p.folded) return false
  if (isAllInOrCapped(p, state.shortestStackCap)) return false
  return !p.actedThisBettingRound || p.currentBet < state.tableHighBet
}

function afterBetAction(state: EngineState, fromSeat: number, now: number): void {
  const remaining = bettingPlayers(state)
  if (remaining.length <= 1) {
    awardFoldWin(state, remaining[0] ?? null, now)
    return
  }
  if (bettingRoundComplete(state)) {
    finishBetting(state, now)
    return
  }
  const nxt = nextMatchingSeat(state, fromSeat, (p) => needsBetAction(state, p))
  if (nxt == null) {
    finishBetting(state, now)
    return
  }
  state.activeSeat = nxt
  state.turnDeadlineMs = now + BET_MS
}

export function applyTurn(
  state: EngineState,
  uuid: string,
  type: TurnType,
  now: number,
): EngineResult {
  if (state.phase !== 'HIT_STAY') return { ok: false, error: 'Not the hit/stay phase.' }
  const next = cloneEngine(state)
  const actor = playerByUuid(next, uuid)
  if (!actor) return { ok: false, error: 'Unknown player.' }
  if (actor.eliminated || actor.folded) return { ok: false, error: 'You are out of this hand.' }
  if (actor.stayed) return { ok: false, error: 'You already stayed.' }
  if (next.activeSeat !== actor.seatIndex) return { ok: false, error: 'Not your turn.' }

  const toasts: Toast[] = []
  if (type === 'STAY') {
    actor.stayed = true
    toast(toasts, `${actor.displayName} stays`)
  } else if (type === 'HIT') {
    if (next.deck.length === 0) {
      actor.stayed = true
      toast(toasts, 'Deck is empty — everyone stays')
    } else {
      const card = next.deck.pop()!
      card.isPublic = true
      actor.hand.push(card)
      next.deckRemaining = next.deck.length
      toast(toasts, `${actor.displayName} hit ${formatValue(card.value)}`)
      if (isBust(actor.hand, next.targetLimit)) {
        toast(toasts, `${actor.displayName} is over the limit`, 'bust')
      }
    }
  } else {
    return { ok: false, error: 'Unknown turn action.' }
  }

  if (next.deck.length === 0) {
    for (const p of bettingPlayers(next)) p.stayed = true
  }

  if (hitStayComplete(next)) {
    startBetting(next, 'BETTING_2', now)
    return { ok: true, state: next, toasts }
  }

  const nxt = nextMatchingSeat(next, actor.seatIndex, (p) => !p.eliminated && !p.folded && !p.stayed)
  if (nxt == null) {
    startBetting(next, 'BETTING_2', now)
    return { ok: true, state: next, toasts }
  }
  next.activeSeat = nxt
  next.turnDeadlineMs = now + HIT_MS
  return { ok: true, state: next, toasts }
}

export function applyTimeout(state: EngineState, now: number): EngineResult {
  const next = cloneEngine(state)
  const toasts: Toast[] = []
  if (next.phase === 'CHOOSE_REVEAL') {
    autoReveal(next, now, toasts)
    return { ok: true, state: next, toasts }
  }
  if (next.phase === 'BETTING_1' || next.phase === 'BETTING_2') {
    const seat = next.activeSeat
    const p = seat == null ? undefined : playerAt(next, seat)
    if (!p) return { ok: false, error: 'No active seat.' }
    const canCheck = p.currentBet >= next.tableHighBet || p.chips <= 0
    return applyBet(next, p.uuid, canCheck ? 'CHECK' : 'FOLD', undefined, now)
  }
  if (next.phase === 'HIT_STAY') {
    const seat = next.activeSeat
    const p = seat == null ? undefined : playerAt(next, seat)
    if (!p) return { ok: false, error: 'No active seat.' }
    return applyTurn(next, p.uuid, 'STAY', now)
  }
  return { ok: false, error: 'No timeout action for this phase.' }
}

export function advanceTimedPhase(state: EngineState, rng: Rng, now: number): EngineResult {
  const next = cloneEngine(state)
  const toasts: Toast[] = []
  if (next.phase === 'ANTE_AND_ROLL') {
    enterChooseReveal(next, now)
    return { ok: true, state: next, toasts }
  }
  if (next.phase === 'SHOWDOWN') {
    enterRoundEnd(next, now)
    return { ok: true, state: next, toasts }
  }
  if (next.phase === 'ROUND_END') {
    enterAnteAndRoll(next, rng, now, toasts)
    return { ok: true, state: next, toasts }
  }
  return { ok: false, error: 'Phase does not auto-advance.' }
}

export function publicRoom(state: EngineState): RoomState {
  const { deck: _deck, ...room } = state
  return {
    ...room,
    deckRemaining: state.deck.length,
    players: state.players.map((p) => ({
      ...p,
      hand: p.hand.map((c) => ({ ...c })),
    })),
  }
}

/** Simple bot policy used by the room manager. */
export function botRevealCardId(p: PlayerState): string | null {
  const hidden = p.hand.filter((c) => !c.isPublic)
  if (hidden.length === 0) return p.hand[0]?.id ?? null
  // Reveal the lowest hole card so the table sees less of the real total.
  const sorted = [...hidden].sort((a, b) => a.value - b.value)
  return sorted[0]?.id ?? hidden[0]!.id
}

export function botBet(
  state: EngineState,
  p: PlayerState,
  rng: Rng = defaultRng,
): { type: BetType; raiseTo?: number } {
  const gap = state.targetLimit - handSum(p.hand)
  const late = state.phase === 'BETTING_2'
  const cap = state.shortestStackCap
  const owed = Math.max(0, Math.min(state.tableHighBet, cap) - p.currentBet)
  const over = gap < 0
  const strong = !over && gap <= (late ? 1 : 3)
  const medium = !over && !strong && gap <= (late ? 3 : 5)
  const roll = rng()

  // Keep bot raises modest so one round rarely drains the table.
  const ceiling = Math.min(cap, state.currentAnte + (late ? 10 : 6))
  const canRaise = state.tableHighBet < ceiling
  const raise = (size: number) => ({
    type: 'RAISE' as const,
    raiseTo: Math.min(ceiling, state.tableHighBet + Math.max(1, size)),
  })
  const size = Math.max(1, Math.round(state.pot * (strong ? 0.4 : 0.25)))

  if (owed > 0) {
    if (over && (late || gap < -2 || owed > 2)) return { type: 'FOLD' }
    if (!strong && !medium && owed > (late ? 2 : 4)) return { type: 'FOLD' }
    if (canRaise && strong && roll < 0.2) return raise(size)
    return { type: 'CALL' }
  }

  const chance = strong ? 0.6 : medium ? 0.3 : over ? 0 : 0.1
  if (canRaise && roll < chance) return raise(size)
  return { type: 'CHECK' }
}

export function botTurn(state: EngineState, p: PlayerState): TurnType {
  const sum = handSum(p.hand)
  if (sum >= state.targetLimit) return 'STAY'
  if (sum >= state.targetLimit - 2 && p.hand.length >= 4) return 'STAY'
  if (state.deck.length === 0) return 'STAY'
  return 'HIT'
}

export function isTimedAdvancePhase(phase: Phase): boolean {
  return phase === 'ANTE_AND_ROLL' || phase === 'SHOWDOWN' || phase === 'ROUND_END'
}
