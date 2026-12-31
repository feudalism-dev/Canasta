import { COMPUTER_NAMES, type Occupant } from '../tableSeating'
import { DOMINO_MAX_PLAYERS, DOMINO_MIN_PLAYERS } from './variants'

export type DominoSeat = { id: string; name: string; seat: number; isBot: boolean }

export function dominoId(uid: string | undefined, seat: number): string {
  return uid ? `u-${uid.toLowerCase()}` : `seat-${seat}`
}

export function maxDominoBots(humans: number): number {
  return Math.max(0, DOMINO_MAX_PLAYERS - humans)
}

export function clampDominoBots(n: number, humans = DOMINO_MIN_PLAYERS): number {
  return Math.max(0, Math.min(maxDominoBots(humans), Math.floor(Number(n)) || 0))
}

export function dominoRoster(occupants: Occupant[], bots: number): DominoSeat[] {
  const humans = new Map<number, Occupant>()
  for (const o of occupants) {
    if (o.seat >= 0 && o.seat < DOMINO_MAX_PLAYERS && o.joined !== false) humans.set(o.seat, o)
  }
  const wanted = Math.max(clampDominoBots(bots, humans.size), DOMINO_MIN_PLAYERS - humans.size)
  const out: DominoSeat[] = []
  let b = 0
  for (let seat = 0; seat < DOMINO_MAX_PLAYERS; seat++) {
    const o = humans.get(seat)
    if (o) out.push({ id: dominoId(o.uid, seat), name: o.name || `Player ${seat + 1}`, seat, isBot: false })
    else if (b < wanted) {
      out.push({ id: `bot-${seat}`, name: COMPUTER_NAMES[b] ?? `Bot ${seat + 1}`, seat, isBot: true })
      b += 1
    }
  }
  return out
}
