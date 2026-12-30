import { useEffect, useMemo, useRef, useState } from 'react'
import { SUITS, suitGlyph, type Suit } from '../core/cards'
import { pumpTrickBots } from '../ai/trickBot'
import { applyTrickMove, legalPlays } from '../core/trick/rules'
import { sortTrickHand } from '../core/trick/deck'
import { legalOhHellBids } from '../core/trick/ohHellRules'
import {
  ROOSTER_BID_STEP,
  ROOSTER_COLOR,
  ROOSTER_MAX_BID,
  ROOSTER_MIN_BID,
  ROOSTER_NEST_SIZE,
  isRoosterBird,
  roosterColorLabel,
  roosterFaceLabel,
  sortRoosterHand,
} from '../core/trick/roosterDeck'
import { suggestedBids, teamOfIndex } from '../core/trick/roosterRules'
import { createTrickMatch, dealNextTrickRound } from '../core/trick/state'
import type { PlayedCard, TrickMove, TrickState, TrickVariant } from '../core/trick/types'
import { passDirectionLabel, trickVariantLabel } from '../core/trick/variants'
import type { Card } from '../core/cards'
import { CardView } from './CardView'
import { playDealSfx, playSfx, playYourTurnBell } from './sfx'
import {
  TRICK_HOLD_MS,
  TRICK_STEP_MS,
  finishedTrick,
  prefersReducedMotion,
  type FinishedTrick,
} from './trickPace'
import '../styles/trick.css'

export type TrickBoardController = {
  state: TrickState
  localIndex: number
  aiThinking?: boolean
  submit: (move: TrickMove) => { ok: true } | { ok: false; error: string }
  nextHand: () => void
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: TrickVariant
  onExit: () => void
  controller?: TrickBoardController | null
}

type Slot = 'you' | 'left' | 'across' | 'right'

function mergeHandOrder(prev: string[], handIds: string[]): string[] {
  const live = new Set(handIds)
  const kept = prev.filter((id) => live.has(id))
  const keptSet = new Set(kept)
  const added = handIds.filter((id) => !keptSet.has(id))
  return [...kept, ...added]
}

function stamp(state: TrickState): string {
  return [
    state.round,
    state.phase,
    state.current,
    state.trick.length,
    state.log.length,
    state.players.map((p) => p.hand.map((c) => c.id).join(',')).join('|'),
    state.lastTrickNote ?? '',
    state.bidAmount,
    state.trump ?? '',
  ].join('/')
}

function slotOf(index: number, localIndex: number, n: number): Slot {
  const rel = (index - localIndex + n) % n
  if (rel === 0) return 'you'
  if (n === 2) return 'across'
  if (n === 3) return rel === 1 ? 'left' : 'right'
  if (rel === 1) return 'left'
  if (rel === 2) return 'across'
  return 'right'
}

function cardName(card: Card, rooster: boolean): string {
  if (!rooster) return `${card.rank} of ${card.suit}`
  if (isRoosterBird(card)) return 'Bird'
  return `${roosterFaceLabel(card)} ${roosterColorLabel(card)}`
}

function trumpText(state: TrickState): string {
  const trump = state.trump
  if (!trump || trump === 'J') return ''
  if (state.config.variant === 'rooster') return ROOSTER_COLOR[trump]
  return `${suitGlyph(trump)}`
}

export function TrickBoard({ yourName, variant, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<TrickState | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [handOrder, setHandOrder] = useState<string[]>([])
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [bidPick, setBidPick] = useState(ROOSTER_MIN_BID)
  const [shown, setShown] = useState<TrickState | null>(null)
  const [hold, setHold] = useState<FinishedTrick | null>(null)
  const dragFromId = useRef<string | null>(null)
  const dragged = useRef(false)
  const queue = useRef<TrickState[]>([])
  const shownRef = useRef<TrickState | null>(null)
  const busy = useRef(false)
  const lastShow = useRef(0)
  const timer = useRef(0)
  const belled = useRef('')

  useEffect(() => {
    if (!controller?.onChange) return
    return controller.onChange(() => setTick((t) => t + 1))
  }, [controller])

  useEffect(() => {
    if (controller) {
      setFallback(null)
      return
    }
    const playable = ['hearts', 'rooster', 'spades', 'euchre', 'ohhell']
    if (!playable.includes(variant)) return
    const names = [yourName || 'You', 'Computer 1', 'Computer 2', 'Computer 3']
    const computers = [false, true, true, true]
    let cancelled = false
    let cur = createTrickMatch(names, computers, variant)
    setFallback(cur)
    playDealSfx()
    void (async () => {
      setAiThinking(true)
      cur = await pumpTrickBots(cur, {
        isCancelled: () => cancelled,
        onThinking: setAiThinking,
        onStep: (next) => {
          cur = next
          if (!cancelled) setFallback(next)
        },
      })
      if (!cancelled) {
        setFallback(cur)
        setAiThinking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [controller, yourName, variant])

  void tick
  const live = controller?.state ?? fallback
  const localIndex = controller?.localIndex ?? 0
  const thinking = controller?.aiThinking ?? aiThinking

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [])

  useEffect(() => {
    if (!live) return
    const prev = shownRef.current
    if (prev && stamp(prev) === stamp(live) && queue.current.length === 0 && !busy.current) return
    if (!prev || live.round !== prev.round || (prev.phase !== 'play' && live.phase === 'bid')) {
      queue.current = []
      shownRef.current = live
      setShown(live)
      setHold(null)
      lastShow.current = Date.now()
      return
    }
    queue.current.push(live)
    const drain = () => {
      if (busy.current) return
      const next = queue.current.shift()
      if (!next) return
      const from = shownRef.current
      const done = from ? finishedTrick(from, next) : null
      const reduced = prefersReducedMotion()
      const holdMs = reduced ? 1100 : TRICK_HOLD_MS
      const stepMs = reduced ? 220 : TRICK_STEP_MS
      if (done) {
        busy.current = true
        shownRef.current = next
        setShown(next)
        setHold(done)
        lastShow.current = Date.now()
        timer.current = window.setTimeout(() => {
          setHold(null)
          busy.current = false
          drain()
        }, holdMs)
        return
      }
      const grew = Boolean(from && next.trick.length > from.trick.length)
      const wait = grew ? Math.max(0, stepMs - (Date.now() - lastShow.current)) : 0
      if (wait > 0) {
        busy.current = true
        queue.current.unshift(next)
        timer.current = window.setTimeout(() => {
          busy.current = false
          drain()
        }, wait)
        return
      }
      shownRef.current = next
      setShown(next)
      lastShow.current = Date.now()
      if (queue.current.length) drain()
    }
    drain()
  }, [live, tick])

  const state = shown ?? live
  const holding = Boolean(hold)
  const you = state?.players[localIndex]
  const game = state?.config.variant ?? variant
  const isRooster = game === 'rooster'
  const isSpades = game === 'spades'
  const isEuchre = game === 'euchre'
  const isOhHell = game === 'ohhell'
  const isPartners = Boolean(state?.config.partnership)
  const palette = isRooster ? 'rooster' : 'french'
  const yourTurn = Boolean(
    state &&
      you &&
      !holding &&
      state.current === localIndex &&
      state.phase !== 'roundEnd' &&
      state.phase !== 'matchEnd',
  )
  const canPass = Boolean(state && state.phase === 'pass' && !state.passed[localIndex] && !holding)
  const roundOver = state?.phase === 'roundEnd'
  const matchOver = state?.phase === 'matchEnd'
  const legal =
    state && you && yourTurn && state.phase === 'play'
      ? new Set(legalPlays(state, localIndex).map((c) => c.id))
      : new Set<string>()

  const handIdsKey = you?.hand.map((c) => c.id).join('|') ?? ''
  useEffect(() => {
    setHandOrder((prev) => mergeHandOrder(prev, handIdsKey ? handIdsKey.split('|') : []))
  }, [handIdsKey])

  const handById = useMemo(() => new Map((you?.hand ?? []).map((c) => [c.id, c])), [you?.hand])
  const orderedHand = useMemo(
    () => handOrder.map((id) => handById.get(id)).filter((c): c is Card => Boolean(c)),
    [handOrder, handById],
  )

  const bidFloor = state && isRooster && state.phase === 'bid' ? (suggestedBids(state)[0] ?? ROOSTER_MIN_BID) : ROOSTER_MIN_BID
  useEffect(() => {
    setBidPick(bidFloor)
  }, [bidFloor])

  useEffect(() => {
    if (!yourTurn || !state) return
    const key = `${state.round}:${state.phase}:${state.trick.length}:${state.current}`
    if (belled.current === key) return
    belled.current = key
    playYourTurnBell()
  }, [yourTurn, state])

  const play = (move: TrickMove) => {
    if (holding) return
    if (controller) {
      const res = controller.submit(move)
      if (!res.ok) setErr(res.error)
      else {
        setErr('')
        setSelected([])
        if (move.t === 'play') playSfx('discard')
      }
      return
    }
    if (!live) return
    const res = applyTrickMove(live, move)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    setErr('')
    setSelected([])
    if (move.t === 'play') playSfx('discard')
    let next = res.state
    setFallback(next)
    void (async () => {
      setAiThinking(true)
      next = await pumpTrickBots(next, {
        isCancelled: () => false,
        onThinking: setAiThinking,
        onStep: (s) => setFallback(s),
      })
      setFallback(next)
      setAiThinking(false)
    })()
  }

  const toggle = (id: string) => {
    if (dragged.current) {
      dragged.current = false
      return
    }
    if (!state || holding) return
    if (state.phase === 'pass' || state.phase === 'nest') {
      if (state.phase === 'pass' && !canPass) return
      if (state.phase === 'nest' && !yourTurn) return
      const max = state.phase === 'nest' ? (state.config.variant === 'euchre' ? 1 : ROOSTER_NEST_SIZE) : 3
      setSelected((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id)
        if (prev.length >= max) return prev
        return [...prev, id]
      })
      return
    }
    if (state.phase === 'play') {
      if (!yourTurn) return
      if (!legal.has(id)) {
        setErr(followHint(state, isRooster))
        return
      }
      play({ t: 'play', cardId: id })
    }
  }

  const moveCardInHand = (fromId: string, toId: string) => {
    if (fromId === toId) return
    setHandOrder((prev) => {
      const from = prev.indexOf(fromId)
      const to = prev.indexOf(toId)
      if (from < 0 || to < 0) return prev
      const next = [...prev]
      const [card] = next.splice(from, 1)
      next.splice(to, 0, card!)
      return next
    })
  }

  const sortMyHand = () => {
    if (!you || !state) return
    const sorted = isRooster ? sortRoosterHand(you.hand, state.trump) : sortTrickHand(you.hand)
    setHandOrder(sorted.map((c) => c.id))
  }

  if (!state || !you) {
    return (
      <div className="tk-root">
        <p>Dealing…</p>
        <button type="button" className="btn ghost" onClick={onExit}>
          Quit to Menu
        </button>
      </div>
    )
  }

  const n = state.players.length
  const cardsOnTable: PlayedCard[] = hold ? hold.cards : state.trick
  const trump = trumpText(state)
  const roosterBids = isRooster && state.phase === 'bid' ? suggestedBids(state) : []
  const ohHellBids = isOhHell && state.phase === 'bid' ? legalOhHellBids(state) : []
  const prompt = tablePrompt({
    state,
    hold,
    yourTurn,
    canPass,
    thinking,
    isRooster,
    isSpades,
    isEuchre,
    isOhHell,
  })

  const seat = (index: number) => {
    const p = state.players[index]!
    const slot = slotOf(index, localIndex, n)
    const partner = isPartners && index !== localIndex && teamOfIndex(index) === teamOfIndex(localIndex)
    const theirTurn = !holding && !roundOver && !matchOver && state.phase !== 'pass' && state.current === index
    const bid = state.playerBids[index]
    return (
      <div key={p.id} className={`tk-seat is-${slot}${theirTurn ? ' is-turn' : ''}${index === localIndex ? ' is-you' : ''}`}>
        <strong>{index === localIndex ? 'You' : p.name}</strong>
        <span>
          Score {p.score}
          {partner ? ' · partner' : ''}
          {` · ${p.hand.length} cards`}
        </span>
        <em>
          {bid != null ? `Bid ${bid === 0 && isSpades ? 'nil' : bid} · ` : ''}
          {state.tricksTaken[index] ?? 0} {(state.tricksTaken[index] ?? 0) === 1 ? 'trick' : 'tricks'}
          {isRooster && (state.phase === 'play' || roundOver) ? ` · team ${state.teamTaken[teamOfIndex(index)]}` : ''}
        </em>
      </div>
    )
  }

  return (
    <div className={`tk-root${yourTurn || canPass ? ' is-your-turn' : ''}${holding ? ' is-holding' : ''}`}>
      <header className="tk-rail">
        <button type="button" className="btn ghost" onClick={onExit}>
          Leave
        </button>
        <div className="tk-title">
          <h2>{trickVariantLabel(game)}</h2>
          <p>
            Hand {state.round}
            {state.bidAmount ? ` · bid ${state.bidAmount}` : ''}
            {trump ? ` · trump ${trump}` : ''}
            {isSpades ? (state.heartsBroken ? ' · spades open' : ' · spades locked') : ''}
            {game === 'hearts' ? (state.heartsBroken ? ' · hearts open' : ' · hearts locked') : ''}
            {isOhHell ? ` · ${state.handSize} cards` : ''}
            {state.config.playTo != null ? ` · to ${state.config.playTo}` : ''}
            {isPartners ? ' · partners across' : ''}
          </p>
        </div>
      </header>

      <div className="tk-table">
        {state.players.map((_, i) => (i === localIndex ? null : seat(i)))}
        <div className="tk-well" aria-label="Trick">
          {cardsOnTable.length === 0 && !hold ? (
            <p className="tk-well-wait">{state.phase === 'play' ? (state.lastTrickNote || 'Lead') : ''}</p>
          ) : (
            cardsOnTable.map((t) => {
              const idx = state.players.findIndex((p) => p.seat === t.seat)
              const slot = slotOf(idx < 0 ? 0 : idx, localIndex, n)
              const won = Boolean(hold && t.seat === hold.winnerSeat)
              return (
                <div key={t.card.id} className={`tk-played is-${slot}${won ? ' is-winner' : ''}`}>
                  <span>{state.players[idx]?.name ?? ''}</span>
                  <CardView card={t.card} size="lg" palette={palette} />
                </div>
              )
            })
          )}
        </div>
      </div>

      <p className="tk-prompt" role="status">
        {holding ? hold?.note : prompt}
      </p>
      {err ? <p className="tk-error">{err}</p> : null}

      {roundOver || matchOver ? (
        <div className="tk-result">
          <p>{matchOver ? `${state.players.find((p) => p.id === state.winnerId)?.name ?? 'Winner'} wins the match.` : state.lastHandNote ?? 'Hand over.'}</p>
          {state.lastHandScores ? (
            <ul>
              {state.lastHandScores.map((line) => (
                <li key={line.playerId}>
                  {line.name} {line.delta > 0 ? '+' : ''}
                  {line.delta} · {line.total}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="tk-actions">
            {roundOver ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  playDealSfx()
                  if (controller) controller.nextHand()
                  else setFallback(dealNextTrickRound(state))
                }}
              >
                Deal next hand
              </button>
            ) : null}
            {controller?.newMatch || !controller ? (
              <button
                type="button"
                className={matchOver ? 'btn primary' : 'btn secondary'}
                onClick={() => {
                  playDealSfx()
                  if (controller?.newMatch) controller.newMatch()
                  else {
                    setFallback(
                      createTrickMatch(
                        state.players.map((p) => p.name),
                        state.players.map((p) => p.isComputer),
                        variant,
                      ),
                    )
                  }
                }}
              >
                New match
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {seat(localIndex)}

      <div className={`tk-hand${orderedHand.length > 8 ? ' is-tight' : ''}`}>
        {orderedHand.map((c) => {
          const illegal = state.phase === 'play' && yourTurn && !legal.has(c.id)
          return (
            <button
              key={c.id}
              type="button"
              className={`tk-slot${selected.includes(c.id) ? ' is-selected' : ''}${illegal ? ' is-illegal' : ''}${dragOverId === c.id ? ' is-drop' : ''}`}
              aria-label={cardName(c, isRooster)}
              draggable
              onDragStart={(e) => {
                dragFromId.current = c.id
                dragged.current = false
                e.dataTransfer.setData('text/plain', c.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDrag={(e) => {
                if (e.clientX !== 0 || e.clientY !== 0) dragged.current = true
              }}
              onDragEnd={() => {
                dragFromId.current = null
                setDragOverId(null)
              }}
              onDragOver={(e) => {
                e.preventDefault()
                if (dragOverId !== c.id) setDragOverId(c.id)
              }}
              onDragLeave={() => {
                if (dragOverId === c.id) setDragOverId(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                const from = dragFromId.current || e.dataTransfer.getData('text/plain')
                setDragOverId(null)
                dragFromId.current = null
                if (from) moveCardInHand(from, c.id)
              }}
              onClick={() => toggle(c.id)}
            >
              <CardView
                card={c}
                size="md"
                selected={selected.includes(c.id)}
                legal={state.phase === 'play' && yourTurn && legal.has(c.id)}
                dimmed={illegal}
                palette={palette}
              />
            </button>
          )
        })}
      </div>

      <div className="tk-actions">
        <button type="button" className="btn ghost" onClick={sortMyHand}>
          Sort hand
        </button>

        {canPass ? (
          <button type="button" className="btn primary" disabled={selected.length !== 3} onClick={() => play({ t: 'pass', cardIds: selected })}>
            Pass 3 {passDirectionLabel(state.passDirection)}
          </button>
        ) : null}

        {yourTurn && state.phase === 'bid' && isRooster ? (
          <>
            {state.bidAmount === 0 && state.bidPassed.filter((p, i) => i !== localIndex && p).length >= 3 ? null : (
              <button type="button" className="btn secondary" onClick={() => play({ t: 'passBid' })}>
                Pass
              </button>
            )}
            <button
              type="button"
              className="btn secondary"
              disabled={bidPick <= (roosterBids[0] ?? ROOSTER_MIN_BID)}
              onClick={() => setBidPick((v) => Math.max(roosterBids[0] ?? ROOSTER_MIN_BID, v - ROOSTER_BID_STEP))}
              aria-label="Lower bid"
            >
              −
            </button>
            <span className="tk-bid">{bidPick}</span>
            <button
              type="button"
              className="btn secondary"
              disabled={bidPick >= ROOSTER_MAX_BID}
              onClick={() => setBidPick((v) => Math.min(ROOSTER_MAX_BID, v + ROOSTER_BID_STEP))}
              aria-label="Raise bid"
            >
              +
            </button>
            <button type="button" className="btn primary" onClick={() => play({ t: 'bid', amount: bidPick })}>
              Bid {bidPick}
            </button>
          </>
        ) : null}

        {yourTurn && state.phase === 'bid' && isSpades
          ? Array.from({ length: 14 }, (_, i) => i).map((amount) => (
              <button key={amount} type="button" className="btn primary" onClick={() => play({ t: 'bid', amount })}>
                {amount === 0 ? 'Nil' : amount}
              </button>
            ))
          : null}

        {yourTurn && state.phase === 'bid' && isOhHell
          ? Array.from({ length: state.handSize + 1 }, (_, amount) => {
              const allowed = ohHellBids.includes(amount)
              return (
                <button
                  key={amount}
                  type="button"
                  className="btn primary"
                  disabled={!allowed}
                  title={allowed ? undefined : 'The dealer cannot make the bids add up to the hand size'}
                  onClick={() => play({ t: 'bid', amount })}
                >
                  {amount}
                </button>
              )
            })
          : null}

        {yourTurn && state.phase === 'bid' && isEuchre ? (
          <>
            <button type="button" className="btn secondary" onClick={() => play({ t: 'passBid' })}>
              Pass
            </button>
            {state.euchreRound === 1 ? (
              <>
                <button type="button" className="btn primary" onClick={() => play({ t: 'bid', amount: 1 })}>
                  Order up
                </button>
                <button type="button" className="btn primary" onClick={() => play({ t: 'bid', amount: 2 })}>
                  Alone
                </button>
              </>
            ) : (
              SUITS.filter((s) => s !== state.nest[0]?.suit).map((suit) => (
                <button key={suit} type="button" className="btn primary" onClick={() => play({ t: 'nameTrump', suit })}>
                  {suitGlyph(suit)} trump
                </button>
              ))
            )}
          </>
        ) : null}

        {yourTurn && state.phase === 'nest' ? (
          <button
            type="button"
            className="btn primary"
            disabled={selected.length !== (isEuchre ? 1 : ROOSTER_NEST_SIZE)}
            onClick={() => play({ t: 'nestDiscard', cardIds: selected })}
          >
            {isEuchre ? `Discard ${selected.length}/1` : `Bury ${selected.length}/${ROOSTER_NEST_SIZE}`}
          </button>
        ) : null}

        {yourTurn && state.phase === 'trump'
          ? SUITS.map((suit) => (
              <button key={suit} type="button" className="btn primary" onClick={() => play({ t: 'nameTrump', suit })}>
                Trump {isRooster ? ROOSTER_COLOR[suit as Exclude<Suit, 'J'>] : suitGlyph(suit)}
              </button>
            ))
          : null}
      </div>
    </div>
  )
}

function followHint(state: TrickState, rooster: boolean): string {
  const led = state.trick[0]?.card
  if (!led) return 'That card cannot be played now.'
  if (rooster) {
    if (isRoosterBird(led) || led.suit === state.trump) {
      return `Trump was led. Play ${trumpText(state) || 'trump'} or the Bird if you have one.`
    }
    return `Follow ${roosterColorLabel(led)} if you can.`
  }
  return `Follow ${suitGlyph(led.suit)} if you can.`
}

function tablePrompt(args: {
  state: TrickState
  hold: FinishedTrick | null
  yourTurn: boolean
  canPass: boolean
  thinking: boolean
  isRooster: boolean
  isSpades: boolean
  isEuchre: boolean
  isOhHell: boolean
}): string {
  const { state, hold, yourTurn, canPass, thinking } = args
  if (hold) return hold.note
  if (state.phase === 'matchEnd') return 'Match over.'
  if (state.phase === 'roundEnd') return state.lastHandNote ?? 'Hand over.'
  const who = state.players[state.current]?.name ?? 'Someone'
  if (state.phase === 'pass') {
    if (canPass) return `Choose 3 cards to pass ${passDirectionLabel(state.passDirection)}.`
    return 'Waiting for the other passes.'
  }
  if (state.phase === 'bid') {
    if (!yourTurn) return thinking ? `${who} is bidding.` : `${who} is bidding.`
    if (args.isSpades) return 'Bid how many tricks you will take. Nil means none.'
    if (args.isOhHell) return `Bid exactly how many tricks you will take, from 0 to ${state.handSize}.`
    if (args.isEuchre) {
      const up = state.nest[0]
      return state.euchreRound === 1
        ? `Order up ${up ? `${up.rank}${suitGlyph(up.suit)}` : 'the turned card'}, go alone, or pass.`
        : 'Name a trump suit, or pass.'
    }
    return `Bid ${state.bidAmount ? `above ${state.bidAmount}` : `at least ${ROOSTER_MIN_BID}`}, or pass.`
  }
  if (state.phase === 'nest') {
    if (!yourTurn) return `${who} is burying cards.`
    return args.isEuchre ? 'Choose 1 card to discard.' : `Choose ${ROOSTER_NEST_SIZE} cards to bury.`
  }
  if (state.phase === 'trump') return yourTurn ? 'Name the trump color.' : `${who} is naming trump.`
  if (state.lastTrickNote && state.trick.length === 0) {
    return yourTurn ? `${state.lastTrickNote}. Your lead.` : `${state.lastTrickNote}. ${who} leads.`
  }
  if (!yourTurn) return `${who} is playing.`
  if (state.trick.length === 0) return 'Your lead. Tap a card to play it.'
  return 'Your turn. Tap a legal card.'
}
