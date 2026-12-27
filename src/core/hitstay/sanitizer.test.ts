import { describe, expect, it } from 'vitest'
import { advanceTimedPhase, createLobby, joinRoom, startMatch } from './gameEngine'
import { projectForViewer } from './sanitizer'

function mulberry32(seed: number) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

describe('hitstay sanitizer', () => {
  it('hides opponent hole cards from the viewer', () => {
    let s = createLobby('r', 'u0', 'Alice')
    const j = joinRoom(s, 'u1', 'Bob')
    if (!j.ok) throw new Error(j.error)
    const started = startMatch(j.state, mulberry32(4), 0)
    if (!started.ok) throw new Error(started.error)
    s = started.state
    const view = projectForViewer(s, 'u0')
    const me = view.players.find((p) => p.uuid === 'u0')!
    const opp = view.players.find((p) => p.uuid === 'u1')!
    expect(me.hand.every((c) => c.value != null)).toBe(true)
    expect(opp.hand.every((c) => c.value == null && !c.isPublic)).toBe(true)
    expect(opp.handSum).toBeNull()
    expect(me.handSum).not.toBeNull()
  })

  it('reveals all non-folded hands at showdown', () => {
    let s = createLobby('r', 'u0', 'Alice')
    const j = joinRoom(s, 'u1', 'Bob')
    if (!j.ok) throw new Error(j.error)
    const started = startMatch(j.state, mulberry32(4), 0)
    if (!started.ok) throw new Error(started.error)
    const adv = advanceTimedPhase(started.state, mulberry32(4), 2000)
    if (!adv.ok) throw new Error(adv.error)
    s = { ...adv.state, phase: 'SHOWDOWN' }
    s.players = s.players.map((p) => ({
      ...p,
      hand: p.hand.map((c) => ({ ...c, isPublic: true })),
    }))
    const view = projectForViewer(s, 'u0')
    const opp = view.players.find((p) => p.uuid === 'u1')!
    expect(opp.hand.every((c) => c.value != null)).toBe(true)
  })
})
