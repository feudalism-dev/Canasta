import { COMPUTER_NAMES } from '../core/tableSeating'
import {
  addExtraBot,
  advanceTimedPhase,
  applyBet,
  applyReveal,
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

export const HITSTAY_BOT_MS = 700
export const HITSTAY_TICK_MS = 200

const BOT_NAMES = [...COMPUTER_NAMES, 'Copper', 'Onyx']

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
  let lastBotAt = 0

  const notify = () => {
    for (const cb of listeners) cb()
  }

  const step = () => {
    const now = Date.now()
    let changed = false

    if (isTimedAdvancePhase(state.phase) && state.turnDeadlineMs != null && now >= state.turnDeadlineMs) {
      const res = advanceTimedPhase(state, Math.random, now)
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
    if (actor?.isBot && now - lastBotAt >= HITSTAY_BOT_MS) {
      lastBotAt = now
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
      lastBotAt = 0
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
