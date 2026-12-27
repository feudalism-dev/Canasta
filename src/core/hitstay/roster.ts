import { COMPUTER_NAMES, type Occupant } from '../tableSeating'
import { MIN_PLAYERS, TABLE_SEATS } from './types'

export const HITSTAY_BOT_NAMES: readonly string[] = [...COMPUTER_NAMES, 'Copper', 'Onyx']

export type HitStayRosterSeat = {
  seatIndex: number
  uuid: string
  displayName: string
  isBot: boolean
}

export function clampHitStaySeats(n: number): number {
  return Math.max(MIN_PLAYERS, Math.min(TABLE_SEATS, Math.floor(n) || MIN_PLAYERS))
}

export function hitStayHumanUuid(uid: string | undefined, seat: number): string {
  return uid ? `u-${uid.toLowerCase()}` : `seat-${seat}`
}

/** Free-for-all roster: every seated human plays, and bots fill up to `playerCount`. */
export function hitStayMpRoster(occupants: Occupant[], playerCount: number): HitStayRosterSeat[] {
  const humans = new Map<number, Occupant>()
  for (const o of occupants) {
    if (o.seat >= 0 && o.seat < TABLE_SEATS && o.joined !== false && (o.uid || o.name)) humans.set(o.seat, o)
  }
  const total = Math.max(clampHitStaySeats(playerCount), humans.size)
  const roster: HitStayRosterSeat[] = []
  let bots = 0
  for (let seat = 0; seat < TABLE_SEATS; seat++) {
    const o = humans.get(seat)
    if (o) {
      roster.push({
        seatIndex: seat,
        uuid: hitStayHumanUuid(o.uid, seat),
        displayName: o.name || `Player ${seat + 1}`,
        isBot: false,
      })
    } else if (humans.size + bots < total) {
      roster.push({
        seatIndex: seat,
        uuid: `bot-${seat}`,
        displayName: HITSTAY_BOT_NAMES[bots] ?? `Bot ${seat + 1}`,
        isBot: true,
      })
      bots += 1
    }
  }
  return roster
}

export function hitStayExtraBotName(roster: HitStayRosterSeat[]): string {
  const bots = roster.filter((r) => r.isBot).length
  return HITSTAY_BOT_NAMES[bots] ?? 'Computer'
}
