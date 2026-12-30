import { teamOfIndex } from '../core/trick/roosterRules'
import type { TrickState } from '../core/trick/types'

export type ResultTone = 'good' | 'bad' | 'even'

export type ResultRow = {
  key: string
  name: string
  ours: boolean
  detail: string
  delta: number
  total: number
  leader: boolean
}

export type HandResult = {
  headline: string
  detail: string
  tone: ResultTone
  rows: ResultRow[]
}

export function signed(n: number): string {
  if (n > 0) return `+${n}`
  return n < 0 ? `−${Math.abs(n)}` : '0'
}

/** A score with a proper minus sign. */
export function plain(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n)
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function teamName(state: TrickState, team: 0 | 1, localIndex: number): string {
  const members = [team, team + 2]
  members.sort((a, b) => Number(b === localIndex) - Number(a === localIndex))
  return members.map((i) => (i === localIndex ? 'You' : state.players[i]?.name ?? '')).join(' & ')
}

export function teamTricks(state: TrickState, team: 0 | 1): number {
  return (state.tricksTaken[team] ?? 0) + (state.tricksTaken[team + 2] ?? 0)
}

export function teamBid(state: TrickState, team: 0 | 1): number {
  return (state.playerBids[team] ?? 0) + (state.playerBids[team + 2] ?? 0)
}

function teamDetail(state: TrickState, team: 0 | 1, localIndex: number): string {
  const game = state.config.variant
  const bidder = state.bidderIndex != null && teamOfIndex(state.bidderIndex) === team
  if (game === 'rooster') {
    const took = `Took ${state.teamTaken[team]}`
    return bidder ? `Bid ${state.bidAmount} · ${took.toLowerCase()}` : took
  }
  if (game === 'euchre') return `${bidder ? 'Makers' : 'Defenders'} · ${plural(teamTricks(state, team), 'trick')}`
  const nils = [team, team + 2]
    .filter((i) => state.playerBids[i] === 0)
    .map((i) => {
      const who = i === localIndex ? 'Your' : `${state.players[i]!.name}'s`
      return `${who} nil ${state.tricksTaken[i] ? 'failed' : 'made'}`
    })
  return [`Bid ${teamBid(state, team)} · took ${teamTricks(state, team)}`, plural(state.bags[team], 'bag'), ...nils].join(' · ')
}

function rowsOf(state: TrickState, localIndex: number): ResultRow[] {
  const lines = state.lastHandScores
  if (!lines) return []
  const low = Boolean(state.config.scoreAscending)
  const byId = new Map(lines.map((l) => [l.playerId, l]))
  const best = (low ? Math.min : Math.max)(...lines.map((l) => l.total))

  if (state.config.partnership) {
    return ([0, 1] as const)
      .map((team) => {
        const line = byId.get(state.players[team]!.id)
        return {
          key: `team-${team}`,
          name: teamName(state, team, localIndex),
          ours: teamOfIndex(localIndex) === team,
          detail: teamDetail(state, team, localIndex),
          delta: line?.delta ?? 0,
          total: line?.total ?? 0,
          leader: line?.total === best,
        }
      })
      .sort((a, b) => Number(b.ours) - Number(a.ours))
  }

  return state.players
    .map((p, i) => {
      const line = byId.get(p.id)
      return {
        key: p.id,
        name: i === localIndex ? 'You' : p.name,
        ours: i === localIndex,
        detail:
          state.config.variant === 'ohhell'
            ? `Bid ${state.playerBids[i] ?? 0} · took ${state.tricksTaken[i] ?? 0}`
            : plural(state.tricksTaken[i] ?? 0, 'trick'),
        delta: line?.delta ?? 0,
        total: line?.total ?? 0,
        leader: line?.total === best,
      }
    })
    .sort((a, b) => (low ? a.total - b.total : b.total - a.total))
}

/** What the hand meant for this player, plus one row per team or player. */
export function handResult(state: TrickState, localIndex: number): HandResult {
  const rows = rowsOf(state, localIndex)
  const game = state.config.variant
  if (!rows.length) {
    return {
      headline: game === 'euchre' ? 'Everyone passed' : 'No score',
      detail: 'Nobody scores this hand.',
      tone: 'even',
      rows,
    }
  }
  const mine = rows.find((r) => r.ours)!
  const ourTeam = teamOfIndex(localIndex)

  if (game === 'rooster' && state.bidderIndex != null) {
    const team = teamOfIndex(state.bidderIndex)
    const ours = team === ourTeam
    const took = state.teamTaken[team]
    const made = took >= state.bidAmount
    return {
      headline: ours ? (made ? 'You made the bid!' : 'You were set') : made ? 'They made the bid' : 'You set them!',
      detail: made
        ? `${ours ? 'Your team' : 'They'} bid ${state.bidAmount} and took ${took}.`
        : `${ours ? 'Your team' : 'They'} bid ${state.bidAmount} but took only ${took}.`,
      tone: ours === made ? 'good' : 'bad',
      rows,
    }
  }

  if (game === 'euchre' && state.bidderIndex != null) {
    const team = teamOfIndex(state.bidderIndex)
    const ours = team === ourTeam
    const tricks = teamTricks(state, team)
    const made = tricks >= 3
    const all = tricks === 5
    return {
      headline: made
        ? all
          ? ours ? 'You took all five!' : 'They took all five'
          : ours ? 'You made it!' : 'They made it'
        : ours ? 'You were euchred' : 'You euchred them!',
      detail: `${ours ? 'Your team' : 'They'} called trump${state.alone ? ', went alone' : ''} and took ${plural(tricks, 'trick')}.`,
      tone: ours === made ? 'good' : 'bad',
      rows,
    }
  }

  if (game === 'spades') {
    const bid = teamBid(state, ourTeam)
    const tricks = teamTricks(state, ourTeam)
    return {
      headline: `Your team ${mine.delta < 0 ? 'lost' : 'scored'} ${Math.abs(mine.delta)}`,
      detail: `You bid ${bid} together and took ${tricks}.`,
      tone: mine.delta > 0 ? 'good' : mine.delta < 0 ? 'bad' : 'even',
      rows,
    }
  }

  if (game === 'ohhell') {
    const bid = state.playerBids[localIndex] ?? 0
    const took = state.tricksTaken[localIndex] ?? 0
    const hit = bid === took
    return {
      headline: hit ? 'You hit your bid!' : 'You missed your bid',
      detail: `You bid ${bid} and took ${took}.`,
      tone: hit ? 'good' : 'bad',
      rows,
    }
  }

  const deltas = rows.map((r) => r.delta)
  const zero = rows.filter((r) => r.delta === 0)
  if (rows.length > 1 && zero.length === 1 && deltas.filter((d) => d === deltas.find((x) => x > 0)).length === rows.length - 1) {
    const shooter = zero[0]!
    return {
      headline: shooter.ours ? 'You shot the moon!' : `${shooter.name} shot the moon`,
      detail: 'Everyone else takes the points.',
      tone: shooter.ours ? 'good' : 'bad',
      rows,
    }
  }
  return {
    headline: mine.delta === 0 ? 'A clean hand!' : `You took ${plural(mine.delta, 'point')}`,
    detail: 'Points count against you. Lowest score wins.',
    tone: mine.delta === 0 ? 'good' : mine.delta > 6 ? 'bad' : 'even',
    rows,
  }
}

/** Match headline from this player's side of the table. */
export function matchResult(state: TrickState, localIndex: number): { headline: string; won: boolean } {
  const winner = state.players.findIndex((p) => p.id === state.winnerId)
  if (winner < 0) return { headline: 'Match over', won: false }
  if (state.config.partnership) {
    const team = teamOfIndex(winner)
    const won = team === teamOfIndex(localIndex)
    return { headline: won ? 'Your team wins!' : `${teamName(state, team, localIndex)} win`, won }
  }
  const won = winner === localIndex
  return { headline: won ? 'You win!' : `${state.players[winner]!.name} wins`, won }
}
