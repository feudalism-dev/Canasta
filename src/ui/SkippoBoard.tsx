import { useEffect, useMemo, useRef, useState } from 'react'
import { pumpSkippoBots } from '../ai/skippoBot'
import { cardLabel, sortSkippoHand } from '../core/skippo/deck'
import { applySkippoMove, legalJumpIns, legalPlays, type LegalPlay } from '../core/skippo/rules'
import { createSkippoMatch, dealNextSkippoRound, stockTop } from '../core/skippo/state'
import type { SkippoCard, SkippoMove, SkippoSource, SkippoState, SkippoVariant } from '../core/skippo/types'
import { partnerIndex, skippoTip, skippoVariantLabel } from '../core/skippo/variants'
import {
  CardSlot,
  HandSlot,
  Loading,
  RecentLog,
  ResultPanel,
  Seat,
  TableCard,
  TableHeader,
  TurnBanner,
  type CardTone,
} from './ParlorTable'
import { seatName } from './parlorTableText'

export type SkippoBoardController = {
  state: SkippoState
  localIndex: number
  aiThinking?: boolean
  submit: (move: SkippoMove) => { ok: true } | { ok: false; error: string }
  nextHand: () => void
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: SkippoVariant
  playerCount?: number
  onExit: () => void
  controller?: SkippoBoardController | null
}

type Index = 0 | 1 | 2 | 3

function toneOf(card: SkippoCard): CardTone {
  if (card.rank == null) return 'wild'
  if (card.rank <= 4) return 'B'
  if (card.rank <= 8) return 'G'
  return 'R'
}

function cardName(card: SkippoCard): string {
  return card.rank == null ? 'Skippo wild' : String(card.rank)
}

function SkippoCardFace({
  card,
  size = 'md',
  legal,
  dimmed,
  selected,
  badge,
  onClick,
  title,
}: {
  card: SkippoCard
  size?: 'sm' | 'md' | 'lg'
  legal?: boolean
  dimmed?: boolean
  selected?: boolean
  badge?: string
  onClick?: () => void
  title?: string
}) {
  const wild = card.rank == null
  return (
    <TableCard
      tone={toneOf(card)}
      label={wild ? (size === 'sm' ? 'S' : 'Skippo') : cardLabel(card)}
      corner={cardLabel(card)}
      size={size}
      legal={legal}
      dim={dimmed}
      selected={selected}
      badge={badge}
      aria={title || cardName(card)}
      onClick={onClick}
      plain
    />
  )
}

export function SkippoBoard({ yourName, variant, playerCount = 4, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<SkippoState | null>(null)
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [selected, setSelected] = useState<{
    source: SkippoSource
    cardId: string
    discardIndex?: Index
  } | null>(null)
  const [discardMode, setDiscardMode] = useState(false)
  const fallbackRef = useRef(fallback)
  fallbackRef.current = fallback
  const pumpGen = useRef(0)

  useEffect(() => {
    if (!controller?.onChange) return
    return controller.onChange(() => setTick((t) => t + 1))
  }, [controller])

  useEffect(() => {
    if (controller) {
      setFallback(null)
      return
    }
    const names = [yourName || 'You', 'Computer 1', 'Computer 2', 'Computer 3'].slice(0, playerCount)
    const computers = names.map((_, i) => i > 0)
    let cancelled = false
    const gen = ++pumpGen.current
    let cur = createSkippoMatch(names, computers, variant)
    setFallback(cur)
    fallbackRef.current = cur
    void (async () => {
      setAiThinking(true)
      cur = await pumpSkippoBots(cur, {
        isCancelled: () => cancelled || gen !== pumpGen.current,
        onThinking: setAiThinking,
        onStep: (next) => {
          cur = next
          fallbackRef.current = next
          if (!cancelled && gen === pumpGen.current) setFallback(next)
        },
        getState: () => fallbackRef.current ?? cur,
      })
      if (!cancelled && gen === pumpGen.current) {
        setFallback(cur)
        setAiThinking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [controller, yourName, variant, playerCount])

  void tick
  const state = controller?.state ?? fallback
  const localIndex = controller?.localIndex ?? 0
  const thinking = controller?.aiThinking ?? aiThinking
  const you = state?.players[localIndex]
  const roundOver = state?.phase === 'roundEnd'
  const matchOver = state?.phase === 'matchEnd'
  const yourTurn = state != null && state.current === localIndex && state.phase === 'play'
  const actingName = state?.players[state.current]?.name ?? 'Someone'
  const jumpMode = state != null && state.config.jumpIn && state.phase === 'play' && !yourTurn

  const legal = useMemo(
    () =>
      state && yourTurn
        ? legalPlays(state, localIndex)
        : state && jumpMode
          ? legalJumpIns(state, localIndex)
          : [],
    [state, yourTurn, jumpMode, localIndex, tick],
  )

  const resumeFallback = (next: SkippoState) => {
    setFallback(next)
    fallbackRef.current = next
    const gen = ++pumpGen.current
    void pumpSkippoBots(next, {
      isCancelled: () => gen !== pumpGen.current,
      onThinking: (on) => {
        if (gen === pumpGen.current) setAiThinking(on)
      },
      onStep: (step) => {
        if (gen !== pumpGen.current) return
        fallbackRef.current = step
        setFallback(step)
      },
      getState: () => fallbackRef.current ?? next,
    }).then((done) => {
      if (gen === pumpGen.current) setFallback(done)
    })
  }

  const play = (move: SkippoMove) => {
    setErr('')
    setSelected(null)
    setDiscardMode(false)
    if (controller) {
      const res = controller.submit(move)
      if (!res.ok) setErr(res.error)
      return
    }
    const cur = fallbackRef.current
    if (!cur) return
    const res = applySkippoMove(cur, move)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    resumeFallback(res.state)
  }

  if (!state || !you) return <Loading text="Dealing…" onExit={onExit} />

  const over = roundOver || matchOver
  const ranked = [...state.players].sort((a, b) => b.score - a.score)
  const leaderId =
    ranked[0]!.score > 0 && (!ranked[1] || ranked[1].score < ranked[0]!.score) ? ranked[0]!.id : null
  const handScoreById = new Map((state.lastHandScores ?? []).map((l) => [l.playerId, l]))
  const playTo = state.config.playTo
  const orderedHand = sortSkippoHand(you.hand)
  const myStockTop = stockTop(you)
  const winnerIdx = state.players.findIndex((p) => p.id === state.winnerId)
  const winner = state.players[winnerIdx]
  const winnerPartner = state.config.partners && winnerIdx >= 0 ? partnerIndex(state, winnerIdx) : null
  const myPartner = state.config.partners ? partnerIndex(state, localIndex) : null

  const playsFor = (source: LegalPlay['source'], cardId: string, discardIndex?: number) =>
    legal.filter(
      (p) =>
        p.source === source &&
        p.card.id === cardId &&
        (discardIndex == null || p.discardIndex === discardIndex),
    )

  const moveKind = jumpMode ? ('jumpIn' as const) : ('play' as const)
  const canJump = jumpMode && legal.length > 0
  const canInteract = yourTurn || canJump
  const discarding = yourTurn && discardMode

  const submitPlay = (source: SkippoSource, cardId: string, builder: Index, discardIndex?: Index) =>
    play({
      t: moveKind,
      source,
      builder,
      cardId: source === 'hand' || moveKind === 'jumpIn' ? cardId : undefined,
      discardIndex,
    })

  const onSelectCard = (source: SkippoSource, cardId: string, discardIndex?: Index) => {
    if (!canInteract) return
    if (selected?.cardId === cardId) {
      setSelected(null)
      return
    }
    if (discarding && source === 'hand') {
      setSelected({ source, cardId })
      return
    }
    const opts = playsFor(source, cardId, discardIndex)
    if (!opts.length) {
      if (source === 'hand' && yourTurn) setSelected({ source, cardId })
      return
    }
    const needs = new Set(opts.map((p) => state.builders[p.builder]!.next))
    if (needs.size === 1) {
      const p = opts[0]!
      submitPlay(p.source, p.card.id, p.builder, p.discardIndex)
      return
    }
    setSelected({ source, cardId, discardIndex })
  }

  const sel = canInteract ? selected : null
  const builderTargets =
    sel && !discarding ? playsFor(sel.source, sel.cardId, sel.discardIndex).map((p) => p.builder) : []
  const selHand = sel?.source === 'hand' ? you.hand.find((c) => c.id === sel.cardId) : undefined
  const canDiscardSel = yourTurn && selHand != null && (discarding || builderTargets.length === 0)

  const newMatch = controller
    ? controller.newMatch
    : () =>
        resumeFallback(
          createSkippoMatch(
            state.players.map((p) => p.name),
            state.players.map((p) => p.isComputer),
            state.config.variant,
          ),
        )

  const lastLog = state.log[state.log.length - 1] ?? state.lastMessage ?? ''

  const title = over
    ? matchOver
      ? 'Match over'
      : 'Hand over'
    : yourTurn
      ? builderTargets.length
        ? 'Choose a building pile'
        : canDiscardSel
          ? 'Choose a discard pile'
          : discarding
            ? 'Pick a card to discard'
            : legal.length
              ? 'Your turn — build, then discard'
              : 'No plays — discard a card'
      : canJump
        ? 'Jump in with an exact match'
        : thinking
          ? `${actingName} is playing…`
          : `${actingName}'s turn`

  const hint = over
    ? ''
    : builderTargets.length
      ? 'Tap a highlighted building pile, or tap the card again to cancel.'
      : canDiscardSel
        ? `Tap one of your discard piles to drop ${cardName(selHand!)} and end your turn.`
        : discarding
          ? 'Tap the hand card you want to discard.'
          : yourTurn
            ? legal.length
              ? 'Tap a highlighted card to play it. Tap any other hand card to discard it.'
              : 'Tap a hand card, then one of your discard piles.'
            : canJump
              ? 'Tap a highlighted card to jump in out of turn.'
              : you.hand.length
                ? `Waiting for ${actingName}.`
                : `Waiting for ${actingName}. You draw 5 cards on your turn.`

  return (
    <div className="pt-root sk-root">
      <TableHeader
        title={skippoVariantLabel(state.config.variant)}
        meta={`Hand ${state.round}${playTo != null ? ` · first to ${playTo}` : ''} · ${state.draw.length} in draw pile`}
        tip={skippoTip(state.config.variant)}
      />

      <div className="pt-seats" aria-label="Players">
        {state.players.map((p, pi) => {
          const line = handScoreById.get(p.id)
          const top = stockTop(p)
          const scored = pi === winnerIdx || pi === winnerPartner
          const tags: string[] = []
          if (myPartner === pi) tags.push('Partner')
          if (!matchOver && p.id === leaderId) tags.push('Lead')
          return (
            <Seat
              key={p.id}
              name={seatName(p.name, pi === localIndex)}
              score={p.score}
              scoreLabel="Points"
              turn={!over && state.current === pi}
              winner={matchOver && scored}
              tags={tags}
              detail={
                over
                  ? `+${scored ? (line?.delta ?? 0) : 0} this hand`
                  : `${p.stock.length} left in stock`
              }
            >
              {!over && pi === localIndex && top ? (
                <span className="sk-seat-cards">
                  <SkippoCardFace card={top} size="sm" title={`Your stock top ${cardName(top)}`} />
                  <span className="sk-seat-note">Your stock top</span>
                </span>
              ) : null}
              {!over && pi !== localIndex ? (
                <span className="sk-seat-cards">
                  {top ? <SkippoCardFace card={top} size="sm" title={`Stock top ${cardName(top)}`} /> : null}
                  <span className="sk-seat-gap" />
                  {p.discards.map((pile, di) => {
                    const d = pile[pile.length - 1]
                    return d ? (
                      <SkippoCardFace key={di} card={d} size="sm" title={`Discard ${di + 1}: ${cardName(d)}`} />
                    ) : (
                      <CardSlot key={di} size="sm" aria={`Discard ${di + 1} empty`} />
                    )
                  })}
                </span>
              ) : null}
            </Seat>
          )
        })}
      </div>

      <TurnBanner mine={yourTurn || canJump} title={title} detail={over ? '' : lastLog} error={err} />

      <section className="pt-table" aria-label="Building piles">
        {over ? (
          <ResultPanel
            kicker={matchOver ? 'Match winner' : `Hand ${state.round} complete`}
            standings={ranked.map((p) => ({
              id: p.id,
              name: seatName(p.name, p.id === you.id),
              value: `${p.score}${playTo != null ? ` / ${playTo}` : ''}`,
              lead: p.id === state.winnerId || (winnerPartner != null && state.players[winnerPartner]?.id === p.id),
            }))}
            title={
              matchOver
                ? `${winner?.name ?? 'Someone'} wins the match`
                : `${winner?.name ?? 'Someone'} wins the hand`
            }
            note={matchOver ? state.lastMessage : state.lastHandNote}
          >
            {roundOver ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (controller) controller.nextHand()
                  else resumeFallback(dealNextSkippoRound(state))
                }}
              >
                Deal next hand
              </button>
            ) : newMatch ? (
              <button type="button" className="btn primary" onClick={newMatch}>
                New match
              </button>
            ) : null}
            <button type="button" className="btn ghost" onClick={onExit}>
              Leave table
            </button>
          </ResultPanel>
        ) : (
          <>
            <span className="pt-label">Building piles · 1 to 12</span>
            <div className="pt-row">
              {state.builders.map((b, bi) => {
                const idx = bi as Index
                const top = b.cards[b.cards.length - 1] ?? null
                const canDrop = sel != null && builderTargets.includes(idx)
                const onClick = canDrop
                  ? () => submitPlay(sel.source, sel.cardId, idx, sel.discardIndex)
                  : undefined
                const aria = `Building pile ${bi + 1}, needs ${b.next}`
                const open = canInteract && !discarding && !sel && legal.some((p) => p.builder === idx)
                return (
                  <div key={bi} className={`sk-builder${open ? ' is-open' : ''}`}>
                    <span className="sk-need">Needs {b.next}</span>
                    {top ? (
                      <span key={top.id} className="pt-drop">
                      <SkippoCardFace
                        card={top}
                        size="lg"
                        legal={canDrop}
                        onClick={onClick}
                        title={aria}
                        badge={top.rank == null ? `as ${b.next - 1}` : undefined}
                      />
                      </span>
                    ) : (
                      <CardSlot size="lg" label="1" aria={aria} onClick={onClick} />
                    )}
                    <span className="sk-progress" aria-hidden>
                      <span style={{ width: `${((b.next - 1) / 12) * 100}%` }} />
                    </span>
                  </div>
                )
              })}
            </div>
            <RecentLog lines={state.log} skip={lastLog} />
          </>
        )}
      </section>

      <section className={`pt-dock sk-dock${canInteract ? ' is-mine' : ''}`} aria-label="Your cards">
        {!over ? (
          <div className="pt-dock-bar">
            <p className="pt-note">{hint}</p>
            {yourTurn ? (
              <div className="pt-actions">
                {sel && !discarding ? (
                  <button type="button" className="btn ghost" onClick={() => setSelected(null)}>
                    Cancel
                  </button>
                ) : null}
                {canDiscardSel && !discarding ? null : (
                <button
                  type="button"
                  className={`btn ${discarding || legal.length ? 'secondary' : 'primary'}`}
                  disabled={!you.hand.length}
                  onClick={() => {
                    setDiscardMode(!discarding)
                    setSelected(!discarding && selHand ? { source: 'hand', cardId: selHand.id } : null)
                  }}
                >
                  {discarding ? 'Cancel discard' : 'Discard to end turn'}
                </button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="sk-own">
          <div className="sk-group sk-stock">
            <span className="pt-label">Stock · {you.stock.length} left</span>
            {myStockTop ? (
              (() => {
                const can = canInteract && !discarding && playsFor('stock', myStockTop.id).length > 0
                return (
                  <SkippoCardFace
                    card={myStockTop}
                    legal={can}
                    selected={sel?.cardId === myStockTop.id}
                    title={`Your stock top ${cardName(myStockTop)}`}
                    onClick={can ? () => onSelectCard('stock', myStockTop.id) : undefined}
                  />
                )
              })()
            ) : (
              <CardSlot aria="Stock empty" label="0" />
            )}
          </div>

          <div className="sk-group">
            <span className="pt-label">Your discard piles</span>
            <div className="sk-discards">
              {you.discards.map((pile, di) => {
                const idx = di as Index
                const top = pile[pile.length - 1]
                const under = pile.slice(0, -1).slice(-3)
                const canPlay = canInteract && !discarding && top != null && playsFor('discard', top.id, idx).length > 0
                const onClick = canDiscardSel
                  ? () => play({ t: 'discard', cardId: selHand!.id, discardIndex: idx })
                  : canPlay
                    ? () => onSelectCard('discard', top!.id, idx)
                    : undefined
                const aria = top
                  ? `Discard pile ${di + 1}: ${pile.map(cardName).join(', ')}`
                  : `Discard pile ${di + 1}, empty`
                return (
                  <div key={di} className="sk-stack">
                    {under.map((c) => (
                      <span key={c.id} className="sk-under" aria-hidden>
                        {cardLabel(c)}
                      </span>
                    ))}
                    {top ? (
                      <SkippoCardFace
                        card={top}
                        legal={Boolean(onClick)}
                        selected={sel?.cardId === top.id}
                        title={aria}
                        badge={pile.length > 1 ? `${pile.length}` : undefined}
                        onClick={onClick}
                      />
                    ) : (
                      <CardSlot aria={aria} label={canDiscardSel ? '+' : di + 1} onClick={onClick} />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {orderedHand.length ? (
            <div className="sk-group">
              <span className="pt-label">Hand</span>
              <div className="pt-hand">
                {orderedHand.map((c) => {
                  const can = canInteract && !discarding && playsFor('hand', c.id).length > 0
                  const isSel = sel?.source === 'hand' && sel.cardId === c.id
                  return (
                    <HandSlot
                      key={c.id}
                      aria={cardName(c)}
                      disabled={!yourTurn && !can}
                      selected={isSel}
                      onClick={() => onSelectCard('hand', c.id)}
                    >
                      <SkippoCardFace card={c} legal={can || discarding} selected={isSel} />
                    </HandSlot>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}
