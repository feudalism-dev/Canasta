import { COMPUTER_NAMES } from '../core/tableSeating'
import {
  applyCodeMasterMove,
  codeMasterBotShouldAct,
  fillCodeMasterBots,
  resetCodeMasterMatch,
} from '../core/codemaster/rules'
import { createCodeMasterMatch } from '../core/codemaster/state'
import type {
  CodeMasterHouse,
  CodeMasterMove,
  CodeMasterState,
  CodeMasterVariant,
} from '../core/codemaster/types'

export const CODEMASTER_BOT_MS = 650

export type CodeMasterLocalSession = {
  state: CodeMasterState
  localIndex: number
  submit: (move: CodeMasterMove) => { ok: true } | { ok: false; error: string }
  newMatch: () => void
  onChange: (cb: () => void) => () => void
  destroy: () => void
}

export function codeMasterSoloRoster(name: string, playerCount: number) {
  const n = Math.max(1, Math.min(4, Math.floor(playerCount) || 1))
  const names: string[] = [name || 'You']
  const computers: boolean[] = [false]
  for (let i = 1; i < n; i++) {
    names.push(COMPUTER_NAMES[i - 1] ?? `Computer ${i}`)
    computers.push(true)
  }
  return { names, computers, localIndex: 0 }
}

export function startCodeMasterSolo(
  name: string,
  playerCount: number,
  variant: CodeMasterVariant = 'classic',
  house?: Partial<CodeMasterHouse>,
): CodeMasterLocalSession {
  const roster = codeMasterSoloRoster(name, playerCount)
  let state = createCodeMasterMatch(
    roster.names,
    roster.computers,
    variant,
    Date.now(),
    house,
  )
  const listeners = new Set<() => void>()
  let botTimer: ReturnType<typeof setTimeout> | null = null

  const notify = () => {
    for (const cb of listeners) cb()
  }

  const clearBotTimer = () => {
    if (botTimer != null) {
      clearTimeout(botTimer)
      botTimer = null
    }
  }

  const scheduleBots = () => {
    clearBotTimer()
    if (!codeMasterBotShouldAct(state)) return
    botTimer = setTimeout(() => {
      botTimer = null
      state = fillCodeMasterBots(state, { maxGuesses: 1 })
      notify()
      if (codeMasterBotShouldAct(state)) scheduleBots()
    }, CODEMASTER_BOT_MS)
  }

  scheduleBots()

  return {
    get state() {
      return state
    },
    get localIndex() {
      return roster.localIndex
    },
    submit: (move) => {
      const res = applyCodeMasterMove(state, move)
      if (!res.ok) return res
      state = res.state
      notify()
      scheduleBots()
      return { ok: true }
    },
    newMatch: () => {
      clearBotTimer()
      state = resetCodeMasterMatch(state)
      notify()
      scheduleBots()
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    destroy: () => {
      clearBotTimer()
      listeners.clear()
    },
  }
}
