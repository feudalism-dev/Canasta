import { HITSTAY_BOT_NAMES as BOT_NAMES } from '../core/hitstay/roster'
import {
  addExtraBot,
  advanceTimedPhase,
  applyBet,
  applyReveal,
  applyTimeout,
  applyTurn,
  botBet,
  botRevealCardId,
  botTurn,
  createLobby,
  fillBots,
  isTimedAdvancePhase,
  startMatch,
  type BetType,
  type EngineState,
  type TurnType,
} from '../core/hitstay/gameEngine'
import { TABLE_SEATS } from '../core/hitstay/types'

export const HITSTAY_BOT_MS = 1600

/** Waits a full beat after a bot's turn begins before letting it act. */
export function botPacer() {
  let key = ''
  let since = 0
  return (state: EngineState, now: number): boolean => {
    const next = `${state.roundNumber}:${state.phase}:${state.activeSeat}:${state.turnDeadlineMs}`
    if (next !== key) {
      key = next
      since = now
    }
    return now - since >= HITSTAY_BOT_MS
  }
}
export const HITSTAY_TICK_MS = 200

export type HitStayMove =
  | { type: 'reveal'; cardId: string }
  | { type: 'bet'; bet: BetType; raiseTo?: number }
  | { type: 'turn'; turn: TurnType }

export type HitStayLocalSession = {
  state: EngineState
  localUuid: string
  submit: (move: HitStayMove) => { ok: true } | { ok: false; error: string }
  newMatch: () => void
  onChange: (cb: () => void) => () => void
  destroy: () => void
}

export function startHitStaySolo(name: string, playerCount: number, extraBot = false): HitStayLocalSession {
  const n = Math.max(2, Math.min(TABLE_SEATS, Math.floor(playerCount) || 2))
  const localUuid = 'you'
  let state = bootMatch(name, n, localUuid, extraBot)
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setInterval> | null = null
  const botReady = botPacer()

  const notify = () => {
    for (const cb of listeners) cb()
  }

  const step = () => {
    const now = Date.now()
    let changed = false

    if (state.turnDeadlineMs != null && now >= state.turnDeadlineMs) {
      const res = isTimedAdvancePhase(state.phase) ? advanceTimedPhase(state, Math.random, now) : applyTimeout(state, now)
      if (res.ok) {
        state = res.state
        changed = true
      }
    }

    if (state.phase === 'CHOOSE_REVEAL') {
      for (const p of state.players) {
        if (!p.isBot || p.hasRevealedInitial || p.eliminated) continue
        const cardId = botRevealCardId(p)
        if (!cardId) continue
        const res = applyReveal(state, p.uuid, cardId, now)
        if (res.ok) {
          state = res.state
          changed = true
        }
      }
    }

    const actor =
      state.activeSeat == null
        ? undefined
        : state.players.find((p) => p.seatIndex === state.activeSeat)
    if (actor?.isBot && botReady(state, now)) {
      if (state.phase === 'BETTING_1' || state.phase === 'BETTING_2') {
        const choice = botBet(state, actor)
        const res = applyBet(state, actor.uuid, choice.type, choice.raiseTo, now)
        if (res.ok) {
          state = res.state
          changed = true
        }
      } else if (state.phase === 'HIT_STAY') {
        const res = applyTurn(state, actor.uuid, botTurn(state, actor), now)
        if (res.ok) {
          state = res.state
          changed = true
        }
      }
    }

    if (changed) notify()
  }

  timer = setInterval(step, HITSTAY_TICK_MS)

  return {
    get state() {
      return state
    },
    localUuid,
    submit: (move) => {
      const now = Date.now()
      let res
      if (move.type === 'reveal') res = applyReveal(state, localUuid, move.cardId, now)
      else if (move.type === 'bet') res = applyBet(state, localUuid, move.bet, move.raiseTo, now)
      else res = applyTurn(state, localUuid, move.turn, now)
      if (!res.ok) return res
      state = res.state
      notify()
      return { ok: true }
    },
    newMatch: () => {
      state = bootMatch(name, n, localUuid, extraBot)
      notify()
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    destroy: () => {
      if (timer != null) clearInterval(timer)
      timer = null
      listeners.clear()
    },
  }
}

function bootMatch(name: string, playerCount: number, localUuid: string, extraBot: boolean): EngineState {
  let state = createLobby('solo', localUuid, name || 'You')
  const filled = fillBots(state, playerCount)
  if (filled.ok) {
    state = filled.state
    let botI = 0
    state = {
      ...state,
      players: state.players.map((p) => {
        if (!p.isBot) return p
        const named = { ...p, displayName: BOT_NAMES[botI] ?? p.displayName }
        botI += 1
        return named
      }),
    }
  }
  if (extraBot) {
    const extra = addExtraBot(state, BOT_NAMES[playerCount - 1] ?? 'Computer')
    if (extra.ok) state = extra.state
  }
  const started = startMatch(state, Math.random, Date.now())
  return started.ok ? started.state : state
}
