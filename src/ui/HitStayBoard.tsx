import { useMemo } from 'react'
import { projectForViewer } from '../core/hitstay/sanitizer'
import type { EngineState } from '../core/hitstay/gameEngine'
import type { ClientCardView, ClientPlayerView } from '../core/hitstay/types'
import type { HitStayMove } from './hitstayLocalSession'
import '../styles/hitstay.css'

type Props = {
  state: EngineState
  localUuid: string
  onMove: (move: HitStayMove) => void
  onNewMatch?: () => void
  onLeave?: () => void
  error?: string | null
}

function cardLabel(value: number | null): string {
  if (value == null) return ''
  return value > 0 ? `+${value}` : `${value}`
}

function CardFace({ card, pick }: { card: ClientCardView; pick?: boolean }) {
  const hidden = card.value == null
  return (
    <span
      className={[
        'hs-card',
        hidden ? 'back' : '',
        card.isPublic ? 'pub' : '',
        card.value != null && card.value < 0 ? 'neg' : '',
        pick ? 'is-pick' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {hidden ? '' : cardLabel(card.value)}
    </span>
  )
}

function statusOf(p: ClientPlayerView, activeSeat: number | null, limit: number): string {
  if (p.eliminated) return 'OUT'
  if (p.folded) return 'FOLDED'
  if (p.handSum != null && p.handSum > limit) return 'BUST'
  if (p.stayed) return 'STAYED'
  if (activeSeat === p.seatIndex) return 'TURN'
  return ''
}

export function HitStayBoard({ state, localUuid, onMove, onNewMatch, onLeave, error }: Props) {
  const view = useMemo(() => projectForViewer(state, localUuid), [state, localUuid])
  const me = view.players.find((p) => p.uuid === localUuid) ?? view.players[0]!
  const opponents = view.players.filter((p) => p.uuid !== me.uuid)
  const myTurn = view.activeSeat === me.seatIndex
  const betting = view.phase === 'BETTING_1' || view.phase === 'BETTING_2'
  const canCheck = me.currentBet >= view.tableHighBet
  const callNeed = Math.max(0, Math.min(view.tableHighBet, view.shortestStackCap) - me.currentBet)
  const raiseMin = Math.min(view.shortestStackCap, view.tableHighBet + 1)
  const halfPot = Math.min(
    view.shortestStackCap,
    me.currentBet + Math.max(1, Math.ceil(view.pot / 2)),
  )

  return (
    <div className="hs-root">
      <div className="hs-top">
        <div>
          <div className="hs-kicker">Hit, Stay</div>
          <div>
            Round {view.roundNumber || '—'} · Ante {view.currentAnte}
          </div>
        </div>
        <div className="hs-limit">LIMIT: {view.targetLimit || '—'}</div>
        <div className="hs-pot">Pot {view.pot}</div>
        <div className="hs-tracker" aria-label="Public card counts">
          <span>{view.deckRemaining} left</span>
          {['-1', '1', '2', '3', '4', '5', '6', '7'].map((r) => (
            <span key={r}>
              {r}:{view.publicRankCounts[r] ?? 0}
            </span>
          ))}
        </div>
        {onLeave ? (
          <button type="button" className="hs-quit" onClick={onLeave}>
            Quit to Menu
          </button>
        ) : null}
      </div>

      <div className="hs-opponents">
        {opponents.map((p) => (
          <div
            key={p.uuid}
            className={[
              'hs-seat',
              view.activeSeat === p.seatIndex ? 'is-turn' : '',
              p.folded ? 'is-folded' : '',
              p.eliminated ? 'is-out' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className="hs-seat-head">
              <strong>{p.displayName}</strong>
              <span className="hs-badge">{statusOf(p, view.activeSeat, view.targetLimit)}</span>
            </div>
            <div className="hs-seat-head">
              <span>{p.chips} chips</span>
              <span>bet {p.currentBet}</span>
            </div>
            <div className="hs-cards">
              {p.hand.map((c) => (
                <CardFace key={c.id} card={c} />
              ))}
            </div>
            <div className="hs-kicker">Visible: {p.publicSum}</div>
          </div>
        ))}
      </div>

      <div className="hs-hero">
        <div className="hs-msg">{error || phaseHint(view.phase, myTurn)}</div>
        <div className="hs-hero-cards">
          {me.hand.map((c) =>
            view.phase === 'CHOOSE_REVEAL' && !me.hasRevealedInitial ? (
              <button
                key={c.id}
                type="button"
                className="is-pick"
                onClick={() => onMove({ type: 'reveal', cardId: c.id })}
              >
                <CardFace card={c} pick />
              </button>
            ) : (
              <CardFace key={c.id} card={c} />
            ),
          )}
        </div>
        <div className={`hs-sum${me.handSum != null && me.handSum > view.targetLimit ? ' is-over' : ''}`}>
          Total: {me.handSum ?? '—'} / Limit: {view.targetLimit || '—'} · {me.chips} chips · bet{' '}
          {me.currentBet} · cap {view.shortestStackCap}
        </div>

        {betting && myTurn ? (
          <div className="hs-actions">
            <button type="button" onClick={() => onMove({ type: 'bet', bet: 'FOLD' })}>
              Fold
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => onMove({ type: 'bet', bet: canCheck ? 'CHECK' : 'CALL' })}
            >
              {canCheck ? 'Check' : `Call ${callNeed}`}
            </button>
            <button
              type="button"
              disabled={raiseMin > view.shortestStackCap || raiseMin <= me.currentBet}
              onClick={() => onMove({ type: 'bet', bet: 'RAISE', raiseTo: raiseMin })}
            >
              Raise +1
            </button>
            <button
              type="button"
              disabled={halfPot <= view.tableHighBet}
              onClick={() => onMove({ type: 'bet', bet: 'RAISE', raiseTo: halfPot })}
            >
              Half pot
            </button>
            <button
              type="button"
              disabled={view.shortestStackCap <= view.tableHighBet}
              onClick={() =>
                onMove({ type: 'bet', bet: 'RAISE', raiseTo: view.shortestStackCap })
              }
            >
              Max cap
            </button>
          </div>
        ) : null}

        {view.phase === 'HIT_STAY' && myTurn ? (
          <div className="hs-actions">
            <button
              type="button"
              className="primary"
              onClick={() => onMove({ type: 'turn', turn: 'HIT' })}
            >
              HIT (Draw 1)
            </button>
            <button type="button" onClick={() => onMove({ type: 'turn', turn: 'STAY' })}>
              STAY (Lock)
            </button>
          </div>
        ) : null}

        {view.phase === 'GAME_OVER' ? (
          <div className="hs-end">
            {onNewMatch ? (
              <button type="button" className="primary" onClick={onNewMatch}>
                New match
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function phaseHint(phase: EngineState['phase'], myTurn: boolean): string {
  if (phase === 'ANTE_AND_ROLL') return 'Ante in. Rolling the limit…'
  if (phase === 'CHOOSE_REVEAL') return 'Select 1 card to show the table'
  if (phase === 'BETTING_1' || phase === 'BETTING_2') {
    return myTurn ? 'Your bet.' : 'Waiting on bets…'
  }
  if (phase === 'HIT_STAY') return myTurn ? 'Hit or stay.' : 'Waiting on hit / stay…'
  if (phase === 'SHOWDOWN') return 'Showdown'
  if (phase === 'ROUND_END') return 'Round over — next ante soon.'
  if (phase === 'GAME_OVER') return 'Match over.'
  return ''
}
