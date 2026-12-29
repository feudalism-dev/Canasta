/** Greedy — push-your-luck six-dice game (also known as 10,000 / Zilch / Farkle). */

export const GREEDY_MAX_PLAYERS = 4
export const GREEDY_MIN_PLAYERS = 2
export const GREEDY_BARRIER = 1000
export const GREEDY_TARGETS = [5000, 7000, 10000, 15000] as const
export const GREEDY_ZILCH_LIMIT = 3

export type GreedyConfig = {
  target: number
  barrier: boolean
  fullHouse: boolean
  shortStraight: boolean
  crazy: boolean
  amish: boolean
  zilch: boolean
  wild: boolean
  speed: boolean
}

export type GreedyRule = Exclude<keyof GreedyConfig, 'target'>

export const GREEDY_RULES: { key: GreedyRule; label: string; note: string }[] = [
  { key: 'barrier', label: 'Initial barrier', note: `Need ${GREEDY_BARRIER.toLocaleString()} in one turn to get on the board.` },
  { key: 'shortStraight', label: 'Short straight', note: '1–5 or 2–6 scores 900.' },
  { key: 'fullHouse', label: 'Full house', note: 'Four of a kind plus a pair counts as three pairs.' },
  { key: 'crazy', label: 'Crazy Dice', note: 'Each die has one crazy face. Keeping it doubles that roll, and more crazy dice add more.' },
  { key: 'amish', label: 'Amish Dice', note: "Take over the last player's banked points by rolling their leftover dice." },
  { key: 'zilch', label: 'Zilch', note: 'Three busts in a row reset your score to 0. Add matching dice to an earlier set for 0 points.' },
  { key: 'wild', label: 'Wild Die', note: 'One face is wild. Choose what number it counts as.' },
  { key: 'speed', label: 'Speed Play', note: 'The game ends after a set number of rounds. Highest score wins.' },
]

export const DEFAULT_GREEDY: GreedyConfig = {
  target: 10000,
  barrier: true,
  fullHouse: false,
  shortStraight: false,
  crazy: false,
  amish: false,
  zilch: false,
  wild: false,
  speed: false,
}

export function normalizeGreedyConfig(raw: Partial<GreedyConfig> | undefined): GreedyConfig {
  const target = Number(raw?.target)
  const out: GreedyConfig = {
    ...DEFAULT_GREEDY,
    target: (GREEDY_TARGETS as readonly number[]).includes(target) ? target : DEFAULT_GREEDY.target,
  }
  for (const { key } of GREEDY_RULES) {
    const v = raw?.[key]
    out[key] = v == null ? DEFAULT_GREEDY[key] : Boolean(v)
  }
  return out
}

export function speedRounds(target: number): number {
  return ({ 5000: 4, 7000: 5, 10000: 8, 15000: 12 } as Record<number, number>)[target] ?? 8
}

export type GreedyDie = {
  id: number
  value: number
  /** Kept on an earlier roll this turn. */
  kept: boolean
  /** Picked from the current roll. */
  picked: boolean
  /** Landed on the wild face: waiting for a value, or already declared. */
  wild?: 'open' | 'set'
}

/** The wild face replaces the 1 on the die whose crazy face is 6. */
export const WILD_DIE_ID = 5

export function isCrazy(d: GreedyDie, config: GreedyConfig): boolean {
  return config.crazy && d.wild !== 'open' && d.value === d.id + 1
}

export function crazyScore(points: number, count: number): number {
  let total = points
  let mult = 2
  for (let i = 0; i < count; i++) {
    total = Math.floor((total * mult) / 50) * 50
    mult = 1 + (mult - 1) / 2
  }
  return total
}

export type GreedyPlayer = {
  id: string
  name: string
  seat: number
  isBot: boolean
  score: number
  onBoard: boolean
  /** Consecutive busts under Zilch rules. */
  busts: number
}

export type GreedyPhase = 'ready' | 'pick' | 'bust' | 'over'

export type GreedyEvent = {
  seq: number
  playerId: string
  kind: 'bust' | 'bank' | 'hot' | 'final' | 'pass' | 'zilch' | 'takeover'
  points: number
}

export type GreedyFace = { value: number; crazy: boolean; wild: boolean }

/** The dice kept from one roll and what they were worth. */
export type GreedyStep = {
  dice: GreedyFace[]
  points: number
  label: string
}

/** A finished turn, kept so everyone can see where the points came from. */
export type GreedyTurn = {
  seq: number
  playerId: string
  result: 'bank' | 'bust' | 'zilch' | 'pass'
  /** Points banked, or points lost on a bust. */
  points: number
  steps: GreedyStep[]
}

export type GreedyOffer = {
  from: string
  points: number
  dice: GreedyDie[]
  sets: number[]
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
  /** Faces kept as three or more earlier this turn (Zilch extensions). */
  sets: number[]
  rollSeq: number
  /** Player who crossed the target and started the final round. */
  finalBy: string | null
  /** Amish Dice takeover available to the current player. */
  offer: GreedyOffer | null
  winners: string[]
  event: GreedyEvent | null
  log: string[]
  /** Dice kept on each roll of the current turn. */
  steps: GreedyStep[]
  /** Recent finished turns, oldest first. */
  turns: GreedyTurn[]
}

export type GreedyMove =
  | { t: 'roll' }
  | { t: 'pick'; id: number }
  | { t: 'best' }
  | { t: 'bank' }
  | { t: 'pass' }
  | { t: 'takeover' }
  | { t: 'wild'; value: number }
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
export function scoreDice(values: number[], config: GreedyConfig = DEFAULT_GREEDY, sets: number[] = []): number | null {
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
        const extra = plainScore(rest, sets)
        if (extra != null) take(900 + extra)
      }
    }
  }

  take(plainScore(values, sets))
  return best
}

function plainScore(values: number[], sets: number[]): number | null {
  const c = tally(values)
  let total = 0
  for (let f = 1; f <= 6; f++) {
    const n = c[f]!
    if (n === 0) continue
    if (n >= 3) total += kindScore(f, n)
    else if (f === 1) total += 100 * n
    else if (f === 5) total += 50 * n
    else if (!sets.includes(f)) return null
  }
  return total
}

/** Score a set of physical dice, including crazy and Zilch rules. */
export function scoreSet(dice: GreedyDie[], config: GreedyConfig, sets: number[] = []): number | null {
  if (dice.some((d) => d.wild === 'open')) return null
  const base = scoreDice(
    dice.map((d) => d.value),
    config,
    config.zilch ? sets : [],
  )
  if (base == null) return null
  return crazyScore(base, dice.filter((d) => isCrazy(d, config)).length)
}

const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']

function describePlain(values: number[]): string[] {
  const c = tally(values)
  return [1, 2, 3, 4, 5, 6]
    .filter((f) => c[f]! > 0)
    .sort((a, b) => c[b]! - c[a]!)
    .map((f) => `${COUNT[c[f]!]} ${f}${c[f]! > 1 ? 's' : ''}`)
}

/** Plain-language name for a scoring set, such as "Three 4s + One 5". */
export function describeSet(dice: GreedyDie[], config: GreedyConfig, sets: number[] = []): string {
  const values = dice.map((d) => d.value)
  const known = config.zilch ? sets : []
  const best = scoreDice(values, config, known)
  let parts = describePlain(values)
  if (best != null && plainScore(values, known) !== best) {
    const c = tally(values)
    if (values.length === 6 && [1, 2, 3, 4, 5, 6].every((f) => c[f] === 1)) parts = ['Straight 1–6']
    else if (c.filter((n) => n === 2).length === 3) parts = ['Three pairs']
    else if (config.fullHouse && c.includes(4) && c.includes(2)) parts = ['Full house']
    else {
      const rest = [...values]
      const start = [2, 3, 4, 5, 6].every((f) => c[f]! >= 1) ? 2 : 1
      for (let f = start; f < start + 5; f++) rest.splice(rest.indexOf(f), 1)
      parts = ['Short straight', ...describePlain(rest)]
    }
  }
  const crazy = dice.filter((d) => isCrazy(d, config)).length
  return parts.join(' + ') + (crazy ? ` · ${crazy} crazy` : '')
}

const byValue = (a: { value: number }, b: { value: number }) => a.value - b.value

function toFaces(dice: GreedyDie[], config: GreedyConfig): GreedyFace[] {
  return dice.map((d) => ({ value: d.value, crazy: isCrazy(d, config), wild: d.wild === 'set' })).sort(byValue)
}

/** The current pick as a step, or null while it does not score. */
export function pickedStep(state: GreedyState): GreedyStep | null {
  const points = pickedPoints(state)
  if (points == null) return null
  const picked = state.dice.filter((d) => d.picked)
  return {
    dice: toFaces(picked, state.config),
    points,
    label: describeSet(picked, state.config, state.sets),
  }
}

/** Highest-scoring valid subset of the given dice. */
export function bestPick(
  dice: GreedyDie[],
  config: GreedyConfig,
  sets: number[] = [],
): { ids: number[]; points: number } {
  let ids: number[] = []
  let points = -1
  const n = dice.length
  for (let mask = 1; mask < 1 << n; mask++) {
    const set = dice.filter((_, i) => mask & (1 << i))
    const s = scoreSet(set, config, sets)
    if (s != null && (s > points || (s === points && set.length < ids.length))) {
      points = s
      ids = set.map((d) => d.id)
    }
  }
  return { ids, points: Math.max(0, points) }
}

export function liveDice(state: GreedyState): GreedyDie[] {
  return state.dice.filter((d) => !d.kept)
}

export function openWild(state: GreedyState): GreedyDie | undefined {
  return state.dice.find((d) => !d.kept && d.wild === 'open')
}

/** Best value to give an open wild die. */
export function bestWild(state: GreedyState): { value: number; ids: number[]; points: number } {
  let top = { value: 1, ids: [] as number[], points: -1 }
  const live = liveDice(state)
  for (let v = 1; v <= 6; v++) {
    const trial = live.map((d) => (d.wild === 'open' ? { ...d, value: v, wild: 'set' as const } : d))
    const pick = bestPick(trial, state.config, state.sets)
    if (pick.ids.length && pick.points > top.points) top = { value: v, ...pick }
  }
  return { ...top, points: Math.max(0, top.points) }
}

export function pickedPoints(state: GreedyState): number | null {
  const picked = state.dice.filter((d) => d.picked)
  return picked.length ? scoreSet(picked, state.config, state.sets) : null
}

export function pendingScore(state: GreedyState): number {
  return state.turnScore + (pickedPoints(state) ?? 0)
}

/** Why the current player cannot bank, or null if they can. */
export function bankBlock(state: GreedyState): string | null {
  if (state.phase !== 'pick') return 'Roll first.'
  if (openWild(state)) return 'Choose a value for the wild die first.'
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
  const players = roster
    .slice(0, GREEDY_MAX_PLAYERS)
    .map((r) => ({ ...r, score: 0, onBoard: !cfg.barrier, busts: 0 }))
  const goal = cfg.speed
    ? `Speed Play: highest score after ${speedRounds(cfg.target)} rounds wins.`
    : `First to ${cfg.target.toLocaleString()} starts the final round.`
  return {
    config: cfg,
    players,
    current: 0,
    round: 1,
    phase: 'ready',
    dice: freshDice(),
    turnScore: 0,
    sets: [],
    rollSeq: 0,
    finalBy: null,
    offer: null,
    winners: [],
    event: null,
    log: [`${goal} First up: ${players[0]!.name}.`],
    steps: [],
    turns: [],
  }
}

function note(s: GreedyState, line: string) {
  s.log = [...s.log.slice(-19), line]
}

function emit(s: GreedyState, kind: GreedyEvent['kind'], points: number) {
  s.event = { seq: (s.event?.seq ?? 0) + 1, playerId: s.players[s.current]!.id, kind, points }
}

function record(s: GreedyState, result: GreedyTurn['result'], points: number) {
  const turn = { seq: s.event?.seq ?? 0, playerId: s.players[s.current]!.id, result, points, steps: s.steps }
  s.turns = [...s.turns.slice(-7), turn]
}

function finish(s: GreedyState) {
  const top = Math.max(...s.players.map((p) => p.score))
  s.winners = s.players.filter((p) => p.score === top).map((p) => p.id)
  s.phase = 'over'
  s.offer = null
}

function nextTurn(s: GreedyState, offer: GreedyOffer | null = null) {
  const next = (s.current + 1) % s.players.length
  if (s.finalBy && s.players[next]!.id === s.finalBy) {
    finish(s)
    return
  }
  if (next === 0) {
    if (s.config.speed && s.round >= speedRounds(s.config.target)) {
      finish(s)
      return
    }
    s.round += 1
  }
  s.current = next
  s.phase = 'ready'
  s.dice = freshDice()
  s.turnScore = 0
  s.sets = []
  s.steps = []
  s.offer = offer
}

function lockPicked(s: GreedyState) {
  const picked = s.dice.filter((d) => d.picked)
  const c = tally(picked.map((d) => d.value))
  for (let f = 1; f <= 6; f++) if (c[f]! >= 3 && !s.sets.includes(f)) s.sets.push(f)
  for (const d of picked) {
    d.kept = true
    d.picked = false
  }
}

function rollLive(s: GreedyState, rng: Rng) {
  const me = s.players[s.current]!
  for (const d of s.dice) {
    if (d.kept) continue
    d.value = 1 + Math.floor(rng() * 6)
    delete d.wild
    if (s.config.wild && d.id === WILD_DIE_ID && d.value === 1) d.wild = 'open'
  }
  s.rollSeq += 1
  const found = openWild(s) ? bestWild(s) : bestPick(liveDice(s), s.config, s.sets)
  if (found.ids.length) {
    s.phase = 'pick'
    return
  }
  s.phase = 'bust'
  emit(s, 'bust', s.turnScore)
  note(s, `${me.name} busted${s.turnScore ? ` and lost ${s.turnScore.toLocaleString()}` : ''}.`)
  const zilched = s.config.zilch && me.busts + 1 >= GREEDY_ZILCH_LIMIT
  record(s, zilched ? 'zilch' : 'bust', s.turnScore)
  if (!s.config.zilch) return
  me.busts += 1
  if (me.busts >= GREEDY_ZILCH_LIMIT) {
    emit(s, 'zilch', me.score)
    note(s, `Zilch! ${me.name} busted three times in a row and dropped to 0.`)
    me.score = 0
    me.busts = 0
  } else if (me.busts === GREEDY_ZILCH_LIMIT - 1) {
    note(s, `Warning: one more bust and ${me.name} drops to 0.`)
  }
}

function declareWild(s: GreedyState, value: number) {
  const d = openWild(s)!
  d.value = value
  d.wild = 'set'
  d.picked = bestPick(liveDice(s), s.config, s.sets).ids.includes(d.id)
}

export function applyGreedyMove(state: GreedyState, move: GreedyMove, rng: Rng = Math.random): GreedyResult {
  if (state.phase === 'over') return { ok: false, error: 'The match is over.' }
  const s: GreedyState = structuredClone(state)
  const me = s.players[s.current]!
  const wild = openWild(s)

  if (move.t === 'next') {
    if (s.phase !== 'bust') return { ok: false, error: 'Nothing to pass.' }
    nextTurn(s)
    return { ok: true, state: s }
  }

  if (move.t === 'wild') {
    if (s.phase !== 'pick' || !wild) return { ok: false, error: 'There is no wild die to set.' }
    if (!Number.isInteger(move.value) || move.value < 1 || move.value > 6) {
      return { ok: false, error: 'Choose a value from 1 to 6.' }
    }
    declareWild(s, move.value)
    return { ok: true, state: s }
  }

  if (move.t === 'pick') {
    if (s.phase !== 'pick') return { ok: false, error: 'Roll first.' }
    if (wild) return { ok: false, error: 'Choose a value for the wild die first.' }
    const d = s.dice.find((x) => x.id === move.id)
    if (!d || d.kept) return { ok: false, error: 'That die is already kept.' }
    d.picked = !d.picked
    return { ok: true, state: s }
  }

  if (move.t === 'best') {
    if (s.phase !== 'pick') return { ok: false, error: 'Roll first.' }
    if (wild) declareWild(s, bestWild(s).value)
    const ids = new Set(bestPick(liveDice(s), s.config, s.sets).ids)
    for (const d of s.dice) if (!d.kept) d.picked = ids.has(d.id)
    return { ok: true, state: s }
  }

  if (move.t === 'pass') {
    if (s.phase !== 'ready') return { ok: false, error: 'You can only pass before rolling.' }
    emit(s, 'pass', 0)
    note(s, `${me.name} passed.`)
    record(s, 'pass', 0)
    nextTurn(s)
    return { ok: true, state: s }
  }

  if (move.t === 'takeover') {
    const offer = s.offer
    if (s.phase !== 'ready' || !offer) return { ok: false, error: 'There is no roll to take over.' }
    s.dice = offer.dice
    s.turnScore = offer.points
    s.sets = offer.sets
    s.offer = null
    const from = s.players.find((p) => p.id === offer.from)?.name ?? 'the last player'
    s.steps = [
      {
        dice: toFaces(offer.dice.filter((d) => d.kept), s.config),
        points: offer.points,
        label: `Taken over from ${from}`,
      },
    ]
    emit(s, 'takeover', offer.points)
    note(s, `${me.name} took over ${offer.points.toLocaleString()} points.`)
    rollLive(s, rng)
    return { ok: true, state: s }
  }

  if (move.t === 'roll') {
    if (s.phase === 'bust') return { ok: false, error: 'That turn is over.' }
    if (wild) return { ok: false, error: 'Choose a value for the wild die first.' }
    s.offer = null
    if (s.phase === 'pick') {
      const pts = pickedPoints(s)
      if (pts == null) return { ok: false, error: 'Pick at least one scoring die before rolling again.' }
      s.turnScore += pts
      s.steps.push(pickedStep(s)!)
      lockPicked(s)
      if (s.dice.every((d) => d.kept)) {
        s.dice = freshDice()
        s.sets = []
        emit(s, 'hot', s.turnScore)
        note(s, `Hot dice for ${me.name}: all six roll again.`)
      }
    }
    rollLive(s, rng)
    return { ok: true, state: s }
  }

  if (move.t === 'bank') {
    const block = bankBlock(s)
    if (block) return { ok: false, error: block }
    const total = pendingScore(s)
    s.steps.push(pickedStep(s)!)
    me.score += total
    me.onBoard = true
    me.busts = 0
    emit(s, 'bank', total)
    record(s, 'bank', total)
    note(s, `${me.name} banked ${total.toLocaleString()} for ${me.score.toLocaleString()}.`)
    if (!s.config.speed && !s.finalBy && me.score >= s.config.target) {
      s.finalBy = me.id
      emit(s, 'final', me.score)
      note(s, `${me.name} reached ${s.config.target.toLocaleString()}. Everyone else gets one last turn.`)
    }
    lockPicked(s)
    const offer =
      s.config.amish && s.dice.some((d) => !d.kept)
        ? { from: me.id, points: total, dice: s.dice, sets: s.sets }
        : null
    nextTurn(s, offer)
    return { ok: true, state: s }
  }

  return { ok: false, error: 'Unknown move.' }
}

/** Simple push-your-luck policy. */
export function greedyBotMove(state: GreedyState): GreedyMove {
  if (state.phase === 'ready') {
    const offer = state.offer
    if (offer) {
      const left = offer.dice.filter((d) => !d.kept).length
      const worth = [0, 1500, 900, 500, 300, 200][left] ?? Infinity
      if (offer.points >= worth) return { t: 'takeover' }
    }
    return { t: 'roll' }
  }
  if (state.phase === 'bust') return { t: 'next' }
  if (openWild(state)) return { t: 'wild', value: bestWild(state).value }
  const live = liveDice(state)
  const best = bestPick(live, state.config, state.sets)
  let ids = best.ids
  // Leave a lone 5 behind when it keeps more dice in play.
  const picked = live.filter((d) => ids.includes(d.id))
  const fives = picked.filter((d) => d.value === 5)
  if (fives.length === 1 && picked.length > 1 && live.length - picked.length <= 2 && picked.length < live.length) {
    const without = picked.filter((d) => d.id !== fives[0]!.id)
    if (scoreSet(without, state.config, state.sets) === best.points - 50) ids = without.map((d) => d.id)
  }
  const want = new Set(ids)
  const toggle = live.find((d) => d.picked !== want.has(d.id))
  if (toggle) return { t: 'pick', id: toggle.id }

  const total = pendingScore(state)
  const left = live.length - ids.length
  if (bankBlock(state)) return { t: 'roll' }
  if (left === 0) return total >= 2500 || state.config.amish ? { t: 'bank' } : { t: 'roll' }
  const me = state.players[state.current]!
  if (state.finalBy || (!state.config.speed && me.score + total >= state.config.target)) return { t: 'bank' }
  if (state.config.zilch && me.busts >= GREEDY_ZILCH_LIMIT - 1 && me.score > 0) return { t: 'bank' }
  const scale = state.config.crazy ? 1.6 : 1
  const limit = ([0, 300, 400, 600, 1000, 1500][left] ?? 1000) * scale
  return total >= limit ? { t: 'bank' } : { t: 'roll' }
}
