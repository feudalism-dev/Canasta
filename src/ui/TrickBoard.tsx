import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SUITS, suitGlyph, type Suit } from '../core/cards'
import { pumpTrickBots } from '../ai/trickBot'
import { applyTrickMove, legalPlays } from '../core/trick/rules'
import { sortTrickHand } from '../core/trick/deck'
import { effectiveSuit } from '../core/trick/euchreRules'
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
import { handResult, matchResult, plain, signed, teamBid, teamTricks } from './trickResults'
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
  if (!rooster) return card.suit === 'J' ? card.rank : `${card.rank} of ${SUIT_NAME[card.suit]}`
  if (isRoosterBird(card)) return 'Bird'
  return `${roosterFaceLabel(card)} ${roosterColorLabel(card)}`
}

const SUIT_NAME: Record<Exclude<Suit, 'J'>, string> = { C: 'Clubs', D: 'Diamonds', H: 'Hearts', S: 'Spades' }

export function TrickBoard({ yourName, variant, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<TrickState | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [, setAiThinking] = useState(false)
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
      const mine = from?.current === localIndex
      const wait = grew && !mine ? Math.max(0, stepMs - (Date.now() - lastShow.current)) : 0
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
  }, [live, tick, localIndex])

  const state = shown ?? live
  const holding = Boolean(hold)
  // Moves are only open once the table has caught up with the game
  const caughtUp = !live || !state || live === state || stamp(live) === stamp(state)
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
      caughtUp &&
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

  const shownStamp = state ? stamp(state) : ''
  useEffect(() => {
    setErr('')
  }, [shownStamp])
  useEffect(() => {
    if (!err) return
    const t = window.setTimeout(() => setErr(''), 2600)
    return () => window.clearTimeout(t)
  }, [err])

  const play = (move: TrickMove) => {
    if (holding || !caughtUp) return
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
        <p className="tk-banner">Dealing…</p>
      </div>
    )
  }

  const n = state.players.length
  const cardsOnTable: PlayedCard[] = hold ? hold.cards : state.trick
  const roosterBids = isRooster && state.phase === 'bid' ? suggestedBids(state) : []
  const minBid = roosterBids[0] ?? ROOSTER_MIN_BID
  const ohHellBids = isOhHell && state.phase === 'bid' ? legalOhHellBids(state) : []
  const auction = state.phase === 'bid' || state.phase === 'nest' || state.phase === 'trump'
  const over = (roundOver || matchOver) && !holding
  const nameOf = (i: number) => (i === localIndex ? 'You' : state.players[i]?.name ?? 'Someone')
  const suitName = (suit: Suit) => (suit === 'J' ? '' : isRooster ? ROOSTER_COLOR[suit] : SUIT_NAME[suit])
  const mustBid = isRooster && state.bidAmount === 0 && state.bidPassed.filter((p, i) => i !== localIndex && p).length >= 3
  const winnerIdx = hold ? state.players.findIndex((p) => p.seat === hold.winnerSeat) : -1
  const winnerOurs =
    winnerIdx === localIndex || (isPartners && winnerIdx >= 0 && teamOfIndex(winnerIdx) === teamOfIndex(localIndex))

  const suitMark = (suit: Suit) => (
    <i className={`tk-suit is-${isRooster ? 'rk' : 'fr'}-${suit}`} aria-hidden>
      {isRooster ? '' : suitGlyph(suit)}
    </i>
  )

  const banner = (() => {
    if (hold) {
      const tricks = state.tricksTaken[winnerIdx] ?? 0
      const bid = state.playerBids[winnerIdx]
      const gain = hold.points
        ? `+${hold.points} ${hold.points === 1 ? 'point' : 'points'}`
        : isRooster || game === 'hearts'
          ? 'No points'
          : bid != null
          ? `${tricks} of ${bid || (isSpades ? 'nil' : 0)} bid`
          : `${tricks} ${tricks === 1 ? 'trick' : 'tricks'}`
      return (
        <>
          <strong>{winnerIdx === localIndex ? 'You take the trick' : `${nameOf(winnerIdx)} takes the trick`}</strong>
          <b>{gain}</b>
        </>
      )
    }
    if (err) return <strong>{err}</strong>
    return <strong>{tablePrompt({ state, yourTurn, canPass, mustBid, mustFollow: legal.size < you.hand.length })}</strong>
  })()
  const wonTone =
    game === 'hearts'
      ? winnerIdx === localIndex && hold?.points
        ? ' is-theirs'
        : ' is-even'
      : winnerOurs
        ? ' is-ours'
        : ' is-theirs'
  const bannerTone = hold ? wonTone : err ? ' is-error' : yourTurn || canPass ? ' is-turn' : ''

  const seatStat = (i: number): { big: string; small: string } => {
    const tricks = state.tricksTaken[i] ?? 0
    const bid = state.playerBids[i]
    if (state.phase === 'bid') {
      if (isSpades || isOhHell) {
        return bid == null ? { big: '', small: 'yet to bid' } : { big: bid === 0 && isSpades ? 'Nil' : String(bid), small: 'bid' }
      }
      if (state.bidPassed[i]) return { big: 'Passed', small: '' }
      if (isRooster && state.bidderIndex === i && state.bidAmount) return { big: String(state.bidAmount), small: 'high bid' }
      return { big: '', small: isRooster && state.bidAmount ? 'still in' : 'yet to bid' }
    }
    if (state.phase === 'nest' || state.phase === 'trump') {
      if (state.bidderIndex !== i) return { big: '', small: isEuchre ? '' : 'Passed' }
      return isEuchre ? { big: 'Called', small: 'trump' } : { big: String(state.bidAmount), small: 'winning bid' }
    }
    if (state.alone && state.bidderIndex != null && i === (state.bidderIndex + 2) % 4) return { big: 'Out', small: 'this hand' }
    if (isSpades || isOhHell) return { big: `${tricks} / ${bid === 0 && isSpades ? 'nil' : bid ?? 0}`, small: 'won / bid' }
    if (game === 'hearts') return { big: String(state.players[i]!.takenThisHand), small: 'pts this hand' }
    return { big: String(tricks), small: tricks === 1 ? 'trick' : 'tricks' }
  }

  const seat = (index: number) => {
    const p = state.players[index]!
    const slot = slotOf(index, localIndex, n)
    const theirTurn = !holding && !roundOver && !matchOver && state.phase !== 'pass' && state.current === index
    const partner = isPartners && index !== localIndex && teamOfIndex(index) === teamOfIndex(localIndex)
    const stat = seatStat(index)
    const tags = [
      partner ? 'Partner' : '',
      auction && state.dealer === index ? 'Dealer' : '',
      !auction && isPartners && !isSpades && state.bidderIndex === index ? (isEuchre ? 'Maker' : 'Bidder') : '',
    ].filter(Boolean)
    return (
      <div
        key={p.id}
        className={`tk-seat is-${slot}${theirTurn ? ' is-turn' : ''}${winnerIdx === index ? ' is-winner' : ''}`}
      >
        <strong>{nameOf(index)}</strong>
        <span className="tk-stat">
          {stat.big ? <b>{stat.big}</b> : null}
          {stat.small ? <small>{stat.small}</small> : null}
        </span>
        {isPartners || index === localIndex ? null : (
          <span className="tk-total">
            Score <b>{p.score}</b>
          </span>
        )}
        {theirTurn || tags.length ? (
          <span className="tk-tags">
            {theirTurn ? <em className="is-turn">{index === localIndex ? 'Your turn' : 'Turn'}</em> : null}
            {tags.map((t) => (
              <em key={t}>{t}</em>
            ))}
          </span>
        ) : null}
      </div>
    )
  }

  const teamPanel = (team: 0 | 1) => {
    const ours = teamOfIndex(localIndex) === team
    const bidding = state.bidderIndex != null && teamOfIndex(state.bidderIndex) === team
    let line = ''
    if (isRooster && !auction) line = bidding ? `Took ${state.teamTaken[team]} · bid ${state.bidAmount}` : `Took ${state.teamTaken[team]}`
    if (isEuchre && !auction) {
      const won = teamTricks(state, team)
      line = `${won} ${won === 1 ? 'trick' : 'tricks'}${bidding ? ' · needs 3' : ''}`
    }
    if (isSpades) {
      line = auction ? `${state.bags[team]} bags` : `${teamTricks(state, team)} of ${teamBid(state, team)} · ${state.bags[team]} bags`
    }
    const need = isRooster ? state.bidAmount : isEuchre ? 3 : teamBid(state, team)
    const got = isRooster ? state.teamTaken[team] : teamTricks(state, team)
    const meter = !auction && need > 0 && (isSpades || bidding)
    return (
      <div className={`tk-team${ours ? ' is-ours' : ''}`}>
        <span>{ours ? 'Your team' : 'Opponents'}</span>
        <b>{plain(state.players[team]!.score)}</b>
        <small>{line || `Playing to ${state.config.playTo}`}</small>
        {meter ? (
          <i className={`tk-meter${got >= need ? ' is-full' : ''}`} aria-hidden>
            <i style={{ width: `${Math.min(100, (got / need) * 100)}%` }} />
          </i>
        ) : null}
      </div>
    )
  }

  const contract = (() => {
    if (state.trump && state.trump !== 'J') {
      return (
        <div className="tk-trump">
          {suitMark(state.trump)}
          <span>
            <small>Trump</small>
            <b>{suitName(state.trump)}</b>
          </span>
        </div>
      )
    }
    if (game === 'hearts') {
      return (
        <div className="tk-trump">
          {suitMark('H')}
          <span>
            <small>Hearts</small>
            <b>{state.heartsBroken ? 'Broken' : 'Not broken'}</b>
          </span>
        </div>
      )
    }
    return (
      <div className="tk-trump">
        <span>
          <small>Trump</small>
          <b>Not named</b>
        </span>
      </div>
    )
  })()

  const upCard = isEuchre ? state.nest[0] : undefined
  const suitButtons = (suits: readonly Suit[]) => (
    <div className="tk-suits">
      {suits.map((suit) => (
        <button key={suit} type="button" className="tk-suit-btn" onClick={() => play({ t: 'nameTrump', suit })}>
          {suitMark(suit)}
          {suitName(suit)}
        </button>
      ))}
    </div>
  )

  const stage = () => {
    if (state.phase === 'pass') {
      return (
        <div className="tk-stage">
          <h3>Pass {passDirectionLabel(state.passDirection)}</h3>
          {canPass ? (
            <>
              <p className="tk-count">{selected.length} of 3 chosen</p>
              <button type="button" className="tk-btn is-primary" disabled={selected.length !== 3} onClick={() => play({ t: 'pass', cardIds: selected })}>
                Pass cards
              </button>
            </>
          ) : (
            <p>Waiting for the others.</p>
          )}
        </div>
      )
    }

    if (state.phase === 'nest') {
      const need = isEuchre ? 1 : ROOSTER_NEST_SIZE
      return (
        <div className="tk-stage">
          <h3>{isEuchre ? 'Dealer discards' : `${nameOf(state.current)} won the bid at ${state.bidAmount}`}</h3>
          {yourTurn ? (
            <>
              <p className="tk-count">
                {selected.length} of {need} chosen
              </p>
              <button
                type="button"
                className="tk-btn is-primary"
                disabled={selected.length !== need}
                onClick={() => play({ t: 'nestDiscard', cardIds: selected })}
              >
                {isEuchre ? 'Discard' : 'Bury cards'}
              </button>
            </>
          ) : null}
        </div>
      )
    }

    if (state.phase === 'trump') {
      return (
        <div className="tk-stage">
          <h3>{yourTurn ? 'Choose trump' : `${nameOf(state.current)} won the bid at ${state.bidAmount}`}</h3>
          {yourTurn ? suitButtons(SUITS) : null}
        </div>
      )
    }

    if (isRooster) {
      return (
        <div className="tk-stage">
          <h3>{state.bidAmount && state.bidderIndex != null ? `High bid: ${nameOf(state.bidderIndex)}` : 'No bids yet'}</h3>
          {state.bidAmount ? <p className="tk-big">{state.bidAmount}</p> : null}
          {yourTurn ? (
            <>
              <div className="tk-stepper">
                <button
                  type="button"
                  className="tk-btn"
                  disabled={bidPick <= minBid}
                  onClick={() => setBidPick((v) => Math.max(minBid, v - ROOSTER_BID_STEP))}
                  aria-label="Lower bid"
                >
                  −
                </button>
                <button type="button" className="tk-btn is-primary" onClick={() => play({ t: 'bid', amount: bidPick })}>
                  Bid {bidPick}
                </button>
                <button
                  type="button"
                  className="tk-btn"
                  disabled={bidPick >= ROOSTER_MAX_BID}
                  onClick={() => setBidPick((v) => Math.min(ROOSTER_MAX_BID, v + ROOSTER_BID_STEP))}
                  aria-label="Raise bid"
                >
                  +
                </button>
              </div>
              {mustBid ? null : (
                <button type="button" className="tk-btn" onClick={() => play({ t: 'passBid' })}>
                  Pass
                </button>
              )}
            </>
          ) : null}
        </div>
      )
    }

    if (isEuchre) {
      return (
        <div className="tk-stage is-euchre">
          {upCard ? (
            <div className={`tk-up${state.euchreRound === 2 ? ' is-down' : ''}`}>
              <CardView card={upCard} size="lg" />
            </div>
          ) : null}
          <div>
            <h3>{state.euchreRound === 1 ? `${nameOf(state.dealer)} dealt` : 'Name another suit'}</h3>
            {yourTurn ? (
              <>
                {state.euchreRound === 1 ? (
                  <div className="tk-choices">
                    <button type="button" className="tk-btn is-primary" onClick={() => play({ t: 'bid', amount: 1 })}>
                      Order up
                    </button>
                    <button type="button" className="tk-btn" onClick={() => play({ t: 'bid', amount: 2 })}>
                      Go alone
                    </button>
                    <button type="button" className="tk-btn" onClick={() => play({ t: 'passBid' })}>
                      Pass
                    </button>
                  </div>
                ) : (
                  <>
                    {suitButtons(SUITS.filter((s) => s !== upCard?.suit))}
                    <button type="button" className="tk-btn" onClick={() => play({ t: 'passBid' })}>
                      Pass
                    </button>
                  </>
                )}
              </>
            ) : null}
          </div>
        </div>
      )
    }

    const max = isSpades ? 13 : state.handSize
    return (
      <div className="tk-stage">
        <h3>{yourTurn ? 'How many tricks?' : 'Bidding'}</h3>
        {yourTurn ? (
          <div className="tk-numbers" style={{ '--cols': max < 4 ? max + 1 : max < 8 ? 4 : 5 } as CSSProperties}>
            {Array.from({ length: max + 1 }, (_, amount) => {
              const allowed = !isOhHell || ohHellBids.includes(amount)
              return (
                <button
                  key={amount}
                  type="button"
                  className="tk-btn"
                  disabled={!allowed}
                  title={allowed ? undefined : 'The dealer cannot make the bids add up to the hand size'}
                  onClick={() => play({ t: 'bid', amount })}
                >
                  {amount === 0 && isSpades ? 'Nil' : amount}
                </button>
              )
            })}
          </div>
        ) : null}
        {yourTurn && isOhHell && ohHellBids.length <= max ? (
          <p>As dealer, you can't make the bids total {state.handSize}.</p>
        ) : null}
      </div>
    )
  }

  const results = () => {
    const res = handResult(state, localIndex)
    const match = matchOver ? matchResult(state, localIndex) : null
    const tone = match ? (match.won ? 'good' : 'bad') : res.tone
    const canRestart = Boolean(controller?.newMatch || !controller)
    return (
      <div className="tk-over" role="dialog" aria-label={match ? 'Match result' : 'Hand result'}>
        <div className={`tk-card is-${tone}`}>
          <p className="tk-kicker">
            {match ? `${trickVariantLabel(game)} · final score` : `Hand ${state.round} result`}
          </p>
          <h2>{match ? match.headline : res.headline}</h2>
          <p className="tk-why">
            {!match ? res.detail : game === 'hearts' ? `You finished with ${you.score}. Lowest score wins.` : `Last hand: ${res.detail}`}
          </p>
          {res.rows.length ? (
            <ol className={res.rows.length > 2 ? 'is-many' : ''}>
              {res.rows.map((r) => (
                <li key={r.key} className={`${r.ours ? 'is-ours' : ''}${r.leader ? ' is-leader' : ''}`}>
                  <span className="tk-who">
                    <strong>
                      {r.name}
                      {match && r.leader ? <em>Winner</em> : null}
                    </strong>
                    <small>{r.detail}</small>
                  </span>
                  <span className={`tk-delta${r.delta === 0 ? '' : r.delta < 0 || state.config.scoreAscending ? ' is-down' : ' is-up'}`}>
                    <b>{signed(r.delta)}</b>
                    <small>this hand</small>
                  </span>
                  <span className="tk-sum">
                    <b>{plain(r.total)}</b>
                    <small>total</small>
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          {!match && state.config.playTo != null ? (
            <p className="tk-target">
              {state.config.scoreAscending
                ? `The match ends when someone reaches ${state.config.playTo}. Lowest score wins.`
                : `First to ${state.config.playTo} wins the match.`}
            </p>
          ) : null}
          <div className="tk-choices">
            {roundOver ? (
              <button
                type="button"
                className="tk-btn is-primary"
                onClick={() => {
                  playDealSfx()
                  if (controller) controller.nextHand()
                  else setFallback(dealNextTrickRound(state))
                }}
              >
                Deal next hand
              </button>
            ) : null}
            {matchOver && canRestart ? (
              <button
                type="button"
                className="tk-btn is-primary"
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
            {matchOver ? (
              <button type="button" className="tk-btn" onClick={onExit}>
                Back to menu
              </button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  const handStyle = { '--n': Math.max(2, orderedHand.length) } as CSSProperties

  return (
    <div className={`tk-root is-${game}`}>
      <header className="tk-head">
        {isPartners ? (
          teamPanel(teamOfIndex(localIndex))
        ) : (
          <div className="tk-team">
            <span>{trickVariantLabel(game)}</span>
            <b>Hand {state.round}</b>
            <small>
              {state.config.scoreAscending ? `Ends at ${state.config.playTo}, low wins` : `First to ${state.config.playTo}`}
            </small>
          </div>
        )}
        {contract}
        {isPartners ? (
          teamPanel((1 - teamOfIndex(localIndex)) as 0 | 1)
        ) : (
          <div className="tk-team">
            <span>Your score</span>
            <b>{you.score}</b>
            <small>{isOhHell ? `${state.handSize} cards each` : 'Fewer is better'}</small>
          </div>
        )}
      </header>

      <div className="tk-table">
        {state.players.map((_, i) => (i === localIndex ? null : seat(i)))}
        <div className={`tk-well${hold ? ` is-held to-${slotOf(Math.max(0, winnerIdx), localIndex, n)}` : ''}`} aria-label="Trick">
          {cardsOnTable.map((t) => {
            const idx = Math.max(0, state.players.findIndex((p) => p.seat === t.seat))
            const won = Boolean(hold && t.seat === hold.winnerSeat)
            return (
              <div key={t.card.id} className={`tk-played is-${slotOf(idx, localIndex, n)}${won ? ' is-winner' : ''}`}>
                <CardView card={t.card} size="lg" palette={palette} />
                {won ? <em>Wins</em> : null}
              </div>
            )
          })}
        </div>
        {!hold && cardsOnTable.length === 0 && (auction || state.phase === 'pass') ? stage() : null}
      </div>

      <p className={`tk-banner${bannerTone}`} role="status">
        {banner}
      </p>

      <div className="tk-hand" style={handStyle}>
        {orderedHand.map((c) => {
          const illegal = state.phase === 'play' && yourTurn && !legal.has(c.id)
          return (
            <button
              key={c.id}
              type="button"
              className={`tk-slot${selected.includes(c.id) ? ' is-selected' : ''}${illegal ? ' is-illegal' : ''}${dragOverId === c.id ? ' is-drop' : ''}`}
              aria-label={cardName(c, isRooster)}
              aria-pressed={state.phase === 'pass' || state.phase === 'nest' ? selected.includes(c.id) : undefined}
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
                size="lg"
                selected={selected.includes(c.id)}
                legal={state.phase === 'play' && yourTurn && legal.has(c.id)}
                dimmed={illegal}
                palette={palette}
              />
            </button>
          )
        })}
      </div>

      <footer className="tk-foot">
        {seat(localIndex)}
        <button type="button" className="tk-btn" onClick={sortMyHand}>
          Sort hand
        </button>
      </footer>

      {over ? results() : null}
    </div>
  )
}

function followHint(state: TrickState, rooster: boolean): string {
  const led = state.trick[0]?.card
  if (!led) return state.config.variant === 'hearts' ? "Hearts aren't broken yet. Lead another suit." : "Spades aren't broken yet. Lead another suit."
  if (rooster) {
    const trump = state.trump && state.trump !== 'J' ? ROOSTER_COLOR[state.trump] : 'trump'
    if (isRoosterBird(led) || led.suit === state.trump) return `Trump was led. Play ${trump} or the Bird.`
    return `You have to follow ${roosterColorLabel(led)}.`
  }
  const suit = state.config.variant === 'euchre' ? effectiveSuit(led, state.trump) : led.suit
  return suit === 'J' ? 'That card cannot be played now.' : `You have to follow ${SUIT_NAME[suit]}.`
}

function ledName(state: TrickState): string {
  const led = state.trick[0]!.card
  if (state.config.variant === 'rooster') {
    if (isRoosterBird(led) || led.suit === state.trump) return 'trump'
    return roosterColorLabel(led)
  }
  const suit = state.config.variant === 'euchre' ? effectiveSuit(led, state.trump) : led.suit
  return suit === 'J' ? 'suit' : SUIT_NAME[suit]
}

function tablePrompt(args: { state: TrickState; yourTurn: boolean; canPass: boolean; mustBid: boolean; mustFollow: boolean }): string {
  const { state, yourTurn, canPass, mustBid, mustFollow } = args
  const game = state.config.variant
  const who = state.players[state.current]?.name ?? 'Someone'
  if (state.phase === 'matchEnd' || state.phase === 'roundEnd') return 'Hand over'
  if (state.phase === 'pass') return canPass ? 'Choose 3 cards to pass' : 'Waiting for the other passes'
  if (state.phase === 'bid') {
    if (!yourTurn) return `${who} is bidding`
    if (game === 'spades') return 'Your bid. Nil means no tricks'
    if (game === 'ohhell') return 'Your bid. Take exactly that many'
    if (game === 'euchre') return state.euchreRound === 1 ? 'Make this suit trump?' : 'Name trump, or pass'
    if (mustBid) return 'Everyone passed, so you must bid'
    return state.bidAmount ? `Your bid. Beat ${state.bidAmount} or pass` : 'Your bid, or pass'
  }
  if (state.phase === 'nest') {
    if (!yourTurn) return game === 'euchre' ? `${who} is discarding` : `${who} is burying cards`
    return game === 'euchre' ? 'Choose 1 card to discard' : `Choose ${ROOSTER_NEST_SIZE} cards to bury`
  }
  if (state.phase === 'trump') return yourTurn ? 'Pick the trump color' : `${who} is naming trump`
  const lead = state.trick.length === 0
  if (!yourTurn) return lead ? `${who} leads` : `${who} is playing`
  if (lead) return mustFollow ? 'Your lead. Play a lit card' : 'Your lead. Play any card'
  return mustFollow ? `Your turn. Follow ${ledName(state)}` : 'Your turn. Play any card'
}
