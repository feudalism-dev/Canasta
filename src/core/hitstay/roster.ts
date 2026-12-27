import { COMPUTER_NAMES, type Occupant } from '../tableSeating'
import { EXTRA_BOT_SEAT, MAX_SEATS, MIN_PLAYERS, TABLE_SEATS } from './types'

export const HITSTAY_BOT_NAMES: readonly string[] = [...COMPUTER_NAMES, 'Copper', 'Onyx']

/** Most bots a multiplayer host can add. */
export const MAX_MP_BOTS = 3

export type HitStayRosterSeat = {
  seatIndex: number
  uuid: string
  displayName: string
  isBot: boolean
}

/** How many bots fit beside `humans` without passing five players. */
export function maxHitStayMpBots(humans: number): number {
  return Math.max(0, Math.min(MAX_MP_BOTS, MAX_SEATS - humans))
}

export function clampHitStayMpBots(n: number, humans = MIN_PLAYERS): number {
  const count = Math.floor(Number(n)) || 0
  return Math.max(0, Math.min(maxHitStayMpBots(humans), count))
}

export function hitStayHumanUuid(uid: string | undefined, seat: number): string {
  return uid ? `u-${uid.toLowerCase()}` : `seat-${seat}`
}

function humansBySeat(occupants: Occupant[]): Map<number, Occupant> {
  const humans = new Map<number, Occupant>()
  for (const o of occupants) {
    if (o.seat >= 0 && o.seat < TABLE_SEATS && o.joined !== false && (o.uid || o.name)) humans.set(o.seat, o)
  }
  return humans
}

/** Free-for-all roster: every seated human plays, and bots take open chairs, then the fifth seat. */
export function hitStayMpRoster(occupants: Occupant[], botCount: number): HitStayRosterSeat[] {
  const humans = humansBySeat(occupants)
  const wanted = Math.max(clampHitStayMpBots(botCount, humans.size), MIN_PLAYERS - humans.size)
  return seatRoster(humans, wanted)
}

/** Preview of a solo table: bots fill up to `playerCount`, plus the optional extra bot. */
export function hitStaySoloRoster(occupants: Occupant[], playerCount: number, extraBot: boolean): HitStayRosterSeat[] {
  const humans = humansBySeat(occupants)
  const seats = Math.max(MIN_PLAYERS, Math.min(TABLE_SEATS, Math.floor(playerCount) || MIN_PLAYERS))
  const roster = seatRoster(humans, Math.max(0, seats - humans.size))
  if (extraBot) {
    const bots = roster.filter((r) => r.isBot).length
    roster.push({
      seatIndex: EXTRA_BOT_SEAT,
      uuid: `bot-${EXTRA_BOT_SEAT}`,
      displayName: HITSTAY_BOT_NAMES[bots] ?? 'Computer',
      isBot: true,
    })
  }
  return roster
}

function seatRoster(humans: Map<number, Occupant>, wanted: number): HitStayRosterSeat[] {
  const roster: HitStayRosterSeat[] = []
  let bots = 0
  for (let seat = 0; seat < MAX_SEATS; seat++) {
    const o = humans.get(seat)
    if (o) {
      roster.push({
        seatIndex: seat,
        uuid: hitStayHumanUuid(o.uid, seat),
        displayName: o.name || `Player ${seat + 1}`,
        isBot: false,
      })
    } else if (bots < wanted) {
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
