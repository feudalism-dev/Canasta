import { handSum, type EngineState } from './gameEngine'
import type { ClientCardView, ClientPlayerView, ClientRoomState } from './types'

const RANKS = ['-1', '1', '2', '3', '4', '5', '6', '7'] as const

export function projectForViewer(state: EngineState, viewerUuid: string | null): ClientRoomState {
  const you = viewerUuid ? state.players.find((p) => p.uuid === viewerUuid) : undefined
  const showdown = state.phase === 'SHOWDOWN' || state.phase === 'ROUND_END' || state.phase === 'GAME_OVER'
  const publicRankCounts: Record<string, number> = {}
  for (const r of RANKS) publicRankCounts[r] = 0

  const players: ClientPlayerView[] = state.players.map((p) => {
    const mine = you?.uuid === p.uuid
    const hand: ClientCardView[] = p.hand.map((c) => {
      const visible = c.isPublic || mine || (showdown && !p.folded)
      if (c.isPublic) {
        const key = String(c.value)
        publicRankCounts[key] = (publicRankCounts[key] ?? 0) + 1
      }
      return {
        id: c.id,
        value: visible ? c.value : null,
        isPublic: c.isPublic,
      }
    })
    const publicCards = p.hand.filter((c) => c.isPublic)
    return {
      seatIndex: p.seatIndex,
      uuid: p.uuid,
      displayName: p.displayName,
      chips: p.chips,
      currentBet: p.currentBet,
      hand,
      hasRevealedInitial: p.hasRevealedInitial,
      folded: p.folded,
      stayed: p.stayed,
      eliminated: p.eliminated,
      connected: p.connected,
      actedThisBettingRound: p.actedThisBettingRound,
      isBot: p.isBot,
      handSum: mine || (showdown && !p.folded) ? handSum(p.hand) : null,
      publicSum: handSum(publicCards),
    }
  })

  return {
    roomId: state.roomId,
    phase: state.phase,
    roundNumber: state.roundNumber,
    currentAnte: state.currentAnte,
    targetLimit: state.targetLimit,
    pot: state.pot,
    tableHighBet: state.tableHighBet,
    shortestStackCap: state.shortestStackCap,
    firstPlayerSeat: state.firstPlayerSeat,
    activeSeat: state.activeSeat,
    turnDeadlineMs: state.turnDeadlineMs,
    deckRemaining: state.deck.length,
    players,
    lastWinners: state.lastWinners,
    lastBet: state.lastBet ?? null,
    hostUuid: state.hostUuid,
    youSeat: you?.seatIndex ?? null,
    publicRankCounts,
  }
}
