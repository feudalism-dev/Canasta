import type { MatchState } from '../core/types'

type Props = {
  state: MatchState
  localIndex: number
}

export function PlayerHandCounts({ state, localIndex }: Props) {
  const myTeam = state.players[localIndex]!.team
  const showFoot = state.config.footSize > 0
  const live = state.phase !== 'roundEnd' && state.phase !== 'matchEnd'

  return (
    <ol className="hand-count-strip" aria-label="Players">
      {state.players.map((p, i) => {
        const isYou = i === localIndex
        const isTurn = live && state.currentPlayer === i
        const ours = p.team === myTeam
        const role = isYou ? 'Your team' : ours ? 'Partner' : 'Opponent'
        return (
          <li
            key={p.seat}
            className={`hand-count-chip ${isTurn ? 'is-turn' : ''} ${ours ? 'is-ours' : 'is-theirs'}`}
          >
            <span className="hand-count-who">
              <span className="hand-count-label">{isYou ? 'You' : p.displayName}</span>
              <span className="hand-count-sub">
                {isTurn ? <b className="turn-pill">Turn</b> : null}
                {role}
                {showFoot ? ` · ${p.footPickedUp ? 'Foot open' : 'Foot sealed'}` : ''}
              </span>
            </span>
            <span className="hand-count-cards" aria-label={`${p.hand.length} cards in hand`}>
              <strong className="hand-count-num">{p.hand.length}</strong>
              <small>cards</small>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
