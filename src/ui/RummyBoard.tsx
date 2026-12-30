import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { isRedSuit, type Card } from '../core/cards'
import { classifyMeld, layoffTargets, orderMeldCards, usableDiscards } from '../core/rummy/melds'
import { bestPartition, canKnockWithDiscard } from '../core/rummy/partition'
import type { RummyMove, RummyState, RummyVariant } from '../core/rummy/types'
import { handDeadwood } from '../core/rummy/score'
import { isGinStyle } from '../core/rummy/variants'
import { CardView } from './CardView'
import { cardLabel, meldLabel, rummyEvents, sortByRank, sortBySuit, turnSummary, type RummyEvent } from './rummyEvents'
import { MELD_STEP, fitMelds } from './rummyFit'
import { startRummySolo, type RummyLocalSession } from './rummyLocalSession'
import { rummyHandResult, rummyMatchResult, tablePoints } from './rummyResults'
import { playDealSfx, playSfx, playYourTurnBell, type SfxId } from './sfx'
import { plain, signed } from './trickResults'
import '../styles/trick.css'
import '../styles/rummy.css'

export type RummyBoardController = {
  state: RummyState
  localIndex: number
  aiThinking?: boolean
  submit: (move: RummyMove) => { ok: true } | { ok: false; error: string }
  nextHand: () => void
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: RummyVariant
  onExit: () => void
  /** When set, board is driven by solo/MP session. */
  controller?: RummyBoardController | null
  /** Solo fallback when no controller: total seats 2–4. */
  playerCount?: number
}

type SortMode = 'suit' | 'rank' | 'melds' | 'mine'

/** How long the winning play stays on the table before the result card. */
const RESULT_HOLD_MS = 1700

const TITLE: Record<RummyVariant, string> = {
  standard: 'Standard Rummy',
  gin: 'Gin Rummy',
  oklahoma: 'Oklahoma Gin',
  rummy500: 'Rummy 500',
  kalooki: 'Kalooki',
}

const EVENT_SFX: Record<RummyEvent['kind'], SfxId> = {
  draw: 'draw',
  take: 'take-pile',
  meld: 'meld',
  layoff: 'meld',
  discard: 'discard',
  knock: 'go-out',
  out: 'go-out',
}

function eventLine(e: RummyEvent, name: string, mine: boolean): string {
  if (!mine) return `${name} ${e.text}`
  return `You ${e.text.replace(/^has /, 'have ').replace(/^knocks /, 'knock ')}`
}

function useSize(): [(el: HTMLElement | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const watcher = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    watcher.current?.disconnect()
    watcher.current = null
    if (!el) return
    const read = () => {
      const s = getComputedStyle(el)
      const w = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
      const h = el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    read()
    watcher.current = new ResizeObserver(read)
    watcher.current.observe(el)
  }, [])
  return [ref, size]
}

function Chips({ cards, meld }: { cards: Card[]; meld?: boolean }) {
  return (
    <span className={`rm-group${meld ? ' is-meld' : ''}`}>
      {cards.map((c) => (
        <i key={c.id} className={`rm-chip${isRedSuit(c.suit) ? ' is-red' : ''}`} style={{ fontStyle: 'normal' }}>
          {cardLabel(c)}
        </i>
      ))}
    </span>
  )
}

export function RummyBoard({ yourName, variant, onExit, controller, playerCount = 2 }: Props) {
  const [, setTick] = useState(0)
  const [solo, setSolo] = useState<RummyLocalSession | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [pick, setPick] = useState<number | null>(null)
  const [err, setErr] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>(isGinStyle(variant) ? 'melds' : 'suit')
  const [handOrder, setHandOrder] = useState<string[]>([])
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [flash, setFlash] = useState<RummyEvent | null>(null)
  const [turns, setTurns] = useState<Record<number, RummyEvent[]>>({})
  const [drawn, setDrawn] = useState<string[]>([])
  const [resultsOpen, setResultsOpen] = useState(false)
  const dragFromId = useRef<string | null>(null)
  const dragged = useRef(false)
  const prevState = useRef<RummyState | null>(null)
  const belled = useRef('')
  const [rootRef, rootSize] = useSize()
  const [feltRef, feltSize] = useSize()
  const [meldRef, meldSize] = useSize()

  useEffect(() => {
    if (controller) return
    const session = startRummySolo(yourName, playerCount, variant)
    setSolo(session)
    return () => {
      session.destroy()
      setSolo(null)
    }
  }, [Boolean(controller), yourName, variant, playerCount]) // eslint-disable-line react-hooks/exhaustive-deps

  const ctrl: RummyBoardController | null = controller ?? solo
  useEffect(() => {
    if (!ctrl?.onChange) return
    return ctrl.onChange(() => setTick((t) => t + 1))
  }, [ctrl])

  const state = ctrl?.state ?? null
  const localIndex = ctrl?.localIndex ?? 0
  const you = state?.players[localIndex]
  const game = state?.config.variant ?? variant
  const gin = isGinStyle(game)
  const deep = Boolean(state?.config.deepDiscard)
  const over = state?.phase === 'roundEnd' || state?.phase === 'matchEnd'
  const yourTurn = Boolean(state && you && !over && state.current === localIndex)
  const drawing = yourTurn && !state!.drew
  const acting = yourTurn && state!.drew

  // Work out what just happened from the change in the table
  useLayoutEffect(() => {
    if (!state) return
    const prev = prevState.current
    if (prev === state) return
    prevState.current = state
    setErr('')
    setPick(null)
    const held = new Set(state.players[localIndex]?.hand.map((c) => c.id))
    setSelected((ids) => ids.filter((id) => held.has(id)))
    if (!prev || prev.round !== state.round || (state.round === 1 && prev.phase === 'matchEnd')) {
      setFlash(null)
      setTurns({})
      setDrawn([])
      return
    }
    const events = rummyEvents(prev, state)
    if (!events.length) return
    const last = events[events.length - 1]!
    setFlash(last)
    playSfx(EVENT_SFX[last.kind])
    const fresh = events[0]!.kind === 'draw' || events[0]!.kind === 'take'
    setTurns((t) => ({
      ...t,
      [last.player]: [...(fresh ? [] : (t[last.player] ?? [])), ...events],
    }))
    if (last.player !== localIndex || state.current !== localIndex) setDrawn([])
    else if (fresh) {
      const before = new Set(prev.players[localIndex]!.hand.map((c) => c.id))
      setDrawn(state.players[localIndex]!.hand.filter((c) => !before.has(c.id)).map((c) => c.id))
    }
  }, [state, localIndex])

  // Let the last play be seen before the result covers it
  const watchedPlay = useRef(false)
  useLayoutEffect(() => {
    if (!over) {
      watchedPlay.current = Boolean(state)
      setResultsOpen(false)
      return
    }
    const t = window.setTimeout(
      () => {
        setResultsOpen(true)
        playSfx('round-end')
      },
      watchedPlay.current ? RESULT_HOLD_MS : 0,
    )
    return () => window.clearTimeout(t)
  }, [over, Boolean(state)]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!err) return
    const t = window.setTimeout(() => setErr(''), 2600)
    return () => window.clearTimeout(t)
  }, [err])

  useEffect(() => {
    if (!drawing || !state) return
    const key = `${state.round}:${state.log.length}`
    if (belled.current === key) return
    belled.current = key
    playYourTurnBell()
  }, [drawing, state])

  // Hand order: keep it sorted between turns, but leave a new card at the end while you decide
  const handCards = useMemo(() => {
    if (!you) return []
    return gin && over ? [...you.melds.flatMap((m) => m.cards), ...you.hand] : you.hand
  }, [you, gin, over])
  const config = state?.config
  useLayoutEffect(() => {
    setHandOrder((prev) => {
      const ids = handCards.map((c) => c.id)
      if (acting || sortMode === 'mine') {
        const live = new Set(ids)
        const kept = prev.filter((id) => live.has(id))
        const have = new Set(kept)
        return [...kept, ...ids.filter((id) => !have.has(id))]
      }
      return sortHand(handCards, sortMode, config).map((c) => c.id)
    })
  }, [handCards, acting, sortMode, config])

  const hand = useMemo(() => {
    const byId = new Map(handCards.map((c) => [c.id, c]))
    return handOrder.map((id) => byId.get(id)).filter((c): c is Card => Boolean(c))
  }, [handOrder, handCards])

  const picked = useMemo(() => (you ? you.hand.filter((c) => selected.includes(c.id)) : []), [you, selected])
  const only = picked.length === 1 ? picked[0]! : null
  const must = state?.mustUseCardId ? you?.hand.find((c) => c.id === state.mustUseCardId) : undefined

  const lit = useMemo(() => (state && drawing && deep ? usableDiscards(state) : []), [state, drawing, deep])
  const targets = useMemo(
    () => (state && acting && !gin && picked.length ? layoffTargets(state.players, picked, state.config) : []),
    [state, acting, gin, picked],
  )
  const kind = state && acting && !gin && picked.length >= 3 ? classifyMeld(picked, state.config) : null
  const includesMust = !must || selected.includes(must.id)

  const knocks = useMemo(() => {
    if (!state || !you || !gin || !acting) return []
    return you.hand.filter((c) => canKnockWithDiscard(you.hand, c.id, state.config).ok)
  }, [state, you, gin, acting])
  const knock = state && you && gin && acting && only ? canKnockWithDiscard(you.hand, only.id, state.config) : null

  // Gin: what the hand is worth, assuming the selected card is thrown
  const split = useMemo(() => {
    if (!state || !you || !gin || over) return null
    const kept = acting && only ? you.hand.filter((c) => c.id !== only.id) : you.hand
    return bestPartition(kept, state.config)
  }, [state, you, gin, over, acting, only])
  const melded = new Set(split?.melds.flatMap((m) => m.cards.map((c) => c.id)) ?? [])

  if (!state || !you || !ctrl) {
    return (
      <div className="tk-root rm-root">
        <p className="tk-banner">Dealing…</p>
      </div>
    )
  }

  const play = (move: RummyMove) => {
    const res = ctrl.submit(move)
    if (!res.ok) setErr(res.error)
    else {
      setErr('')
      setSelected([])
      setPick(null)
    }
  }

  const n = state.players.length
  const topDiscard = state.discard[state.discard.length - 1]
  const onlyJokers = you.hand.every((c) => c.rank === 'JOKER')
  const jokerStuck = game === 'kalooki' && only?.rank === 'JOKER' && !onlyJokers
  const canDiscard = Boolean(acting && only && !must && !jokerStuck)
  const canMeld = Boolean(kind && includesMust)
  const canLay = targets.length > 0 && includesMust
  const takeCount = pick == null ? 0 : state.discard.length - pick

  const tapFan = (i: number) => {
    if (!drawing) return
    if (!lit[i]) {
      setPick(null)
      setErr(`You can't use the ${cardLabel(state.discard[i]!)} this turn`)
      return
    }
    // Taking a stack is hard to undo, so ask for a second tap
    if (i === state.discard.length - 1 || pick === i) play({ t: 'takeDiscardDeep', fromIndex: i })
    else {
      setErr('')
      setPick(i)
    }
  }

  const tapDiscard = () => {
    if (drawing && topDiscard) play({ t: 'takeDiscard' })
    else if (canDiscard) play({ t: 'discard', cardId: only!.id })
  }

  const layOff = (seat: number, meldId: string) =>
    play({ t: 'layoff', meldOwnerSeat: seat, meldId, cardIds: selected })

  const toggle = (id: string) => {
    if (dragged.current) {
      dragged.current = false
      return
    }
    if (over) return
    setErr('')
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : gin ? [id] : [...prev, id]))
  }

  const moveCard = (fromId: string, toId: string) => {
    if (fromId === toId) return
    setSortMode('mine')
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

  const nextSort: SortMode = gin ? (sortMode === 'melds' ? 'suit' : 'melds') : sortMode === 'suit' ? 'rank' : 'suit'
  const applySort = () => {
    setSortMode(nextSort)
    setHandOrder(sortHand(handCards, nextSort, state.config).map((c) => c.id))
  }

  const currentName = state.players[state.current]?.name ?? 'Someone'
  const prompt = (): string => {
    if (over) {
      if (flash && (flash.kind === 'out' || flash.kind === 'knock')) {
        return eventLine(flash, state.players[flash.player]!.name, flash.player === localIndex)
      }
      return 'The stock ran out'
    }
    if (!yourTurn) {
      // Keep the last player's discard readable while the next one thinks; the gold tile shows whose turn it is
      return flash && flash.player !== localIndex
        ? eventLine(flash, state.players[flash.player]!.name, false)
        : `${currentName}'s turn`
    }
    if (drawing) {
      if (deep) {
        if (pick != null) return `Take ${takeCount} cards. You must use the ${cardLabel(state.discard[pick]!)}`
        return lit.some(Boolean) ? 'Your turn. Draw, or take from a lit discard' : 'Your turn. Draw from the stock'
      }
      return topDiscard ? `Your turn. Draw, or take the ${cardLabel(topDiscard)}` : 'Your turn. Draw from the stock'
    }
    if (gin) {
      if (knock?.ok) return knock.gin ? 'That gives you gin!' : `Knock with ${knock.partition.points}, or discard and play on`
      if (only) return `Discard the ${cardLabel(only)} to end your turn`
      return knocks.length ? 'You can knock. Choose a card to discard' : 'Choose a card to discard'
    }
    if (must && !includesMust) return `Meld or lay off the ${cardLabel(must)} you took`
    if (canMeld) return `Meld ${meldLabel(kind!, picked)}`
    if (canLay) return targets.length > 1 ? 'Tap a green meld to lay off' : 'Lay off on the green meld'
    if (jokerStuck) return "Jokers can't be discarded"
    if (picked.length >= 3) return "Those cards aren't a set or a run"
    if (picked.length === 2 || (must && picked.length)) return 'Add cards to make a set or a run'
    if (only) return you.hand.length === 1 ? `Discard the ${cardLabel(only)} to go out` : `Discard the ${cardLabel(only)} to end your turn`
    return you.hand.length === 1 ? 'Discard your last card to go out' : 'Meld, lay off, or choose a card to discard'
  }
  const wonHand = over && flash && (flash.kind === 'out' || flash.kind === 'knock')
  const tone = err
    ? ' is-error'
    : wonHand
      ? flash.player === localIndex
        ? ' is-ours'
        : ' is-theirs'
      : over
        ? ' is-even'
        : yourTurn
          ? ' is-turn'
          : ''

  const fresh = new Set(flash && !over && flash.player !== localIndex ? flash.cards.map((c) => c.id) : [])

  const stockPile = (
    <button
      type="button"
      className={`rm-pile${drawing ? ' is-open' : ''}`}
      disabled={!drawing}
      onClick={() => play({ t: 'drawStock' })}
      aria-label={`Stock, ${state.stock.length} cards`}
    >
      <span className="rm-label">
        Stock <b>{state.stock.length}</b>
      </span>
      <CardView facedown size="lg" />
    </button>
  )

  const discardPile = (
    <button
      type="button"
      className={`rm-pile${(drawing && topDiscard) || canDiscard ? ' is-open' : ''}`}
      disabled={!((drawing && topDiscard) || canDiscard)}
      onClick={tapDiscard}
      aria-label={topDiscard ? `Discard pile, ${cardLabel(topDiscard)} on top` : 'Discard pile, empty'}
    >
      <span className="rm-label">Discard</span>
      {topDiscard ? (
        <span key={topDiscard.id} className="rm-top">
          <CardView card={topDiscard} size="lg" />
        </span>
      ) : (
        <span className="rm-empty">Empty</span>
      )}
    </button>
  )

  const fan = (
    <div className="rm-fan">
      <span className="rm-label">
        Discards <b>{state.discard.length}</b>
        {drawing && lit.some(Boolean) ? ' · taking one takes every card to its right' : ''}
      </span>
      <div className="rm-fan-row" style={{ '--n': Math.max(2, state.discard.length) } as CSSProperties}>
        {state.discard.length ? (
          state.discard.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={`rm-fan-card${drawing ? (lit[i] ? ' is-open' : ' is-off') : ''}${pick != null && i >= pick ? ' is-taking' : ''}`}
              disabled={!drawing}
              onClick={() => tapFan(i)}
              aria-label={`Discard ${cardLabel(c)}`}
            >
              <CardView card={c} size="lg" />
            </button>
          ))
        ) : (
          <span className="rm-empty">Empty</span>
        )}
      </div>
    </div>
  )

  const order = state.players.map((_, i) => (localIndex + i) % n)
  const melds = order.flatMap((i) => state.players[i]!.melds.map((m) => ({ m, i, owner: state.players[i]! })))
  const u = Math.min(rootSize.w, rootSize.h) / 100
  const packed = deep && melds.length > 6
  const caption = Math.max(u, 7) * (packed ? 2.4 : 2.7)
  const gap = u * (packed ? 0.8 : 1.3)
  const pad = u * 0.6
  const meldCard = fitMelds(
    melds.map(({ m }) => m.cards.length),
    meldSize,
    { max: 13 * u, min: 24, caption, gap, pad },
  )

  const meldArea = (
    <div
      ref={meldRef}
      className="rm-melds"
      style={
        {
          '--cw': `${meldCard}px`,
          '--cap': `${caption}px`,
          '--gap': `${gap}px`,
          '--pad': `${pad}px`,
          '--step': MELD_STEP,
        } as CSSProperties
      }
    >
      {melds.length === 0 ? (
        <p className="rm-none">
          <strong>No melds yet</strong>
          <span>Three or more of a kind, or a run in one suit</span>
        </p>
      ) : (
        melds.map(({ m, i, owner }) => {
          const target = canLay && targets.some((t) => t.seat === owner.seat && t.meldId === m.id)
          return (
            <button
              key={`${owner.id}-${m.id}`}
              type="button"
              className={`rm-meld${target ? ' is-target' : ''}${i === localIndex ? ' is-yours' : ''}`}
              style={{ '--n': m.cards.length } as CSSProperties}
              disabled={!target}
              onClick={() => layOff(owner.seat, m.id)}
              aria-label={`${i === localIndex ? 'Your' : `${owner.name}'s`} ${m.kind}: ${m.cards.map(cardLabel).join(' ')}`}
            >
              <small>{target ? 'Lay off' : i === localIndex ? 'You' : owner.name}</small>
              <span className="rm-row">
                {orderMeldCards(m.kind, m.cards).map((c) => (
                  <CardView key={c.id} card={c} size="lg" legal={fresh.has(c.id)} />
                ))}
              </span>
            </button>
          )
        })
      )}
    </div>
  )

  const opponent = state.players.find((_, i) => i !== localIndex)!
  const limit = state.config.knockMax ?? 10
  const ginTable = (
    <>
      <div className="rm-backs">
        <span className="rm-row">
          {(over ? [...opponent.melds.flatMap((m) => m.cards), ...opponent.hand] : opponent.hand).map((c) => (
            <CardView key={c.id} facedown size="lg" />
          ))}
        </span>
      </div>
      <div className="rm-gin">
        <div className="rm-info">
          <span>{limit === 0 ? 'This hand' : 'Knock at'}</span>
          <b>{limit === 0 ? 'Gin' : limit}</b>
          <small>{limit === 0 ? 'only, no knocking' : 'or less'}</small>
          {state.scoreMultThisHand > 1 ? <em>Double score</em> : null}
        </div>
        {stockPile}
        {discardPile}
        <div className={`rm-info${split && split.points <= limit ? ' is-ready' : ''}`}>
          <span>Your deadwood</span>
          <b>{split?.points ?? handDeadwood(you.hand, state.config)}</b>
          <small>{acting ? (only ? `without the ${cardLabel(only)}` : 'before you discard') : 'cards not in a meld'}</small>
        </div>
      </div>
    </>
  )

  const goal =
    state.config.handsPerMatch != null
      ? 'Lowest score wins'
      : state.config.scoreAscending
        ? `Ends at ${state.config.playTo}, lowest score wins`
        : `First to ${state.config.playTo} wins`

  const dock = () => {
    const sortLabel = { suit: 'Sort by suit', rank: 'Sort by rank', melds: 'Group melds', mine: '' }[nextSort]
    const sort = (
      <button type="button" className="tk-btn rm-sort" onClick={applySort}>
        {sortLabel}
      </button>
    )
    if (drawing) {
      return (
        <>
          {sort}
          {pick != null ? (
            <button type="button" className="tk-btn is-primary" onClick={() => tapFan(pick)}>
              Take {takeCount} cards
            </button>
          ) : !deep ? (
            <button type="button" className="tk-btn" disabled={!topDiscard} onClick={tapDiscard}>
              {topDiscard ? `Take ${cardLabel(topDiscard)}` : 'No discard'}
            </button>
          ) : null}
          <button type="button" className={`tk-btn${pick == null ? ' is-primary' : ''}`} onClick={() => play({ t: 'drawStock' })}>
            Draw a card
          </button>
        </>
      )
    }
    const discardBtn = (primary: boolean) => (
      <button
        type="button"
        className={`tk-btn${primary && canDiscard ? ' is-primary' : ''}`}
        disabled={!canDiscard}
        onClick={() => play({ t: 'discard', cardId: only!.id })}
      >
        {canDiscard ? `Discard ${cardLabel(only!)}` : 'Discard'}
      </button>
    )
    if (gin) {
      return (
        <>
          {sort}
          <button
            type="button"
            className={`tk-btn${knock?.ok ? ' is-primary' : ''}`}
            disabled={!knock?.ok}
            onClick={() => play({ t: 'knock', cardId: only!.id })}
          >
            {knock?.ok ? (knock.gin ? 'Gin!' : `Knock with ${knock.partition.points}`) : limit === 0 ? 'Gin' : 'Knock'}
          </button>
          {discardBtn(!knock?.ok)}
        </>
      )
    }
    return (
      <>
        {sort}
        <button
          type="button"
          className={`tk-btn${canMeld ? ' is-primary' : ''}`}
          disabled={!canMeld}
          onClick={() => play({ t: 'meld', cardIds: selected })}
        >
          {canMeld ? `Meld ${kind}` : 'Meld'}
        </button>
        <button
          type="button"
          className={`tk-btn${canLay && !canMeld && targets.length === 1 ? ' is-primary' : ''}`}
          disabled={!canLay || targets.length > 1}
          onClick={() => layOff(targets[0]!.seat, targets[0]!.meldId)}
        >
          {canLay && only ? `Lay off ${cardLabel(only)}` : 'Lay off'}
        </button>
        {discardBtn(!canLay)}
      </>
    )
  }

  const results = () => {
    const res = rummyHandResult(state, localIndex)
    const match = state.phase === 'matchEnd' ? rummyMatchResult(state, localIndex) : null
    const good = match ? (match.won ? 'good' : 'bad') : res.tone
    const cap = state.config.handsPerMatch
    return (
      <div className="tk-over" role="dialog" aria-label={match ? 'Match result' : 'Hand result'}>
        <div className={`tk-card is-${good}`}>
          <p className="tk-kicker">
            {match ? `${TITLE[game]} · final score` : `Hand ${state.round}${cap ? ` of ${cap}` : ''} result`}
          </p>
          <h2>{match ? match.headline : res.headline}</h2>
          <p className="tk-why">{match ? match.detail : res.detail}</p>
          <ol className={res.rows.length > 2 ? 'is-many' : ''}>
            {res.rows.map((r) => (
              <li key={r.key} className={r.ours ? 'is-ours' : ''}>
                <span className="tk-who">
                  <strong>
                    {r.name}
                    {match && r.key === state.winnerId ? <em>Winner</em> : null}
                  </strong>
                  <small>{r.detail}</small>
                </span>
                <span
                  className={`tk-delta${r.delta === 0 ? '' : r.delta < 0 || state.config.scoreAscending ? ' is-down' : ' is-up'}`}
                >
                  <b>{signed(r.delta)}</b>
                  <small>this hand</small>
                </span>
                <span className="tk-sum">
                  <b>{plain(r.total)}</b>
                  <small>total</small>
                </span>
                {r.left.length || r.melds.length ? (
                  <span className="rm-chips">
                    {r.melds.map((m) => (
                      <Chips key={m.id} cards={m.cards} meld />
                    ))}
                    {r.left.length ? <Chips cards={sortBySuit(r.left)} /> : null}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          {match ? null : (
            <p className="tk-target">
              {cap
                ? `${cap - state.round} ${cap - state.round === 1 ? 'hand' : 'hands'} to go. Lowest total wins.`
                : state.config.scoreAscending
                  ? `The match ends when someone reaches ${state.config.playTo}. Lowest score wins.`
                  : `First to ${state.config.playTo} wins the match.`}
            </p>
          )}
          <div className="tk-choices">
            {match ? (
              <>
                {ctrl.newMatch ? (
                  <button
                    type="button"
                    className="tk-btn is-primary"
                    onClick={() => {
                      playDealSfx()
                      ctrl.newMatch!()
                    }}
                  >
                    New match
                  </button>
                ) : null}
                <button type="button" className={`tk-btn${ctrl.newMatch ? '' : ' is-primary'}`} onClick={onExit}>
                  Back to menu
                </button>
              </>
            ) : (
              <button
                type="button"
                className="tk-btn is-primary"
                onClick={() => {
                  playDealSfx()
                  ctrl.nextHand()
                }}
              >
                Deal next hand
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div ref={rootRef} className={`tk-root rm-root is-${game}`}>
      <header className={`rm-players${n > 2 ? ' is-crowded' : ''}`} style={{ '--n': n } as CSSProperties}>
        {order.map((i) => {
          const p = state.players[i]!
          const turn = !over && state.current === i
          const held = p.hand.length + (gin ? p.melds.reduce((sum, m) => sum + m.cards.length, 0) : 0)
          return (
            <div key={p.id} className={`rm-player${turn ? ' is-turn' : ''}${i === localIndex ? ' is-you' : ''}`}>
              <strong>{i === localIndex ? 'You' : p.name}</strong>
              <b>{plain(p.score)}</b>
              <small>
                {held} {held === 1 ? 'card' : 'cards'}
                {state.config.meldScoring && !over ? ` · ${tablePoints(state, i)} melded` : ''}
              </small>
              <p>{turns[i]?.length ? turnSummary(turns[i]!) : turn ? 'To play' : '\u00a0'}</p>
            </div>
          )
        })}
      </header>

      <div className="rm-facts">
        <span>
          <b>{TITLE[game]}</b> · Hand {state.round}
          {state.config.handsPerMatch ? ` of ${state.config.handsPerMatch}` : ''}
        </span>
        <span>{goal}</span>
      </div>

      <div
        ref={feltRef}
        className={`rm-felt is-${gin ? 'gin' : deep ? 'fan' : 'side'}${packed ? ' is-packed' : ''}`}
        style={{ '--fh': `${feltSize.h}px` } as CSSProperties}
      >
        {gin ? (
          ginTable
        ) : (
          <>
            <div className="rm-piles">
              {stockPile}
              {deep ? fan : discardPile}
            </div>
            {meldArea}
          </>
        )}
      </div>

      <p className={`tk-banner${tone}`} role="status">
        <strong>{err || prompt()}</strong>
      </p>

      <div
        className={`tk-hand rm-hand${hand.length > 13 ? ' is-tight' : hand.length > 7 ? ' is-snug' : ''}`}
        style={{ '--n': Math.max(2, hand.length) } as CSSProperties}
      >
        {hand.map((c) => {
          const isMust = c.id === must?.id
          const isNew = acting && drawn.includes(c.id)
          return (
            <button
              key={c.id}
              type="button"
              className={`tk-slot${selected.includes(c.id) ? ' is-selected' : ''}${isMust ? ' is-must' : ''}${
                melded.has(c.id) ? ' is-melded' : ''
              }${dragOverId === c.id ? ' is-drop' : ''}`}
              aria-label={`${cardLabel(c)}${melded.has(c.id) ? ', in a meld' : ''}`}
              aria-pressed={selected.includes(c.id)}
              draggable
              onDragStart={(e) => {
                dragFromId.current = c.id
                dragged.current = false
                e.dataTransfer.setData('text/plain', c.id)
                e.dataTransfer.effectAllowed = 'move'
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
                if (from) moveCard(from, c.id)
              }}
              onClick={() => toggle(c.id)}
            >
              {isMust ? <em>Use</em> : isNew ? <em>New</em> : null}
              <CardView card={c} size="lg" selected={selected.includes(c.id)} />
            </button>
          )
        })}
      </div>

      <footer className="rm-dock">{dock()}</footer>

      {over && resultsOpen ? results() : null}
    </div>
  )
}

function sortHand(cards: Card[], mode: SortMode, config?: RummyState['config']): Card[] {
  if (mode === 'rank') return sortByRank(cards)
  if (mode === 'melds' && config) {
    const part = bestPartition(cards, config)
    return [...part.melds.flatMap((m) => orderMeldCards(m.kind, m.cards)), ...sortByRank(part.deadwood)]
  }
  return sortBySuit(cards)
}
