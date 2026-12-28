import { describe, expect, it } from 'vitest'
import { applyBet, applyTimeout, advanceTimedPhase, createLobby, fillBots, startMatch } from '../core/hitstay/gameEngine'
import { projectForViewer } from '../core/hitstay/sanitizer'
import { REVEAL_STEP_MS } from '../core/hitstay/types'
import { betCallout, revealStep, turnPrompt } from './hitstayAnnounce'

function betting() {
  const filled = fillBots(createLobby('r', 'me', 'Ann'), 3)
  if (!filled.ok) throw new Error(filled.error)
  const started = startMatch(filled.state, () => 0, 0)
  if (!started.ok) throw new Error(started.error)
  const reveal = advanceTimedPhase(started.state, () => 0, 0)
  if (!reveal.ok) throw new Error(reveal.error)
  const bet = applyTimeout(reveal.state, 0)
  if (!bet.ok) throw new Error(bet.error)
  return bet.state
}

describe('hitstay announcements', () => {
  it('announces the chips a player added', () => {
    const state = betting()
    const actor = state.players.find((p) => p.seatIndex === state.activeSeat)!
    const res = applyBet(state, actor.uuid, 'RAISE', 4, 0)
    if (!res.ok) throw new Error(res.error)
    const viewer = res.state.players.find((p) => p.uuid !== actor.uuid)!
    const view = projectForViewer(res.state, viewer.uuid)
    expect(betCallout(view, view.lastBet!)).toMatchObject({ what: 'Bets 3', detail: 'Total 4' })
    const me = view.players.find((p) => p.seatIndex === view.activeSeat)!
    const prompt = turnPrompt(projectForViewer(res.state, me.uuid), me)
    expect(prompt?.fallback).toBe('you fold')
  })

  it('steps through the reveal and stops on the winner', () => {
    expect(revealStep(0, 3)).toBe(1)
    expect(revealStep(REVEAL_STEP_MS, 3)).toBe(2)
    expect(revealStep(REVEAL_STEP_MS * 10, 3)).toBe(4)
  })
})
