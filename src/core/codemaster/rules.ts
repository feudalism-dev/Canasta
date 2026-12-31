import { gradeGuess } from './grade'
import { duelRoundScore } from './score'
import { cloneCodeMaster, createCodeMasterDuel, createCodeMasterMatch, createRng, randomCode } from './state'
import type { CodeMasterMove, CodeMasterState, CodeMasterSymbol } from './types'

function readCode(
  state: CodeMasterState,
  raw: CodeMasterSymbol[],
): { ok: true; code: CodeMasterSymbol[] } | { ok: false; error: string } {
  if (raw.length !== state.config.slots) {
    return { ok: false, error: `Need ${state.config.slots} symbols.` }
  }
  const code = Array.from(raw, (s) => (s == null ? '' : String(s)))
  if (code.some((s) => !s)) {
    return { ok: false, error: 'Fill every slot before submitting.' }
  }
  for (const s of code) {
    if (!state.config.alphabet.includes(s)) {
      return { ok: false, error: `Invalid symbol: ${s}` }
    }
  }
  if (!state.config.house.allowDuplicates) {
    const seen = new Set<string>()
    for (const s of code) {
      if (seen.has(s)) {
        return { ok: false, error: 'Repeats are off — use each symbol once.' }
      }
      seen.add(s)
    }
  }
  return { ok: true, code }
}

function breakerIndex(state: CodeMasterState): number {
  return state.makerIndex === 0 ? 1 : 0
}

function finishDuelRound(state: CodeMasterState, cracked: boolean): void {
  const breaker = state.players[breakerIndex(state)]!
  const maker = state.players[state.makerIndex]!
  const scored = duelRoundScore({
    cracked,
    guessesUsed: breaker.guesses.length,
    maxGuesses: state.config.maxGuesses,
    variant: state.config.variant,
    allowDuplicates: state.config.house.allowDuplicates,
    secret: state.secret,
    slots: state.config.slots,
    alphabetSize: state.config.alphabet.length,
  })
  state.scores[breakerIndex(state)] = (state.scores[breakerIndex(state)] ?? 0) + scored.breakerPoints
  state.scores[state.makerIndex] = (state.scores[state.makerIndex] ?? 0) + scored.makerPoints
  state.roundScore = {
    breakerId: breaker.id,
    makerId: maker.id,
    breakerPoints: scored.breakerPoints,
    makerPoints: scored.makerPoints,
    guessesUsed: scored.guessesUsed,
    cracked,
    complexity: scored.complexity,
  }
  const code = state.secret.join('·')
  if (cracked) {
    state.lastMessage = `${breaker.name} cracked ${maker.name}'s code in ${breaker.guesses.length}.`
  } else {
    state.lastMessage = `${breaker.name} did not crack it — code was ${code}.`
  }
  state.log.push(state.lastMessage)
  if (state.round >= 1) {
    state.phase = 'gameEnd'
    const a = state.scores[0] ?? 0
    const b = state.scores[1] ?? 0
    if (a === b) {
      state.winnerId = null
      state.lastMessage = `Tie at ${a} points. Last code was ${code}.`
    } else {
      const win = a > b ? state.players[0]! : state.players[1]!
      state.winnerId = win.id
      state.lastMessage = `${win.name} wins ${Math.max(a, b)} to ${Math.min(a, b)}.`
    }
    state.log.push(state.lastMessage)
    return
  }
  state.phase = 'roundEnd'
}

function advanceTurn(state: CodeMasterState): void {
  const n = state.players.length
  for (let i = 1; i <= n; i++) {
    const idx = (state.current + i) % n
    const pl = state.players[idx]!
    if (!pl.eliminated) {
      state.current = idx
      state.lastMessage = `${pl.name}'s turn — crack the code.`
      return
    }
  }
}

function checkAllExhausted(state: CodeMasterState): void {
  if (state.players.every((p) => p.eliminated || p.guesses.length >= state.config.maxGuesses)) {
    state.phase = 'gameEnd'
    state.winnerId = null
    state.lastMessage = `No one cracked it — code was ${state.secret.join('·')}.`
    state.log.push(state.lastMessage)
  }
}

export function applyCodeMasterMove(
  state: CodeMasterState,
  move: CodeMasterMove,
): { ok: true; state: CodeMasterState } | { ok: false; error: string } {
  if (move.type === 'setDraft' || move.type === 'clearDraft') {
    // Draft is UI-only; engine ignores it.
    return { ok: true, state }
  }

  if (move.type === 'submitCode') {
    const next = cloneCodeMaster(state)
    if (next.config.mode !== 'duel' || next.phase !== 'setCode') {
      return { ok: false, error: 'The code is already set.' }
    }
    const maker = next.players[next.makerIndex]
    if (!maker || maker.id !== move.playerId) return { ok: false, error: 'Only the code maker can set the code.' }
    const parsed = readCode(next, move.code)
    if (!parsed.ok) return parsed
    next.secret = parsed.code
    next.phase = 'play'
    next.current = breakerIndex(next)
    const breaker = next.players[next.current]!
    next.lastMessage = `${maker.name} set a code. ${breaker.name} is breaking it.`
    next.log.push(next.lastMessage)
    return { ok: true, state: next }
  }

  if (move.type === 'nextRound') {
    const next = cloneCodeMaster(state)
    if (next.config.mode !== 'duel' || next.phase !== 'roundEnd') {
      return { ok: false, error: 'The round is not finished.' }
    }
    if (!next.players.some((p) => p.id === move.playerId)) {
      return { ok: false, error: 'Unknown player.' }
    }
    next.round = 1
    next.makerIndex = 1
    next.current = 1
    next.phase = 'setCode'
    next.secret = []
    next.roundScore = null
    next.winnerId = null
    for (const p of next.players) {
      p.guesses = []
      p.eliminated = false
    }
    const maker = next.players[1]!
    next.lastMessage = `${maker.name} sets the next code.`
    next.log.push(next.lastMessage)
    return { ok: true, state: next }
  }

  if (move.type !== 'submitGuess') {
    return { ok: false, error: 'Unknown move.' }
  }

  const next = cloneCodeMaster(state)
  if (next.phase !== 'play') return { ok: false, error: 'Match is over.' }

  const pl = next.players.find((p) => p.id === move.playerId)
  if (!pl) return { ok: false, error: 'Unknown player.' }
  if (next.config.mode === 'duel' && next.players[breakerIndex(next)]?.id !== move.playerId) {
    return { ok: false, error: 'Only the code breaker guesses.' }
  }
  if (pl.eliminated) return { ok: false, error: 'No guesses left.' }
  if (next.players[next.current]?.id !== move.playerId) {
    return { ok: false, error: 'Not your turn.' }
  }
  if (pl.guesses.length >= next.config.maxGuesses) {
    return { ok: false, error: 'No guesses left.' }
  }

  const parsed = readCode(next, move.code)
  if (!parsed.ok) return parsed
  const code = parsed.code

  const mark = gradeGuess(next.secret, code)
  pl.guesses.push({ code, exact: mark.exact, near: mark.near })

  if (mark.exact === next.config.slots) {
    if (next.config.mode === 'duel') {
      finishDuelRound(next, true)
      return { ok: true, state: next }
    }
    next.phase = 'gameEnd'
    next.winnerId = pl.id
    next.lastMessage = `${pl.name} cracked the code in ${pl.guesses.length} guess${pl.guesses.length === 1 ? '' : 'es'}!`
    next.log.push(next.lastMessage)
    return { ok: true, state: next }
  }

  next.lastMessage = `${pl.name}: ${mark.exact} black, ${mark.near} white.`
  next.log.push(next.lastMessage)

  if (pl.guesses.length >= next.config.maxGuesses) {
    pl.eliminated = true
    next.lastMessage = `${pl.name} is out of guesses.`
    next.log.push(next.lastMessage)
  }

  if (next.config.mode === 'duel') {
    if (pl.guesses.length >= next.config.maxGuesses) finishDuelRound(next, false)
    return { ok: true, state: next }
  }

  checkAllExhausted(next)
  if (next.phase === 'play') advanceTurn(next)
  return { ok: true, state: next }
}

/** Bot: random unused-ish guess. */
export function codeMasterBotGuess(
  state: CodeMasterState,
  playerId: string,
  seed = Date.now(),
): CodeMasterSymbol[] {
  const pl = state.players.find((p) => p.id === playerId)
  const cfg = state.config
  const rng = createRng(seed)
  // Prefer a fresh random code; avoid exact repeats of own prior guesses.
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = randomCode(
      cfg.alphabet,
      cfg.slots,
      (seed + attempt * 97) >>> 0,
      cfg.house.allowDuplicates,
    )
    const key = code.join('|')
    if (!pl?.guesses.some((g) => g.code.join('|') === key)) return code
    void rng
  }
  return randomCode(cfg.alphabet, cfg.slots, seed, cfg.house.allowDuplicates)
}

export function codeMasterBotShouldAct(state: CodeMasterState): boolean {
  if (state.config.mode === 'duel') {
    if (state.phase === 'setCode') return Boolean(state.players[state.makerIndex]?.isComputer)
    if (state.phase === 'play') {
      const pl = state.players[breakerIndex(state)]
      return Boolean(pl?.isComputer && !pl.eliminated)
    }
    return false
  }
  if (state.phase !== 'play') return false
  const pl = state.players[state.current]
  return Boolean(pl && pl.isComputer && !pl.eliminated)
}

export function fillCodeMasterBots(
  state: CodeMasterState,
  opts?: { maxGuesses?: number },
): CodeMasterState {
  let cur = state
  const max = opts?.maxGuesses ?? 8
  let n = 0
  while (codeMasterBotShouldAct(cur) && n < max) {
    const makerTurn = cur.config.mode === 'duel' && cur.phase === 'setCode'
    const pl = makerTurn ? cur.players[cur.makerIndex]! : cur.players[cur.current]!
    const code = makerTurn
      ? randomCode(cur.config.alphabet, cur.config.slots, Date.now() + n * 13, cur.config.house.allowDuplicates)
      : codeMasterBotGuess(cur, pl.id, Date.now() + n * 13)
    const res = applyCodeMasterMove(
      cur,
      makerTurn
        ? { type: 'submitCode', playerId: pl.id, code }
        : { type: 'submitGuess', playerId: pl.id, code },
    )
    if (!res.ok) break
    cur = res.state
    n += 1
  }
  return cur
}

export function resetCodeMasterMatch(
  state: CodeMasterState,
  seed = Date.now(),
): CodeMasterState {
  if (state.config.mode === 'duel') {
    return createCodeMasterDuel(
      state.players.map((p) => p.name),
      state.players.map((p) => p.isComputer),
      state.config.variant,
      state.config.house,
    )
  }
  return createCodeMasterMatch(
    state.players.map((p) => p.name),
    state.players.map((p) => p.isComputer),
    state.config.variant,
    seed,
    state.config.house,
  )
}

/** Breaker must not receive the secret until the round is over. Maker may see it once it is set. */
export function sanitizeCodeMasterForWire(state: CodeMasterState, viewerId: string): CodeMasterState {
  if (state.config.mode !== 'duel') return state
  if (state.phase === 'roundEnd' || state.phase === 'gameEnd') return state
  const maker = state.players[state.makerIndex]
  if (maker?.id === viewerId && state.secret.length > 0) return state
  return { ...state, secret: [] }
}
