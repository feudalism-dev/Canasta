import {
  BET_MS,
  HIT_MS,
  REVEAL_MS,
  REVEAL_STEP_MS,
  type BetAction,
  type ClientPlayerView,
  type ClientRoomState,
} from '../core/hitstay/types'

export function playerName(view: ClientRoomState, seat: number): string {
  if (seat === view.youSeat) return 'You'
  return view.players.find((p) => p.seatIndex === seat)?.displayName ?? 'Player'
}

export type BetCallout = { who: string; what: string; detail: string; tone: 'up' | 'even' | 'out' }

export function betCallout(view: ClientRoomState, bet: BetAction): BetCallout {
  const who = playerName(view, bet.seatIndex)
  const you = bet.seatIndex === view.youSeat
  const total = `Total ${bet.total}`
  switch (bet.kind) {
    case 'BET':
      return { who, what: `${you ? 'Bet' : 'Bets'} ${bet.added}`, detail: total, tone: 'up' }
    case 'RAISE':
      return { who, what: `${you ? 'Raise' : 'Raises'} ${bet.added}`, detail: total, tone: 'up' }
    case 'CALL':
      return { who, what: `${you ? 'Call' : 'Calls'} ${bet.added}`, detail: total, tone: 'even' }
    case 'CHECK':
      return { who, what: you ? 'Check' : 'Checks', detail: total, tone: 'even' }
    case 'FOLD':
      return { who, what: you ? 'Fold' : 'Folds', detail: 'Out of this round', tone: 'out' }
  }
}

export type RevealLine = {
  seat: number
  name: string
  text: string
  sum: number | null
  tone: 'live' | 'bust' | 'fold'
}

/** One line per player dealt into this round, in seat order. */
export function revealLines(view: ClientRoomState): RevealLine[] {
  return view.players
    .filter((p) => p.hand.length > 0)
    .map((p) => {
      const name = playerName(view, p.seatIndex)
      const has = name === 'You' ? 'have' : 'has'
      if (p.folded || p.handSum == null) {
        return { seat: p.seatIndex, name, text: `${name} folded`, sum: null, tone: 'fold' as const }
      }
      const bust = p.handSum > view.targetLimit
      return {
        seat: p.seatIndex,
        name,
        text: `${name} ${has} ${p.handSum}${bust ? ' — bust' : '!'}`,
        sum: p.handSum,
        tone: bust ? ('bust' as const) : ('live' as const),
      }
    })
}

/** How many reveal steps have played; one past the last line shows the winner. */
export function revealStep(elapsedMs: number, lines: number): number {
  return Math.max(0, Math.min(lines + 1, Math.floor(elapsedMs / REVEAL_STEP_MS) + 1))
}

export function winnerCopy(view: ClientRoomState): { title: string; amount: string; reason: string } | null {
  const wins = view.lastWinners
  if (wins.length === 0) return null
  const names = wins.map((w) => playerName(view, w.seatIndex))
  const reason = wins[0]?.reason || 'Pot awarded'
  if (view.phase === 'GAME_OVER') {
    return { title: `${names[0]} ${names[0] === 'You' ? 'win' : 'wins'} the match!`, amount: `${wins[0]!.amount} chips`, reason }
  }
  if (wins.length === 1) {
    return { title: `${names[0]} ${names[0] === 'You' ? 'win' : 'wins'}!`, amount: `+${wins[0]!.amount} chips`, reason }
  }
  return {
    title: `${names.join(' & ')} split the pot!`,
    amount: wins.map((w, i) => `${names[i]} +${w.amount}`).join(' · '),
    reason,
  }
}

export type TurnPrompt = { title: string; fallback: string; totalMs: number }

export function turnPrompt(view: ClientRoomState, me: ClientPlayerView): TurnPrompt | null {
  if (me.eliminated || me.folded) return null
  if (view.phase === 'CHOOSE_REVEAL') {
    if (me.hasRevealedInitial) return null
    return { title: 'Pick a card to show', fallback: 'your first card is shown', totalMs: REVEAL_MS }
  }
  if (view.activeSeat !== me.seatIndex) return null
  if (view.phase === 'BETTING_1' || view.phase === 'BETTING_2') {
    const canCheck = me.currentBet >= view.tableHighBet || me.chips <= 0
    return { title: 'Your turn to bet', fallback: canCheck ? 'you check' : 'you fold', totalMs: BET_MS }
  }
  if (view.phase === 'HIT_STAY') {
    return { title: 'Your turn: hit or stay', fallback: 'you stay', totalMs: HIT_MS }
  }
  return null
}
