/** Greedy — push-your-luck six-dice game (also known as 10,000 / Zilch / Farkle). */

export const GREEDY_MAX_PLAYERS = 4
export const GREEDY_MIN_PLAYERS = 2
export const GREEDY_BARRIER = 1000
export const GREEDY_TARGETS = [5000, 7000, 10000, 15000] as const

export type GreedyConfig = {
  target: number
  barrier: boolean
  fullHouse: boolean
  shortStraight: boolean
}

export const DEFAULT_GREEDY: GreedyConfig = {
  target: 10000,
  barrier: true,
  fullHouse: false,
  shortStraight: false,
}

export function normalizeGreedyConfig(raw: Partial<GreedyConfig> | undefined): GreedyConfig {
  const target = Number(raw?.target)
  return {
    target: (GREEDY_TARGETS as readonly number[]).includes(target) ? target : DEFAULT_GREEDY.target,
    barrier: raw?.barrier == null ? DEFAULT_GREEDY.barrier : Boolean(raw.barrier),
    fullHouse: Boolean(raw?.fullHouse),
    shortStraight: Boolean(raw?.shortStraight),
  }
}

export type GreedyDie = {
  id: number
  value: number
  /** Kept on an earlier roll this turn. */
  kept: boolean
  /** Picked from the current roll. */
  picked: boolean
}

export type GreedyPlayer = {
  id: string
  name: string
  seat: number
  isBot: boolean
  score: number
  onBoard: boolean
}

export type GreedyPhase = 'ready' | 'pick' | 'bust' | 'over'

export type GreedyEvent = {
  seq: number
  playerId: string
  kind: 'bust' | 'bank' | 'hot' | 'final'
  points: number
}

export type GreedyState = {
  config: GreedyConfig
  players: GreedyPlayer[]
  current: number
  round: number
  phase: GreedyPhase
  dice: GreedyDie[]
  /** Points locked in from earlier rolls this turn. */
  turnScore: number
  rollSeq: number
  /** Player who crossed the target and started the final round. */
  finalBy: string | null
  winners: string[]
  event: GreedyEvent | null
  log: string[]
}

export type GreedyMove =
  | { t: 'roll' }
  | { t: 'pick'; id: number }
  | { t: 'best' }
  | { t: 'bank' }
  | { t: 'next' }

export type GreedyResult = { ok: true; state: GreedyState } | { ok: false; error: string }

export type Rng = () => number

function tally(values: number[]): number[] {
  const c = [0, 0, 0, 0, 0, 0, 0]
  for (const v of values) c[v]! += 1
  return c
}

function kindScore(face: number, n: number): number {
  const base = face === 1 ? 1000 : face * 100
  return base * 2 ** (n - 3)
}

/** Score a set of dice where every die must count. Returns null if any die is wasted. */
export function scoreDice(values: number[], config: GreedyConfig = DEFAULT_GREEDY): number | null {
  if (values.length === 0) return null
  const c = tally(values)
  let best: number | null = null
  const take = (n: number | null) => {
    if (n != null && (best == null || n > best)) best = n
  }

  if (values.length === 6) {
    if ([1, 2, 3, 4, 5, 6].every((f) => c[f] === 1)) take(1800)
    const pairs = c.filter((n) => n === 2).length
    if (pairs === 3) take(1000)
    if (config.fullHouse && c.includes(4) && pairs === 1) take(1000)
  }

  if (config.shortStraight && values.length >= 5) {
    for (const start of [1, 2]) {
      const run = [0, 1, 2, 3, 4].map((i) => start + i)
      if (!run.every((f) => c[f]! >= 1)) continue
      const rest = [...values]
      for (const f of run) rest.splice(rest.indexOf(f), 1)
      if (rest.length === 0) take(900)
      else {
        const extra = plainScore(rest)
        if (extra != null) take(900 + extra)
      }
    }
  }

  take(plainScore(values))
  return best
}

function plainScore(values: number[]): number | null {
  const c = tally(values)
  let total = 0
  for (let f = 1; f <= 6; f++) {
    const n = c[f]!
    if (n === 0) continue
    if (n >= 3) total += kindScore(f, n)
    else if (f === 1) total += 100 * n
    else if (f === 5) total += 50 * n
    else return null
  }
  return total
}

/** Highest-scoring valid subset of the given dice. */
export function bestPick(dice: GreedyDie[], config: GreedyConfig): { ids: number[]; points: number } {
  let ids: number[] = []
  let points = 0
  const n = dice.length
  for (let mask = 1; mask < 1 << n; mask++) {
    const set = dice.filter((_, i) => mask & (1 << i))
    const s = scoreDice(set.map((d) => d.value), config)
    if (s != null && (s > points || (s === points && set.length < ids.length))) {
      points = s
      ids = set.map((d) => d.id)
    }
  }
  return { ids, points }
}

export function liveDice(state: GreedyState): GreedyDie[] {
  return state.dice.filter((d) => !d.kept)
}

export function pickedPoints(state: GreedyState): number | null {
  const picked = state.dice.filter((d) => d.picked)
  return picked.length ? scoreDice(picked.map((d) => d.value), state.config) : null
}

export function pendingScore(state: GreedyState): number {
  return state.turnScore + (pickedPoints(state) ?? 0)
}

/** Why the current player cannot bank, or null if they can. */
export function bankBlock(state: GreedyState): string | null {
  if (state.phase !== 'pick') return 'Roll first.'
  const pts = pickedPoints(state)
  if (pts == null) return 'Pick scoring dice first.'
  const me = state.players[state.current]!
  const total = state.turnScore + pts
  if (state.config.barrier && !me.onBoard && total < GREEDY_BARRIER) {
    return `Reach ${GREEDY_BARRIER.toLocaleString()} in one turn to get on the board.`
  }
  if (state.finalBy && state.finalBy !== me.id) {
    const lead = Math.max(...state.players.filter((p) => p.id !== me.id).map((p) => p.score))
    if (me.score + total <= lead) return `Pass ${lead.toLocaleString()} to take the lead.`
  }
  return null
}

function freshDice(): GreedyDie[] {
  return [0, 1, 2, 3, 4, 5].map((id) => ({ id, value: 1, kept: false, picked: false }))
}

export function createGreedy(
  roster: { id: string; name: string; seat: number; isBot: boolean }[],
  config: Partial<GreedyConfig> = DEFAULT_GREEDY,
): GreedyState {
  const cfg = normalizeGreedyConfig(config)
  const players = roster.slice(0, GREEDY_MAX_PLAYERS).map((r) => ({ ...r, score: 0, onBoard: !cfg.barrier }))
  return {
    config: cfg,
    players,
    current: 0,
    round: 1,
    phase: 'ready',
    dice: freshDice(),
    turnScore: 0,
    rollSeq: 0,
    finalBy: null,
    winners: [],
    event: null,
    log: [`First to ${cfg.target.toLocaleString()} starts the final round. First up: ${players[0]!.name}.`],
  }
}

function note(s: GreedyState, line: string) {
  s.log = [...s.log.slice(-19), line]
}

function emit(s: GreedyState, kind: GreedyEvent['kind'], points: number) {
  s.event = { seq: (s.event?.seq ?? 0) + 1, playerId: s.players[s.current]!.id, kind, points }
}

function finish(s: GreedyState) {
  const top = Math.max(...s.players.map((p) => p.score))
  s.winners = s.players.filter((p) => p.score === top).map((p) => p.id)
  s.phase = 'over'
}

function nextTurn(s: GreedyState) {
  const next = (s.current + 1) % s.players.length
  if (s.finalBy && s.players[next]!.id === s.finalBy) {
    finish(s)
    return
  }
  if (next === 0) s.round += 1
  s.current = next
  s.phase = 'ready'
  s.dice = freshDice()
  s.turnScore = 0
}

export function applyGreedyMove(state: GreedyState, move: GreedyMove, rng: Rng = Math.random): GreedyResult {
  if (state.phase === 'over') return { ok: false, error: 'The match is over.' }
  const s: GreedyState = structuredClone(state)
  const me = s.players[s.current]!

  if (move.t === 'next') {
    if (s.phase !== 'bust') return { ok: false, error: 'Nothing to pass.' }
    nextTurn(s)
    return { ok: true, state: s }
  }

  if (move.t === 'pick') {
    if (s.phase !== 'pick') return { ok: false, error: 'Roll first.' }
    const d = s.dice.find((x) => x.id === move.id)
    if (!d || d.kept) return { ok: false, error: 'That die is already kept.' }
    d.picked = !d.picked
    return { ok: true, state: s }
  }

  if (move.t === 'best') {
    if (s.phase !== 'pick') return { ok: false, error: 'Roll first.' }
    const ids = new Set(bestPick(liveDice(s), s.config).ids)
    for (const d of s.dice) if (!d.kept) d.picked = ids.has(d.id)
    return { ok: true, state: s }
  }

  if (move.t === 'roll') {
    if (s.phase === 'bust') return { ok: false, error: 'That turn is over.' }
    if (s.phase === 'pick') {
      const pts = pickedPoints(s)
      if (pts == null) return { ok: false, error: 'Pick at least one scoring die before rolling again.' }
      s.turnScore += pts
      for (const d of s.dice) {
        if (d.picked) {
          d.kept = true
          d.picked = false
        }
      }
      if (s.dice.every((d) => d.kept)) {
        s.dice = freshDice()
        emit(s, 'hot', s.turnScore)
        note(s, `Hot dice for ${me.name}: all six roll again.`)
      }
    }
    for (const d of s.dice) if (!d.kept) d.value = 1 + Math.floor(rng() * 6)
    s.rollSeq += 1
    if (bestPick(liveDice(s), s.config).points === 0) {
      s.phase = 'bust'
      emit(s, 'bust', s.turnScore)
      note(s, `${me.name} busted${s.turnScore ? ` and lost ${s.turnScore.toLocaleString()}` : ''}.`)
    } else {
      s.phase = 'pick'
    }
    return { ok: true, state: s }
  }

  if (move.t === 'bank') {
    const block = bankBlock(s)
    if (block) return { ok: false, error: block }
    const total = pendingScore(s)
    me.score += total
    me.onBoard = true
    emit(s, 'bank', total)
    note(s, `${me.name} banked ${total.toLocaleString()} for ${me.score.toLocaleString()}.`)
    if (!s.finalBy && me.score >= s.config.target) {
      s.finalBy = me.id
      emit(s, 'final', me.score)
      note(s, `${me.name} reached ${s.config.target.toLocaleString()}. Everyone else gets one last turn.`)
    }
    nextTurn(s)
    return { ok: true, state: s }
  }

  return { ok: false, error: 'Unknown move.' }
}

/** Simple push-your-luck policy. */
export function greedyBotMove(state: GreedyState): GreedyMove {
  if (state.phase === 'ready') return { t: 'roll' }
  if (state.phase === 'bust') return { t: 'next' }
  const live = liveDice(state)
  const best = bestPick(live, state.config)
  let ids = best.ids
  // Leave a lone 5 behind when it keeps more dice in play.
  const picked = live.filter((d) => ids.includes(d.id))
  const fives = picked.filter((d) => d.value === 5)
  if (fives.length === 1 && picked.length > 1 && live.length - picked.length <= 2 && picked.length < live.length) {
    const without = picked.filter((d) => d.id !== fives[0]!.id)
    if (scoreDice(without.map((d) => d.value), state.config) === best.points - 50) ids = without.map((d) => d.id)
  }
  const want = new Set(ids)
  const toggle = live.find((d) => d.picked !== want.has(d.id))
  if (toggle) return { t: 'pick', id: toggle.id }

  const total = pendingScore(state)
  const left = live.length - ids.length
  if (bankBlock(state)) return { t: 'roll' }
  if (left === 0) return total >= 2500 ? { t: 'bank' } : { t: 'roll' }
  const me = state.players[state.current]!
  if (state.finalBy || me.score + total >= state.config.target) return { t: 'bank' }
  const limit = [0, 300, 400, 600, 1000, 1500][left] ?? 1000
  return total >= limit ? { t: 'bank' } : { t: 'roll' }
}
