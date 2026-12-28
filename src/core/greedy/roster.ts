import { COMPUTER_NAMES, type Occupant } from '../tableSeating'
import { GREEDY_MAX_PLAYERS, GREEDY_MIN_PLAYERS } from './engine'

export type GreedySeat = { id: string; name: string; seat: number; isBot: boolean }

export function greedyId(uid: string | undefined, seat: number): string {
  return uid ? `u-${uid.toLowerCase()}` : `seat-${seat}`
}

export function maxGreedyBots(humans: number): number {
  return Math.max(0, GREEDY_MAX_PLAYERS - humans)
}

export function clampGreedyBots(n: number, humans = GREEDY_MIN_PLAYERS): number {
  return Math.max(0, Math.min(maxGreedyBots(humans), Math.floor(Number(n)) || 0))
}

export function greedyRoster(occupants: Occupant[], bots: number): GreedySeat[] {
  const humans = new Map<number, Occupant>()
  for (const o of occupants) {
    if (o.seat >= 0 && o.seat < GREEDY_MAX_PLAYERS && o.joined !== false) humans.set(o.seat, o)
  }
  const wanted = Math.max(clampGreedyBots(bots, humans.size), GREEDY_MIN_PLAYERS - humans.size)
  const out: GreedySeat[] = []
  let b = 0
  for (let seat = 0; seat < GREEDY_MAX_PLAYERS; seat++) {
    const o = humans.get(seat)
    if (o) out.push({ id: greedyId(o.uid, seat), name: o.name || `Player ${seat + 1}`, seat, isBot: false })
    else if (b < wanted) {
      out.push({ id: `bot-${seat}`, name: COMPUTER_NAMES[b] ?? `Bot ${seat + 1}`, seat, isBot: true })
      b += 1
    }
  }
  return out
}
