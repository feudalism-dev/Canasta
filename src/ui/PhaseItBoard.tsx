import { useEffect, useMemo, useRef, useState } from 'react'
import { pumpPhaseItBots } from '../ai/phaseitBot'
import { cardLabel, colorLabel, isSkip, PHASEIT_COLORS, sortPhaseItHand } from '../core/phaseit/deck'
import { canHitMeld, classifyMeld, findPhaseGroups, matchPhaseGroups } from '../core/phaseit/melds'
import { CLASSIC_PHASES, phaseDef, phasesToWin, type PhasePart } from '../core/phaseit/phases'
import { applyPhaseItMove } from '../core/phaseit/rules'
import { createPhaseItMatch, dealNextPhaseItRound, topDiscard } from '../core/phaseit/state'
import type { PhaseItCard, PhaseItMeld, PhaseItMove, PhaseItState, PhaseItVariant } from '../core/phaseit/types'
import { isMastersVariant, phaseItTip, phaseItVariantLabel } from '../core/phaseit/variants'
import {
  CardBack,
  CardSlot,
  HandSlot,
  Loading,
  Pile,
  ResultPanel,
  Seat,
  TableCard,
  TableHeader,
  TurnBanner,
} from './ParlorTable'
import { seatName } from './parlorTableText'

export type PhaseItBoardController = {
  state: PhaseItState
  localIndex: number
  aiThinking?: boolean
  submit: (move: PhaseItMove) => { ok: true } | { ok: false; error: string }
  nextHand: () => void
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: PhaseItVariant
  playerCount?: number
  onExit: () => void
  controller?: PhaseItBoardController | null
}

function cardName(card: PhaseItCard): string {
  if (card.kind === 'wild') return 'Wild'
  if (card.kind === 'skip') return 'Skip'
  return `${card.color ? colorLabel(card.color) : ''} ${card.kind}`.trim()
}

function PhaseItCardFace({
  card,
  size = 'md',
  dimmed,
  legal,
  selected,
  badge,
  onClick,
}: {
  card: PhaseItCard
  size?: 'sm' | 'md' | 'lg'
  dimmed?: boolean
  legal?: boolean
  selected?: boolean
  badge?: string
  onClick?: () => void
}) {
  const special = card.kind === 'wild' || card.kind === 'skip'
  const label = card.kind === 'wild' ? (size === 'sm' ? 'W' : 'Wild') : card.kind === 'skip' ? (size === 'sm' ? 'S' : 'Skip') : cardLabel(card)
  return (
    <TableCard
      tone={card.kind === 'wild' ? 'wild' : card.kind === 'skip' ? 'dark' : (card.color ?? 'dark')}
      label={label}
      corner={special ? (card.kind === 'wild' ? 'W' : 'S') : label}
      size={size}
      dim={dimmed}
      legal={legal}
      selected={selected}
      badge={badge}
      aria={cardName(card)}
      onClick={onClick}
    />
  )
}

function partSize(p: PhasePart): number {
  return p.t === 'set' ? p.size : p.t === 'run' ? p.length : p.count
}

function partLabel(p: PhasePart): string {
  if (p.t === 'set') return `Set of ${p.size}`
  if (p.t === 'run') return `Run of ${p.length}`
  return `${p.count} of one color`
}

/** Show runs in ascending order with wilds filling the gaps. */
function orderedMeld(m: PhaseItMeld): PhaseItCard[] {
  if (m.kind !== 'run') return sortPhaseItHand(m.cards)
  const nums = m.cards.filter((c) => typeof c.kind === 'number').sort((a, b) => (a.kind as number) - (b.kind as number))
  const wilds = m.cards.filter((c) => c.kind === 'wild')
  if (!nums.length) return wilds
  const len = m.cards.length
  const lo = nums[0]!.kind as number
  const hi = nums[nums.length - 1]!.kind as number
  const start = Math.max(1, Math.min(lo, 13 - len, hi - len + 1))
  const out: PhaseItCard[] = []
  for (let r = start; r < start + len; r++) {
    const n = nums.find((c) => c.kind === r)
    const c = n ?? wilds.shift()
    if (c) out.push(c)
  }
  return out.length === len ? out : m.cards
}

function meldLabel(m: PhaseItMeld): string {
  const num = m.cards.find((c) => typeof c.kind === 'number')
  if (m.kind === 'set') return num ? `Set of ${num.kind}s` : 'Set'
  if (m.kind === 'color') return num?.color ? `${colorLabel(num.color)} group` : 'Color group'
  return 'Run'
}

function Fan({ cards }: { cards: PhaseItCard[] }) {
  return (
    <span className="ph-fan">
      {cards.map((c) => (
        <PhaseItCardFace key={c.id} card={c} size="sm" />
      ))}
    </span>
  )
}

export function PhaseItBoard({ yourName, variant, playerCount = 4, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<PhaseItState | null>(null)
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [groups, setGroups] = useState<(string[] | null)[]>([])
  const [byColor, setByColor] = useState(false)
  const [drawnId, setDrawnId] = useState<string | null>(null)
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
    let cur = createPhaseItMatch(names, computers, variant)
    setFallback(cur)
    fallbackRef.current = cur
    void (async () => {
      setAiThinking(true)
      cur = await pumpPhaseItBots(cur, {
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
  const top = state ? topDiscard(state) : null

  const winN = state ? phasesToWin(state.config.variant) : 10
  const needsChoice =
    Boolean(you && state && isMastersVariant(state.config.variant) && you.phase < 0 && you.remaining.length)
  const def = you && you.phase >= 0 && you.phase < winN ? phaseDef(you.phase) : null
  const suggest = useMemo(() => {
    if (!you || !def || you.phaseDown) return null
    return findPhaseGroups(you.hand, def.parts)
  }, [you, def, tick])

  const resumeFallback = (next: PhaseItState) => {
    setFallback(next)
    fallbackRef.current = next
    const gen = ++pumpGen.current
    void pumpPhaseItBots(next, {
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

  const play = (move: PhaseItMove) => {
    setErr('')
    setSelected([])
    setGroups([])
    if (move.t === 'discard') setDrawnId(null)
    if (controller) {
      const res = controller.submit(move)
      if (!res.ok) setErr(res.error)
      return
    }
    const cur = fallbackRef.current
    if (!cur) return
    const res = applyPhaseItMove(cur, move)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    resumeFallback(res.state)
  }

  const beforeDraw = useRef<Set<string> | null>(null)
  const hasDrawn = Boolean(state?.hasDrawn)
  useEffect(() => {
    if (!yourTurn || !hasDrawn || !you) {
      if (!yourTurn) setDrawnId(null)
      return
    }
    const prev = beforeDraw.current
    if (!prev) return
    beforeDraw.current = null
    setDrawnId(you.hand.find((c) => !prev.has(c.id))?.id ?? null)
  }, [yourTurn, hasDrawn, you])

  if (!state || !you) return <Loading text="Dealing…" onExit={onExit} />

  const over = roundOver || matchOver
  const acting = yourTurn && state.hasDrawn
  const ranked = [...state.players].sort((a, b) => {
    const doneA = winN - a.remaining.length
    const doneB = winN - b.remaining.length
    if (doneB !== doneA) return doneB - doneA
    return a.score - b.score
  })
  const first = ranked[0]!
  const second = ranked[1]
  const leaderId =
    (first.remaining.length < winN || state.round > 1) &&
    (!second || second.remaining.length !== first.remaining.length || second.score !== first.score)
      ? first.id
      : null
  const hasLead = !second || second.remaining.length !== first.remaining.length || second.score !== first.score
  const handScoreById = new Map((state.lastHandScores ?? []).map((l) => [l.playerId, l]))
  const baseHand = sortPhaseItHand(you.hand)
  const colorRank = (c: PhaseItCard) => (c.color ? PHASEIT_COLORS.indexOf(c.color) : 9)
  const orderedHand = byColor ? [...baseHand].sort((a, b) => colorRank(a) - colorRank(b)) : baseHand
  const cardsOf = (ids: string[]) =>
    ids.map((id) => you.hand.find((c) => c.id === id)).filter((c): c is PhaseItCard => c != null)

  const parts = def?.parts ?? []
  const slots = parts.map((_, i) => (acting && !you.phaseDown ? (groups[i] ?? null) : null))
  const locked = new Set(slots.flatMap((g) => g ?? []))
  const sel = acting ? selected.filter((id) => you.hand.some((c) => c.id === id)) : []
  const selCards = cardsOf(sel)
  const single = selCards.length === 1 ? selCards[0]! : null

  const fitSlot = parts.findIndex((p, i) => !slots[i] && classifyMeld(selCards, p) != null)
  const openSlot = slots.findIndex((g) => !g)
  const previewSlot = fitSlot >= 0 ? fitSlot : openSlot
  const filled = slots.map((g, i) => g ?? (i === fitSlot ? sel : null))
  const ready = parts.length > 0 && filled.every((g) => g != null) && matchPhaseGroups(filled.map((g) => cardsOf(g!)), parts) != null

  const lockGroup = () => {
    if (fitSlot < 0) {
      setErr(`Those cards don't make a ${partLabel(parts[openSlot] ?? parts[0]!).toLowerCase()}.`)
      return
    }
    setErr('')
    setGroups(slots.map((g, i) => (i === fitSlot ? sel : g)))
    setSelected([])
  }

  const hitTargetsFor = (card: PhaseItCard) => {
    const out: { target: number; meldIndex: number }[] = []
    if (!acting || !you.phaseDown || isSkip(card)) return out
    state.players.forEach((pl, ti) => {
      if (!pl.phaseDown) return
      pl.laid.forEach((m, mi) => {
        if (canHitMeld(m, card)) out.push({ target: ti, meldIndex: mi })
      })
    })
    return out
  }
  const hitTargets = single ? hitTargetsFor(single) : []

  const draw = (t: 'drawStock' | 'drawDiscard') => {
    beforeDraw.current = new Set(you.hand.map((c) => c.id))
    play({ t })
  }

  const newMatch = controller
    ? controller.newMatch
    : () =>
        resumeFallback(
          createPhaseItMatch(
            state.players.map((p) => p.name),
            state.players.map((p) => p.isComputer),
            state.config.variant,
          ),
        )
  const winner = state.players.find((p) => p.id === state.winnerId)
  const lastLog = state.log[state.log.length - 1] ?? state.lastMessage ?? ''
  const canDraw = yourTurn && !needsChoice && !state.hasDrawn
  const anyLaid = state.players.some((p) => p.phaseDown && p.laid.length)

  const title = over
    ? matchOver
      ? 'Match over'
      : 'Hand over'
    : yourTurn
      ? needsChoice
        ? 'Choose a phase for this hand'
        : !state.hasDrawn
          ? 'Your turn — draw a card'
          : you.phaseDown
            ? 'Add to melds, then discard'
            : ready
              ? 'Your phase is ready to lay'
              : suggest
                ? 'You can complete your phase'
                : 'Discard a card to end your turn'
      : thinking
        ? `${actingName} is playing…`
        : `${actingName}'s turn`

  const hint = over
    ? ''
    : !yourTurn
      ? `Waiting for ${actingName}.`
      : needsChoice
        ? 'Pick which phase to attempt this hand.'
        : !state.hasDrawn
          ? top && isSkip(top)
            ? 'Tap the stock to draw. A Skip cannot be taken from the discard.'
            : 'Tap the stock or the discard pile to draw.'
          : you.phaseDown
            ? single
              ? hitTargets.length
                ? 'Tap a highlighted meld to add this card, or discard it.'
                : 'This card fits no meld. Discard it or pick another.'
              : 'Tap a card. Highlighted cards can be added to a meld.'
            : ready
              ? 'Lay your phase to put it on the table.'
              : sel.length
                ? fitSlot >= 0
                  ? `That's a ${partLabel(parts[fitSlot]!).toLowerCase()}. Save it and build the next group.`
                  : single
                    ? 'Discard this card, or select more cards to build a group.'
                    : 'Select exactly the cards for one group.'
                : 'Select cards to build your phase, or tap one card to discard it.'

  return (
    <div className="pt-root ph-root">
      <TableHeader
        title={phaseItVariantLabel(state.config.variant)}
        meta={`Hand ${state.round} · finish ${winN} phases to win · lower score breaks ties`}
        tip={`${phaseItTip(state.config.variant)} Discarding a Skip makes the next player miss a turn.`}
      />

      <div className="pt-seats" aria-label="Players">
        {state.players.map((p, pi) => {
          const line = handScoreById.get(p.id)
          const done = winN - p.remaining.length
          const tags: string[] = []
          if (!matchOver && p.id === leaderId) tags.push('Lead')
          if (p.phaseDown) tags.push('Phase down')
          return (
            <Seat
              key={p.id}
              name={seatName(p.name, pi === localIndex)}
              score={p.score}
              scoreLabel="Penalty points (lower is better)"
              turn={!over && state.current === pi}
              winner={matchOver && p.id === state.winnerId}
              tags={tags}
              detail={
                over
                  ? `+${line?.delta ?? 0} · ${done}/${winN} phases`
                  : `${p.phase >= 0 && p.phase < winN ? `Phase ${p.phase + 1}` : p.remaining.length ? 'Choosing phase' : 'Done'} · ${p.hand.length} cards`
              }
            >
              <span className="ph-track" aria-label={`${done} of ${winN} phases done`}>
                {Array.from({ length: winN }, (_, i) => (
                  <span
                    key={i}
                    className={!p.remaining.includes(i) ? 'is-done' : i === p.phase ? 'is-now' : ''}
                  />
                ))}
              </span>
            </Seat>
          )
        })}
      </div>

      <TurnBanner mine={yourTurn} title={title} detail={over ? '' : lastLog} error={err} />

      <section className="pt-table" aria-label="Table">
        {over ? (
          <ResultPanel
            kicker={matchOver ? 'Match winner' : `Hand ${state.round} complete`}
            standings={ranked.map((p) => ({
              id: p.id,
              name: seatName(p.name, p.id === you.id),
              value: `${winN - p.remaining.length}/${winN} · ${p.score} pts`,
              lead: matchOver ? p.id === state.winnerId : hasLead && p.id === first.id,
            }))}
            title={matchOver ? `${winner?.name ?? 'Someone'} wins the match` : hasLead ? `${first.name} leads` : 'All square'}
            note={matchOver ? state.lastMessage : state.lastHandNote}
          >
            {roundOver ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (controller) controller.nextHand()
                  else resumeFallback(dealNextPhaseItRound(state))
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
        ) : needsChoice && yourTurn ? (
          <div className="pt-panel ph-choose-panel" aria-label="Choose phase">
            <h3>Pick one remaining phase for this hand</h3>
            <div className="ph-choose">
              {you.remaining.map((idx) => (
                <button
                  key={idx}
                  type="button"
                  className="btn secondary"
                  onClick={() => play({ t: 'choosePhase', phaseIndex: idx })}
                >
                  {idx + 1}. {CLASSIC_PHASES[idx]!.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="ph-top">
              <div className="pt-row">
                <Pile label={canDraw ? 'Draw' : 'Stock'}>
                  <CardBack
                    size={anyLaid ? 'md' : 'lg'}
                    label={state.stock.length}
                    aria={`Stock, ${state.stock.length} cards${canDraw ? '. Draw' : ''}`}
                    legal={canDraw}
                    onClick={canDraw ? () => draw('drawStock') : undefined}
                  />
                </Pile>
                <Pile label={canDraw && top && !isSkip(top) ? 'Take discard' : 'Discard'}>
                  {top ? (
                    <PhaseItCardFace
                      card={top}
                      size={anyLaid ? 'md' : 'lg'}
                      legal={canDraw && !isSkip(top)}
                      onClick={canDraw && !isSkip(top) ? () => draw('drawDiscard') : undefined}
                    />
                  ) : (
                    <CardSlot size={anyLaid ? 'md' : 'lg'} aria="Empty discard" label="—" />
                  )}
                </Pile>
              </div>

              <div className="pt-panel ph-goal">
                <div className="ph-goal-head">
                  {def ? (
                    <span className="ph-num" aria-label={`Phase ${def.id}`}>
                      {def.id}
                    </span>
                  ) : null}
                  <div>
                    <span className="pt-label">Your goal</span>
                    <h3>{def ? def.label : 'Choose a phase'}</h3>
                  </div>
                </div>
                {you.phaseDown ? (
                  <p>Phase laid. Add cards to any meld on the table, then discard to go out.</p>
                ) : def ? (
                  <div className="ph-parts">
                    {parts.map((p, i) => {
                      const g = slots[i]
                      const preview = !g && i === previewSlot && sel.length > 0
                      const cards = g ? cardsOf(g) : preview ? selCards : []
                      const ok = Boolean(g) || (preview && i === fitSlot)
                      const bad = preview && !ok && cards.length >= partSize(p)
                      return (
                        <div key={i} className={`ph-part${ok ? ' is-ready' : bad ? ' is-bad' : ''}`}>
                          <span className="ph-part-head">
                            <span>
                              {partLabel(p)}
                              {ok ? ' ✓' : cards.length ? ` · ${cards.length}/${partSize(p)}` : ''}
                            </span>
                            {g ? (
                              <button
                                type="button"
                                className="btn ghost"
                                onClick={() => setGroups(slots.map((x, j) => (j === i ? null : x)))}
                              >
                                Undo
                              </button>
                            ) : null}
                          </span>
                          {cards.length ? (
                            <Fan cards={sortPhaseItHand(cards)} />
                          ) : (
                            <span className="ph-slots" aria-hidden>
                              {Array.from({ length: partSize(p) }, (_, k) => (
                                <span key={k} />
                              ))}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p>Choose a phase on your turn.</p>
                )}
              </div>
            </div>

            {anyLaid ? (
              <div className="ph-melds" aria-label="Laid phases">
                {state.players.map((p, pi) =>
                  p.phaseDown && p.laid.length ? (
                    <div key={p.id} className="ph-meld-owner">
                      <span className="pt-label">{pi === localIndex ? 'Your melds' : `${p.name}'s melds`}</span>
                      <div className="ph-meld-list">
                        {p.laid.map((m, mi) => {
                          const canHit = hitTargets.some((t) => t.target === pi && t.meldIndex === mi)
                          const body = (
                            <>
                              <small>{canHit ? `Add to ${meldLabel(m).toLowerCase()}` : meldLabel(m)}</small>
                              <Fan cards={orderedMeld(m)} />
                            </>
                          )
                          return canHit && single ? (
                            <button
                              key={mi}
                              type="button"
                              className="ph-meld"
                              aria-label={`Add ${cardName(single)} to ${p.name}'s ${meldLabel(m)}`}
                              onClick={() => play({ t: 'hit', cardId: single.id, target: pi, meldIndex: mi })}
                            >
                              {body}
                            </button>
                          ) : (
                            <div key={mi} className="ph-meld">
                              {body}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : null,
                )}
              </div>
            ) : (
              <ol className="ph-ladder" aria-label="Phases">
                {CLASSIC_PHASES.slice(0, winN).map((ph, i) => (
                  <li
                    key={ph.id}
                    className={!you.remaining.includes(i) ? 'is-done' : i === you.phase ? 'is-now' : ''}
                  >
                    <b>{ph.id}</b>
                    <span>{ph.label}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      <section className={`pt-dock${yourTurn ? ' is-mine' : ''}`} aria-label="Your hand">
        <div className="pt-dock-bar">
          <p className="pt-note">{hint || 'Your hand'}</p>
          <div className="pt-actions">
            <button
              type="button"
              className="btn ghost ph-sort"
              aria-pressed={byColor}
              onClick={() => setByColor((v) => !v)}
            >
              {byColor ? 'Sort by number' : 'Sort by color'}
            </button>
            {acting && !you.phaseDown && def ? (
              <>
                {suggest && !ready ? (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setErr('')
                      setGroups(suggest)
                      setSelected([])
                    }}
                  >
                    Fill my phase
                  </button>
                ) : null}
                {!ready && parts.length > 1 && fitSlot >= 0 ? (
                  <button type="button" className="btn secondary" onClick={lockGroup}>
                    Save group
                  </button>
                ) : null}
                {ready ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => play({ t: 'layPhase', groups: filled as string[][] })}
                  >
                    Lay phase
                  </button>
                ) : null}
              </>
            ) : null}
            {acting ? (
              <button
                type="button"
                className={single && !ready && !hitTargets.length ? 'btn primary' : 'btn secondary'}
                disabled={!single}
                onClick={() => single && play({ t: 'discard', cardId: single.id })}
              >
                {single ? `Discard ${cardLabel(single)}` : 'Discard'}
              </button>
            ) : null}
          </div>
        </div>
        <div className="pt-hand">
          {orderedHand.map((c) => {
            const inGroup = locked.has(c.id)
            const isSel = sel.includes(c.id)
            const hittable = acting && you.phaseDown && hitTargetsFor(c).length > 0
            return (
              <HandSlot
                key={c.id}
                aria={`${cardName(c)}${inGroup ? ', in a saved group' : ''}`}
                disabled={!acting || inGroup}
                selected={isSel}
                onClick={() => {
                  setErr('')
                  if (you.phaseDown) setSelected(isSel ? [] : [c.id])
                  else setSelected(isSel ? sel.filter((x) => x !== c.id) : [...sel, c.id])
                }}
              >
                <PhaseItCardFace
                  card={c}
                  legal={hittable}
                  selected={isSel}
                  dimmed={inGroup}
                  badge={acting && c.id === drawnId ? 'New' : undefined}
                />
              </HandSlot>
            )
          })}
        </div>
      </section>
    </div>
  )
}
