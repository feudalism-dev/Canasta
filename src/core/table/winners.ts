/** Match winners travel as a last `^W0,2` segment, so any game's table board can carry a result. */

export function withWinners(compact: string, seats: number[]): string {
  return seats.length ? `${compact}^W${seats.join(',')}` : compact
}

export function splitWinners(raw: string): { board: string; winners: number[] } {
  const text = raw.trim()
  const m = /\^W(\d(?:,\d)*)$/.exec(text)
  if (!m) return { board: text, winners: [] }
  return { board: text.slice(0, m.index), winners: m[1]!.split(',').map(Number) }
}

/** Seat of the match winner, or nothing while the match is still going. */
export function winnerSeats(state: {
  phase: string
  winnerId: string | null
  players: { id: string; seat: number }[]
}): number[] {
  if (state.phase !== 'matchEnd') return []
  return state.players.filter((p) => p.id === state.winnerId).map((p) => p.seat)
}

export function clipWire(raw: string, max: number): string {
  const s = raw
    .replace(/[|,:;^~*&?#=]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length <= max ? s : s.slice(0, max).trim()
}
