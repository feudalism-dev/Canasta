import { gradeGuess } from './grade'
import { cloneCodeMaster, createCodeMasterMatch, createRng, randomCode } from './state'
import type { CodeMasterMove, CodeMasterState, CodeMasterSymbol } from './types'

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

  if (move.type !== 'submitGuess') {
    return { ok: false, error: 'Unknown move.' }
  }

  const next = cloneCodeMaster(state)
  if (next.phase !== 'play') return { ok: false, error: 'Match is over.' }

  const pl = next.players.find((p) => p.id === move.playerId)
  if (!pl) return { ok: false, error: 'Unknown player.' }
  if (pl.eliminated) return { ok: false, error: 'No guesses left.' }
  if (next.players[next.current]?.id !== move.playerId) {
    return { ok: false, error: 'Not your turn.' }
  }
  if (pl.guesses.length >= next.config.maxGuesses) {
    return { ok: false, error: 'No guesses left.' }
  }

  if (move.code.length !== next.config.slots) {
    return { ok: false, error: `Need ${next.config.slots} symbols.` }
  }
  const code = Array.from(move.code, (s) => (s == null ? '' : String(s)))
  if (code.some((s) => !s)) {
    return { ok: false, error: 'Fill every slot before submitting.' }
  }
  for (const s of code) {
    if (!next.config.alphabet.includes(s)) {
      return { ok: false, error: `Invalid symbol: ${s}` }
    }
  }
  if (!next.config.house.allowDuplicates) {
    const seen = new Set<string>()
    for (const s of code) {
      if (seen.has(s)) {
        return { ok: false, error: 'Repeats are off — use each symbol once.' }
      }
      seen.add(s)
    }
  }

  const mark = gradeGuess(next.secret, code)
  pl.guesses.push({ code, exact: mark.exact, near: mark.near })

  if (mark.exact === next.config.slots) {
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
    const pl = cur.players[cur.current]!
    const code = codeMasterBotGuess(cur, pl.id, Date.now() + n * 13)
    const res = applyCodeMasterMove(cur, {
      type: 'submitGuess',
      playerId: pl.id,
      code,
    })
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
  return createCodeMasterMatch(
    state.players.map((p) => p.name),
    state.players.map((p) => p.isComputer),
    state.config.variant,
    seed,
    state.config.house,
  )
}
