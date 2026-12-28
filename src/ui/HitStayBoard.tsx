import { useEffect, useMemo, useRef, useState } from 'react'
import { projectForViewer } from '../core/hitstay/sanitizer'
import type { EngineState } from '../core/hitstay/gameEngine'
import {
  EXTRA_BOT_SEAT,
  REVEAL_STEP_MS,
  type ClientCardView,
  type ClientPlayerView,
  type ClientRoomState,
} from '../core/hitstay/types'
import { betCallout, revealLines, revealStep, turnPrompt, winnerCopy } from './hitstayAnnounce'
import type { HitStayMove } from './hitstayLocalSession'
import '../styles/hitstay.css'

type Props = {
  state: EngineState | ClientRoomState
  localUuid: string
  onMove: (move: HitStayMove) => void
  onNewMatch?: () => void
  onLeave?: () => void
  error?: string | null
}

type CardSize = 'sm' | 'md' | 'lg'

function cardLabel(value: number | null): string {
  if (value == null) return ''
  return value > 0 ? `+${value}` : `${value}`
}

function isShowdownPhase(phase: ClientRoomState['phase']): boolean {
  return phase === 'SHOWDOWN' || phase === 'ROUND_END' || phase === 'GAME_OVER'
}

function splitHand(hand: ClientCardView[], revealAll: boolean) {
  if (revealAll) return { table: hand, pocket: [] as ClientCardView[] }
  return {
    table: hand.filter((c) => c.isPublic),
    pocket: hand.filter((c) => !c.isPublic),
  }
}

function CardFace({
  card,
  size = 'md',
  pick,
  fresh,
}: {
  card: ClientCardView
  size?: CardSize
  pick?: boolean
  fresh?: boolean
}) {
  const hidden = card.value == null
  const label = hidden
    ? 'Hidden card'
    : `${cardLabel(card.value)}${card.isPublic ? ', on the table' : ', in pocket'}`
  return (
    <span
      className={[
        'hs-card',
        `hs-card-${size}`,
        hidden ? 'back' : '',
        card.isPublic ? 'is-table' : 'is-pocket',
        card.value != null && card.value < 0 ? 'neg' : '',
        card.value != null && card.value > 0 ? 'pos' : '',
        pick ? 'is-pick' : '',
        fresh ? 'is-fresh' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={label}
    >
      {hidden ? (
        <span className="hs-card-pip" aria-hidden />
      ) : (
        <>
          <span className="hs-card-corner" aria-hidden>
            {cardLabel(card.value)}
          </span>
          <span className="hs-card-value">{cardLabel(card.value)}</span>
        </>
      )}
    </span>
  )
}

function ChipStack({
  amount,
  tone = 'gold',
}: {
  amount: number
  tone?: 'gold' | 'ivory' | 'red'
}) {
  const n = Math.max(0, Math.min(6, amount <= 0 ? 0 : 1 + Math.floor(Math.log2(Math.max(1, amount)))))
  return (
    <span className={`hs-chips hs-chips-${tone}`} aria-hidden>
      {Array.from({ length: Math.max(amount > 0 ? 1 : 0, n) }, (_, i) => (
        <i key={i} className={`hs-chip hs-chip-${tone}`} />
      ))}
    </span>
  )
}

function statusOf(
  p: ClientPlayerView,
  activeSeat: number | null,
  limit: number,
  showdown: boolean,
  winner: boolean,
): string {
  if (p.eliminated) return 'Out'
  if (p.folded) return 'Folded'
  if (showdown && winner) return 'Winner'
  if (showdown && p.handSum != null && p.handSum > limit) return 'Bust'
  if (p.stayed) return 'Stayed'
  if (activeSeat === p.seatIndex) return 'Turn'
  if (!p.hasRevealedInitial) return 'Choosing'
  return ''
}

function streetName(phase: ClientRoomState['phase']): string {
  if (phase === 'ANTE_AND_ROLL') return 'Ante'
  if (phase === 'CHOOSE_REVEAL') return 'Reveal'
  if (phase === 'BETTING_1') return 'Bet 1'
  if (phase === 'HIT_STAY') return 'Hit / Stay'
  if (phase === 'BETTING_2') return 'Bet 2'
  if (phase === 'SHOWDOWN') return 'Showdown'
  if (phase === 'ROUND_END') return 'Payout'
  if (phase === 'GAME_OVER') return 'Match over'
  return 'Table'
}

function oppCardSize(count: number): CardSize {
  if (count <= 1) return 'lg'
  if (count <= 2) return 'md'
  return 'md'
}

function SeatPod({
  player,
  view,
  mine,
  size,
  freshIds,
  revealed,
  winnerShown,
}: {
  player: ClientPlayerView
  view: ClientRoomState
  mine?: boolean
  size: CardSize
  freshIds: Set<string>
  revealed: boolean
  winnerShown: boolean
}) {
  const showdown = isShowdownPhase(view.phase) && revealed
  const { table, pocket } = splitHand(player.hand, showdown && !player.folded)
  const bust = player.handSum != null && player.handSum > view.targetLimit
  const winner = winnerShown && view.lastWinners.some((w) => w.seatIndex === player.seatIndex)
  const status = statusOf(player, view.activeSeat, view.targetLimit, showdown, winner)
  return (
    <article
      className={[
        'hs-seat',
        mine ? 'is-you' : '',
        view.activeSeat === player.seatIndex ? 'is-turn' : '',
        player.folded ? 'is-folded' : '',
        player.eliminated ? 'is-out' : '',
        showdown && bust ? 'is-bust' : '',
        showdown && winner ? 'is-winner' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <header className="hs-seat-plate">
        <strong>{mine ? 'You' : player.displayName}</strong>
        {player.seatIndex === EXTRA_BOT_SEAT && player.isBot ? (
          <span className="hs-extra-tag" title="Extra computer player">
            Extra bot
          </span>
        ) : null}
        {status ? (
          <span
            className={[
              'hs-badge',
              status === 'Turn' ? 'is-turn' : '',
              status === 'Bust' ? 'is-bust' : '',
              status === 'Winner' ? 'is-win' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {status}
          </span>
        ) : null}
      </header>
      <div className="hs-seat-money">
        <span className="hs-stack">
          <ChipStack amount={player.chips} />
          <b>{player.chips}</b>
        </span>
        {player.currentBet > 0 ? (
          <span className="hs-wager">
            <ChipStack amount={player.currentBet} tone="ivory" />
            <b>
              {player.currentBet <= view.currentAnte ? 'Ante' : 'Bet'} {player.currentBet}
            </b>
          </span>
        ) : null}
      </div>
      <div className="hs-table-fan" aria-label={`${mine ? 'Your' : player.displayName} table cards`}>
        {table.length === 0 ? (
          <span className="hs-empty-fan">{mine ? 'Your reveal lands here' : 'Waiting to reveal'}</span>
        ) : (
          table.map((c) => (
            <CardFace key={c.id} card={c} size={size} fresh={freshIds.has(c.id)} />
          ))
        )}
      </div>
      <div className={`hs-table-meta${bust && showdown ? ' is-bust' : ''}`}>
        {showdown && player.handSum != null ? (
          <>
            Hand <b>{player.handSum}</b> / Limit {view.targetLimit}
          </>
        ) : (
          <>
            Table <b>{player.publicSum}</b>
          </>
        )}
      </div>
      {!mine && pocket.length > 0 ? (
        <div className="hs-opp-pocket" aria-label={`${pocket.length} pocket cards`}>
          {pocket.map((c) => (
            <CardFace key={c.id} card={c} size="sm" />
          ))}
          <span>{pocket.length} in pocket</span>
        </div>
      ) : null}
    </article>
  )
}

export function HitStayBoard({ state, localUuid, onMove, onNewMatch, onLeave, error }: Props) {
  const view = useMemo(
    () => ('deck' in state ? projectForViewer(state, localUuid) : state),
    [state, localUuid],
  )
  const me = view.players.find((p) => p.uuid === localUuid) ?? view.players[0]!
  const opponents = view.players.filter((p) => p.uuid !== me.uuid)
  const myTurn = view.activeSeat === me.seatIndex
  const betting = view.phase === 'BETTING_1' || view.phase === 'BETTING_2'
  const canCheck = me.currentBet >= view.tableHighBet
  const callNeed = Math.max(0, Math.min(view.tableHighBet, view.shortestStackCap) - me.currentBet)
  const canRaise = view.tableHighBet < view.shortestStackCap
  const raiseMin = view.tableHighBet + 1
  const halfPot = Math.min(
    view.shortestStackCap,
    view.tableHighBet + Math.max(1, Math.ceil((view.pot + callNeed) / 2)),
  )
  const showdown = isShowdownPhase(view.phase)
  const pocket = splitHand(me.hand, false).pocket
  const revealing = view.phase === 'CHOOSE_REVEAL' && !me.hasRevealedInitial && !me.eliminated && !me.folded
  const over = me.handSum != null && me.handSum > view.targetLimit
  const [now, setNow] = useState(() => Date.now())
  const seenPublic = useRef(new Set<string>())
  const seenRound = useRef(view.roundNumber)
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set())
  // Extra chips to add on top of what you already have in this round.
  const [betAdd, setBetAdd] = useState(1)

  useEffect(() => {
    if (view.turnDeadlineMs == null) return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(id)
  }, [view.turnDeadlineMs, view.phase])

  useEffect(() => {
    if (seenRound.current !== view.roundNumber) {
      seenPublic.current = new Set()
      seenRound.current = view.roundNumber
    }
    const next = new Set<string>()
    for (const p of view.players) {
      for (const c of p.hand) {
        if (!c.isPublic) continue
        if (!seenPublic.current.has(c.id)) next.add(c.id)
        seenPublic.current.add(c.id)
      }
    }
    if (next.size === 0) return
    setFreshIds(next)
    const t = window.setTimeout(() => setFreshIds(new Set()), 700)
    return () => window.clearTimeout(t)
  }, [view])

  const maxAdd = Math.min(view.shortestStackCap, me.currentBet + me.chips) - me.currentBet
  const minAdd = raiseMin - me.currentBet
  const add = Math.max(minAdd, Math.min(maxAdd, betAdd))
  const halfAdd = halfPot - me.currentBet
  const showBuilder = betting && myTurn && canRaise && maxAdd >= minAdd

  useEffect(() => {
    setBetAdd(minAdd)
  }, [minAdd, view.phase, view.roundNumber, myTurn])

  const secondsLeft =
    view.turnDeadlineMs == null ? null : Math.max(0, Math.ceil((view.turnDeadlineMs - now) / 1000))

  const betKey = view.lastBet ? `${view.roundNumber}:${view.lastBet.seq}` : ''
  const [calloutKey, setCalloutKey] = useState('')
  useEffect(() => {
    if (!betKey) return
    setCalloutKey(betKey)
    const t = window.setTimeout(() => setCalloutKey(''), 1800)
    return () => window.clearTimeout(t)
  }, [betKey])
  const callout = view.lastBet && calloutKey === betKey && !showdown ? betCallout(view, view.lastBet) : null

  const lines = showdown ? revealLines(view) : []
  const resultRound = showdown ? view.roundNumber : 0
  const lineCount = lines.length
  const [reveal, setReveal] = useState({ round: 0, step: 0 })
  const step = reveal.round === resultRound ? reveal.step : 0
  useEffect(() => {
    if (!resultRound) return
    const start = Date.now()
    const tick = () => {
      const next = revealStep(Date.now() - start, lineCount)
      setReveal((r) => (r.round === resultRound && r.step === next ? r : { round: resultRound, step: next }))
    }
    tick()
    const id = window.setInterval(tick, REVEAL_STEP_MS / 4)
    return () => window.clearInterval(id)
  }, [resultRound, lineCount])

  const winnerShown = showdown && step > lineCount
  const winner = winnerShown ? winnerCopy(view) : null
  const revealedSeats = new Set(lines.slice(0, step).map((l) => l.seat))
  const prompt = turnPrompt(view, me)
  const msLeft = view.turnDeadlineMs == null ? 0 : Math.max(0, view.turnDeadlineMs - now)
  const potShown = showdown
    ? view.lastWinners.reduce((sum, w) => sum + w.amount, 0) || view.pot
    : view.pot
  const oppSize = oppCardSize(opponents.length)

  return (
    <div className="hs-root">
      <header className="hs-rail">
        <div className="hs-brand">
          <span>Hit, Stay</span>
          <small>
            Round {view.roundNumber || '—'} · Ante {view.currentAnte} · {streetName(view.phase)}
          </small>
        </div>
        <div className="hs-tracker" aria-label="Public card counts">
          <span className="hs-tracker-deck">{view.deckRemaining} left</span>
          {['-1', '1', '2', '3', '4', '5', '6', '7'].map((r) => (
            <span key={r} className={r === '-1' ? 'is-neg' : ''}>
              {r} · {view.publicRankCounts[r] ?? 0}
            </span>
          ))}
        </div>
        {onLeave ? (
          <button type="button" className="hs-quit" onClick={onLeave}>
            Quit to Menu
          </button>
        ) : null}
      </header>

      <div className="hs-stage">
        <div className={`hs-opp-row hs-opp-${Math.min(4, opponents.length)}`}>
          {opponents.map((p) => (
            <SeatPod
              key={p.uuid}
              player={p}
              view={view}
              size={oppSize}
              freshIds={freshIds}
              revealed={revealedSeats.has(p.seatIndex)}
              winnerShown={winnerShown}
            />
          ))}
        </div>

        <div className={`hs-well${showdown ? ' is-showdown' : ''}`}>
          <div className="hs-table-ring" aria-hidden />
          <div className="hs-limit" aria-label={`Limit ${view.targetLimit || 'not rolled'}`}>
            <small>Limit</small>
            <strong>{view.targetLimit || '—'}</strong>
          </div>
          <div className="hs-pot" aria-label={`Pot ${potShown}`}>
            <ChipStack amount={potShown} tone="red" />
            <small>{showdown ? 'Paid' : 'Pot'}</small>
            <strong>{potShown}</strong>
          </div>
          {secondsLeft != null && !showdown && !prompt && view.phase !== 'ANTE_AND_ROLL' ? (
            <div className={`hs-clock${secondsLeft <= 10 ? ' is-low' : ''}`}>{secondsLeft}s</div>
          ) : null}
          {callout ? (
            <div key={calloutKey} className={`hs-callout is-${callout.tone}`} role="status">
              <span className="hs-callout-who">{callout.who}</span>
              <strong>{callout.what}</strong>
              <small>{callout.detail}</small>
            </div>
          ) : null}
        </div>

        <SeatPod
          player={me}
          view={view}
          mine
          size="lg"
          freshIds={freshIds}
          revealed={revealedSeats.has(me.seatIndex)}
          winnerShown={winnerShown}
        />

        {showdown ? (
          <div className="hs-showdown" role="status" aria-live="polite">
            <div className="hs-showdown-card">
              <p className="hs-result-kicker">
                {streetName(view.phase)} · Limit {view.targetLimit}
              </p>
              <ol className="hs-reveal">
                {lines.map((l, i) => {
                  const won = winnerShown && view.lastWinners.some((w) => w.seatIndex === l.seat)
                  const shown = i < step
                  return (
                    <li
                      key={l.seat}
                      className={`is-${shown ? l.tone : 'wait'}${won ? ' is-won' : ''}`}
                      aria-label={shown ? l.text : `${l.name} not revealed yet`}
                    >
                      <span>{l.name}</span>
                      <b>
                        {!shown
                          ? '…'
                          : l.tone === 'fold'
                            ? 'Folded'
                            : `${l.name === 'You' ? 'have' : 'has'} ${l.sum}${l.tone === 'bust' ? ' · Bust' : '!'}`}
                      </b>
                    </li>
                  )
                })}
              </ol>
              <div className={`hs-winner${winner ? ' is-in' : ''}`}>
                {winner ? (
                  <>
                    <p className="hs-winner-kicker">Winner</p>
                    <p className="hs-winner-title">{winner.title}</p>
                    <p className="hs-winner-amount">{winner.amount}</p>
                    <p className="hs-result-why">{winner.reason}</p>
                  </>
                ) : (
                  <p className="hs-result-why">Revealing hands…</p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <section className="hs-dock">
        <div className={`hs-pocket${revealing ? ' is-picking' : ''}${showdown ? ' is-shown' : ''}`}>
          <div className="hs-pocket-head">
            <h2>Pocket</h2>
            <p>
              {revealing
                ? 'Tap one card to lay it on the table'
                : showdown
                  ? 'Hands are open on the table'
                  : 'Only you can see these until showdown'}
            </p>
          </div>
          <div className="hs-pocket-cards">
            {showdown ? (
              <span className="hs-empty-fan">Pocket cards moved to the table</span>
            ) : pocket.length === 0 ? (
              <span className="hs-empty-fan">Pocket empty</span>
            ) : (
              pocket.map((c, i) =>
                revealing ? (
                  <button
                    key={c.id}
                    type="button"
                    className="hs-pocket-pick"
                    aria-label={`Show ${cardLabel(c.value)} on the table, pocket card ${i + 1}`}
                    onClick={() => onMove({ type: 'reveal', cardId: c.id })}
                  >
                    <CardFace card={c} size="lg" pick />
                    <span>Show</span>
                  </button>
                ) : (
                  <CardFace key={c.id} card={c} size="lg" />
                ),
              )
            )}
          </div>
          <div className={`hs-sum${over ? ' is-over' : ''}`}>
            <span>
              Hand <b>{me.handSum ?? '—'}</b>
            </span>
            <span>
              Limit <b>{view.targetLimit || '—'}</b>
            </span>
            <span>
              Stack <b>{me.chips}</b>
            </span>
            <span>
              Cap <b>{view.shortestStackCap}</b>
            </span>
          </div>
        </div>

        <div className={`hs-play${prompt ? ' is-live' : ''}`}>
          {prompt && secondsLeft != null ? (
            <div className={`hs-turn${secondsLeft <= 10 ? ' is-low' : ''}`}>
              <div className="hs-turn-count" role="timer" aria-label={`${secondsLeft} seconds left`}>
                {secondsLeft}
                <small>sec</small>
              </div>
              <div className="hs-turn-copy">
                <strong>{prompt.title}</strong>
                <span>
                  {secondsLeft <= 10 ? 'Hurry! ' : ''}When time runs out, {prompt.fallback}.
                </span>
                <i className="hs-turn-bar" aria-hidden>
                  <i style={{ width: `${Math.min(100, (msLeft / prompt.totalMs) * 100)}%` }} />
                </i>
              </div>
            </div>
          ) : null}
          <p className="hs-msg" role="status">
            {error || phaseHint(view, myTurn, canCheck, callNeed)}
          </p>

          {betting && myTurn ? (
            <>
              {showBuilder ? (
                <div className="hs-bet">
                  <div className="hs-bet-step" role="group" aria-label="Chips to add">
                    <button
                      type="button"
                      aria-label="Add one fewer chip"
                      disabled={add <= minAdd}
                      onClick={() => setBetAdd(add - 1)}
                    >
                      −
                    </button>
                    <output aria-live="polite">
                      <b>{add}</b>
                      <small>{add === 1 ? 'chip' : 'chips'}</small>
                    </output>
                    <button
                      type="button"
                      aria-label="Add one more chip"
                      disabled={add >= maxAdd}
                      onClick={() => setBetAdd(add + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onMove({ type: 'bet', bet: 'RAISE', raiseTo: me.currentBet + add })}
                  >
                    {canCheck ? 'Bet' : 'Raise'} {add} — total {me.currentBet + add}
                  </button>
                  {halfAdd > minAdd && halfAdd < maxAdd ? (
                    <button type="button" onClick={() => setBetAdd(halfAdd)}>
                      Half pot · {halfAdd}
                    </button>
                  ) : null}
                  {maxAdd > minAdd ? (
                    <button type="button" onClick={() => setBetAdd(maxAdd)}>
                      Max · {maxAdd}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className="hs-actions">
                <button type="button" className="hs-fold" onClick={() => onMove({ type: 'bet', bet: 'FOLD' })}>
                  Fold
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => onMove({ type: 'bet', bet: canCheck ? 'CHECK' : 'CALL' })}
                >
                  {canCheck ? 'Check' : `Call · add ${callNeed}`}
                </button>
              </div>
            </>
          ) : null}

          {view.phase === 'HIT_STAY' && myTurn ? (
            <div className="hs-actions hs-actions-hit">
              <button
                type="button"
                className="primary"
                onClick={() => onMove({ type: 'turn', turn: 'HIT' })}
              >
                Hit — draw 1
              </button>
              <button type="button" className="hs-stay" onClick={() => onMove({ type: 'turn', turn: 'STAY' })}>
                Stay — lock hand
              </button>
            </div>
          ) : null}

          {view.phase === 'GAME_OVER' ? (
            <div className="hs-actions">
              {onNewMatch ? (
                <button type="button" className="primary" onClick={onNewMatch}>
                  New match
                </button>
              ) : (
                <span>Waiting for the host to start a new match.</span>
              )}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}

function phaseHint(
  view: ClientRoomState,
  myTurn: boolean,
  canCheck: boolean,
  callNeed: number,
): string {
  const actor = view.players.find((p) => p.seatIndex === view.activeSeat)?.displayName
  const me = view.players.find((p) => p.seatIndex === view.youSeat)
  if (view.phase === 'ANTE_AND_ROLL') return 'Antes slide into the pot. Rolling the limit…'
  if (view.phase === 'CHOOSE_REVEAL') {
    if (me?.eliminated) return 'You are out of chips. Watching the rest of the match.'
    if (me?.hasRevealedInitial) return 'Waiting for the others to show a card.'
    return 'Choose one pocket card to show the table.'
  }
  if (view.phase === 'BETTING_1' || view.phase === 'BETTING_2') {
    if (!myTurn) return actor ? `Waiting on ${actor} to bet.` : 'Waiting on the next bet.'
    const capped = view.tableHighBet >= view.shortestStackCap
    if (canCheck) return capped ? 'Betting is at the cap. Check to continue.' : 'Check, or add chips on top of what you have in.'
    return capped
      ? `The table total is ${view.tableHighBet} — add ${callNeed} to match, or fold.`
      : `The table total is ${view.tableHighBet} — add ${callNeed} to match, raise, or fold.`
  }
  if (view.phase === 'HIT_STAY') return myTurn ? 'Hit for one table card, or stay.' : actor ? `Waiting on ${actor} to hit or stay.` : 'Waiting on hit or stay.'
  if (view.phase === 'SHOWDOWN') return 'Showdown — closest to the limit without going over.'
  if (view.phase === 'ROUND_END') return 'Chips paid. Next ante coming up.'
  if (view.phase === 'GAME_OVER') return 'Last stack takes the match.'
  return ''
}
