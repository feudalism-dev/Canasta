import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { pumpIchiBots } from '../ai/ichiBot'
import {
  colorLabel,
  faceColor,
  faceKind,
  faceName,
  kindCornerLabel,
  kindLabel,
  ICHI_COLORS,
  sortIchiHand,
} from '../core/ichi/deck'
import { applyIchiMove, legalPlays } from '../core/ichi/rules'
import { createIchiMatch, dealNextIchiRound, topCard } from '../core/ichi/state'
import type { IchiCard, IchiColor, IchiMove, IchiState, IchiVariant } from '../core/ichi/types'
import { ichiTip, ichiVariantLabel } from '../core/ichi/variants'
import {
  CardBack,
  CardSlot,
  HandSlot,
  Loading,
  MiniBacks,
  Pile,
  RecentLog,
  ResultPanel,
  Seat,
  TableCard,
  TableHeader,
  TurnBanner,
} from './ParlorTable'
import { seatName } from './parlorTableText'

export type IchiBoardController = {
  state: IchiState
  localIndex: number
  aiThinking?: boolean
  submit: (move: IchiMove) => { ok: true } | { ok: false; error: string }
  nextHand: () => void
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: IchiVariant
  playerCount?: number
  onExit: () => void
  controller?: IchiBoardController | null
}

const COLOR_CSS: Record<IchiColor, string> = {
  R: '#b8322a',
  Y: '#e0b52a',
  G: '#1f7445',
  B: '#245c96',
}

function cardAria(card: IchiCard, side: 'light' | 'dark') {
  return faceName(faceKind(card, side), faceColor(card, side))
}

function IchiCardFace({
  card,
  size = 'md',
  dimmed,
  legal,
  selected,
  side = 'light',
  onClick,
}: {
  card: IchiCard
  size?: 'sm' | 'md' | 'lg'
  dimmed?: boolean
  legal?: boolean
  selected?: boolean
  side?: 'light' | 'dark'
  onClick?: () => void
}) {
  const col = faceColor(card, side)
  const kind = faceKind(card, side)
  const label = kind === 'reverse' ? 'Reverse' : kind === 'wild' ? 'Wild' : kindLabel(kind)
  const corner = kind === 'skip' ? '⊘' : kind === 'reverse' ? '⇄' : kind === 'flip' ? 'F' : kindCornerLabel(kind)
  return (
    <TableCard
      tone={col ?? (kind === 'flip' ? 'plum' : 'wild')}
      label={label}
      corner={corner}
      size={size}
      dim={dimmed}
      legal={legal}
      selected={selected}
      aria={cardAria(card, side)}
      onClick={onClick}
    />
  )
}

function ColorTag({ color, prefix }: { color: IchiColor; prefix?: string }) {
  return (
    <span className="ic-color">
      <span className="ic-swatch" style={{ background: COLOR_CSS[color] }} aria-hidden />
      {prefix ? `${prefix} ` : ''}
      {colorLabel(color)}
    </span>
  )
}

export function IchiBoard({ yourName, variant, playerCount = 4, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<IchiState | null>(null)
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [pendingPile, setPendingPile] = useState<string | null>(null)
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
    let cur = createIchiMatch(names, computers, variant)
    setFallback(cur)
    fallbackRef.current = cur
    void (async () => {
      setAiThinking(true)
      cur = await pumpIchiBots(cur, {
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

  const actor =
    state?.phase === 'colorPick' && state.colorPicker != null
      ? state.colorPicker
      : state?.phase === 'challenge' && state.challengeTarget != null
        ? state.challengeTarget
        : state?.current
  const yourTurn = state != null && !roundOver && !matchOver && actor === localIndex
  const actingName = state?.players[actor ?? 0]?.name ?? 'Someone'

  const legal = useMemo(
    () => (state && yourTurn && state.phase === 'play' ? legalPlays(state, localIndex) : []),
    [state, yourTurn, localIndex, tick],
  )
  const legalIds = new Set(legal.map((c) => c.id))

  const resumeFallback = (next: IchiState) => {
    setFallback(next)
    fallbackRef.current = next
    const gen = ++pumpGen.current
    void pumpIchiBots(next, {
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

  const play = (move: IchiMove) => {
    setErr('')
    setPendingPile(null)
    if (controller) {
      const res = controller.submit(move)
      if (!res.ok) setErr(res.error)
      return
    }
    const cur = fallbackRef.current
    if (!cur) return
    const res = applyIchiMove(cur, move)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    resumeFallback(res.state)
  }

  if (!state || !you) return <Loading text="Dealing…" onExit={onExit} />

  const game = state.config.variant
  const faceSide = state.flipSide
  const top = topCard(state, 0)
  const topB = game === 'dos' ? topCard(state, 1) : null
  const over = roundOver || matchOver
  const playing = yourTurn && state.phase === 'play'
  const scoreOf = (p: (typeof state.players)[0]) => (game === 'palace' ? (p.handsWon ?? 0) : p.score)
  const ranked = [...state.players].sort((a, b) => scoreOf(b) - scoreOf(a))
  const leaderId =
    scoreOf(ranked[0]!) > 0 && (!ranked[1] || scoreOf(ranked[1]) < scoreOf(ranked[0]!)) ? ranked[0]!.id : null
  const handScoreById = new Map((state.lastHandScores ?? []).map((l) => [l.playerId, l]))
  const playTo = state.config.playTo
  const orderedHand = sortIchiHand(you.hand, faceSide)
  const choosingPile = playing && pendingPile && legalIds.has(pendingPile) ? pendingPile : null
  const playCard = (cardId: string) => {
    if (game === 'dos') {
      const onA = legalPlays(state, localIndex, 0).some((c) => c.id === cardId)
      const onB = legalPlays(state, localIndex, 1).some((c) => c.id === cardId)
      if (onA && onB) {
        setPendingPile(pendingPile === cardId ? null : cardId)
        return
      }
      play({ t: 'play', cardId, pile: onB ? 1 : 0 })
      return
    }
    play({ t: 'play', cardId })
  }
  const dosDouble = (() => {
    if (game !== 'dos' || !playing) return null
    const byKind = new Map<string, IchiCard[]>()
    for (const c of you.hand) {
      if (c.kind === 'wild' || c.kind === 'wdf') continue
      const list = byKind.get(c.kind) ?? []
      list.push(c)
      byKind.set(c.kind, list)
    }
    for (const [, list] of byKind) {
      if (list.length < 2) continue
      const first = list.find((c) => legalIds.has(c.id))
      const second = first && list.find((c) => c.id !== first.id)
      if (first && second) return [first, second] as const
    }
    return null
  })()

  const callsIchi = game === 'classic' || game === 'flip'
  const canCall =
    !over &&
    callsIchi &&
    you.hand.length === 1 &&
    !state.ichiCalled[localIndex] &&
    (state.ichiPending === localIndex || yourTurn)
  const canDraw =
    playing && game !== 'palace' && !state.drawnPlayableId && (legal.length === 0 || state.pendingDraw > 0)
  const canPass = playing && Boolean(state.drawnPlayableId)
  const palaceUp = you.palaceUp ?? []
  const palaceDown = you.palaceDown ?? []
  const blindTurn = game === 'palace' && playing && !you.hand.length && !palaceUp.length && palaceDown.length > 0
  const newMatch = controller
    ? controller.newMatch
    : () =>
        resumeFallback(
          createIchiMatch(
            state.players.map((p) => p.name),
            state.players.map((p) => p.isComputer),
            game,
          ),
        )
  const winner = state.players.find((p) => p.id === state.winnerId)
  const handWinner = [...(state.lastHandScores ?? [])].sort((a, b) => b.delta - a.delta)[0]

  const title = over
    ? matchOver
      ? 'Match over'
      : 'Hand over'
    : canCall && state.ichiPending === localIndex
      ? 'One card left — call Ichi!'
      : yourTurn
        ? state.phase === 'colorPick'
          ? 'Choose the next color'
          : state.phase === 'challenge'
            ? 'Accept or challenge the +4'
            : choosingPile
              ? 'Choose pile A or B'
              : canPass
                ? 'Play the card you drew, or pass'
                : state.pendingDraw > 0
                  ? `Stack on or draw ${state.pendingDraw}`
                  : blindTurn
                    ? 'Flip a face-down card'
                    : legal.length === 0
                      ? game === 'palace'
                        ? 'No play — take the pile'
                        : 'No play — draw a card'
                      : 'Your turn — play a card'
        : thinking
          ? `${actingName} is playing…`
          : `${actingName}'s turn`

  const hint = over
    ? ''
    : !yourTurn
      ? canCall
        ? 'Call Ichi before the next player moves.'
        : `Waiting for ${actingName}.`
      : state.phase === 'colorPick'
        ? 'Pick a color above.'
        : state.phase === 'challenge'
          ? 'Choose whether to challenge above.'
          : choosingPile
            ? 'This card fits both piles. Tap the pile you want.'
            : canPass
              ? 'Only the drawn card can be played now.'
              : state.pendingDraw > 0
                ? `Play a 2, +2 or +4 to pass the stack on, or draw ${state.pendingDraw}.`
                : game === 'palace'
                  ? 'Play an equal or higher card. 2 resets the pile and Wild clears it.'
                  : legal.length
                    ? 'Tap a highlighted card to play it.'
                    : 'Nothing in your hand matches.'

  const renderPile = (card: IchiCard | null, pile: 0 | 1) => {
    const onClick = choosingPile ? () => play({ t: 'play', cardId: choosingPile, pile }) : undefined
    if (!card) return <CardSlot size="lg" aria="Empty pile" label="—" onClick={onClick} />
    return (
      <span key={card.id} className="pt-drop">
        <IchiCardFace card={card} size="lg" side={faceSide} legal={Boolean(onClick)} onClick={onClick} />
      </span>
    )
  }

  return (
    <div className="pt-root ic-root">
      <TableHeader
        title={ichiVariantLabel(game)}
        meta={`Hand ${state.round}${playTo != null ? (game === 'palace' ? ` · first to ${playTo} wins` : ` · first to ${playTo}`) : ''}`}
        tip={ichiTip(game)}
      />

      <div className="pt-seats" aria-label="Players">
        {state.players.map((p, pi) => {
          const line = handScoreById.get(p.id)
          const tags: string[] = []
          if (!matchOver && p.id === leaderId) tags.push('Lead')
          if (!over && state.ichiCalled[pi] && p.hand.length === 1) tags.push('Ichi!')
          else if (!over && game !== 'palace' && p.hand.length === 1) tags.push('Last card')
          return (
            <Seat
              key={p.id}
              name={seatName(p.name, pi === localIndex)}
              score={scoreOf(p)}
              scoreLabel={game === 'palace' ? 'Hands won' : 'Points'}
              turn={!over && actor === pi}
              winner={matchOver && p.id === state.winnerId}
              tags={tags}
              detail={
                over
                  ? line
                    ? `+${line.delta} this hand`
                    : '—'
                  : game === 'palace'
                    ? `${p.hand.length} in hand · ${(p.palaceUp ?? []).length} up · ${(p.palaceDown ?? []).length} down`
                    : `${p.hand.length} card${p.hand.length === 1 ? '' : 's'}`
              }
            >
              {!over && game !== 'palace' ? <MiniBacks count={p.hand.length} /> : null}
            </Seat>
          )
        })}
      </div>

      <TurnBanner
        mine={yourTurn || canCall}
        title={title}
        detail={over ? '' : (state.lastMessage ?? '')}
        error={err}
      />

      <section
        className="pt-table"
        aria-label="Table"
        style={over || game === 'palace' ? undefined : ({ '--ic-glow': COLOR_CSS[state.currentColor] } as CSSProperties)}
      >
        {over ? (
          <ResultPanel
            kicker={matchOver ? 'Match winner' : `Hand ${state.round} complete`}
            standings={ranked.map((p) => ({
              id: p.id,
              name: seatName(p.name, p.id === you.id),
              value: game === 'palace' ? `${scoreOf(p)} won` : `${scoreOf(p)}${playTo != null ? ` / ${playTo}` : ''}`,
              lead: matchOver ? p.id === state.winnerId : p.id === handWinner?.playerId,
            }))}
            title={
              matchOver
                ? `${winner?.name ?? 'Someone'} wins the match`
                : `${handWinner?.name ?? 'Someone'} wins the hand`
            }
            note={
              matchOver
                ? game === 'palace'
                  ? `${winner?.handsWon ?? 0} hands won`
                  : `${winner?.score ?? 0} points`
                : `+${handWinner?.delta ?? 0} points from the cards left in other hands.`
            }
          >
            {roundOver ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (controller) controller.nextHand()
                  else resumeFallback(dealNextIchiRound(state))
                }}
              >
                Deal next hand
              </button>
            ) : null}
            {newMatch ? (
              <button type="button" className={matchOver ? 'btn primary' : 'btn secondary'} onClick={newMatch}>
                New match
              </button>
            ) : null}
            <button type="button" className="btn ghost" onClick={onExit}>
              Leave table
            </button>
          </ResultPanel>
        ) : (
          <>
            <div className="pt-row">
              {game !== 'palace' ? (
                <Pile label={canDraw ? 'Tap to draw' : 'Stock'}>
                  <CardBack
                    label={state.stock.length}
                    aria={`Stock, ${state.stock.length} cards${canDraw ? '. Draw' : ''}`}
                    legal={canDraw}
                    onClick={canDraw ? () => play({ t: 'draw' }) : undefined}
                  />
                </Pile>
              ) : null}
              <Pile label={game === 'dos' ? `Pile A · ${colorLabel(state.currentColor)}` : game === 'palace' ? `Pile · ${state.discard.length}` : 'Discard'}>
                {renderPile(top, 0)}
              </Pile>
              {game === 'dos' ? (
                <Pile label={`Pile B · ${colorLabel(state.currentColorB)}`}>{renderPile(topB, 1)}</Pile>
              ) : null}

              {yourTurn && state.phase === 'colorPick' ? (
                <div className="pt-panel ic-choice">
                  <h3>
                    {game === 'dos' ? `Color for pile ${state.colorPickPile === 1 ? 'B' : 'A'}` : 'Next color'}
                  </h3>
                  <div className="ic-colors">
                    {ICHI_COLORS.map((c) => {
                      const held = you.hand.filter((h) => faceColor(h, faceSide) === c).length
                      return (
                        <button
                          key={c}
                          type="button"
                          className={`btn ic-color-btn is-${c}`}
                          style={{ background: COLOR_CSS[c] }}
                          onClick={() => play({ t: 'chooseColor', color: c })}
                        >
                          {colorLabel(c)} ({held})
                        </button>
                      )
                    })}
                  </div>
                  <p className="pt-note">Numbers show how many of each color you hold.</p>
                </div>
              ) : yourTurn && state.phase === 'challenge' ? (
                <div className="pt-panel ic-choice">
                  <h3>Wild Draw Four</h3>
                  <p>
                    {state.players[state.wdfPlayer ?? 0]?.name ?? 'The last player'} played +4. Challenge if you
                    think they held {state.colorBeforeWdf ? colorLabel(state.colorBeforeWdf) : 'the previous color'}.
                    A failed challenge costs you 6 cards.
                  </p>
                  <div className="pt-actions">
                    <button type="button" className="btn secondary" onClick={() => play({ t: 'acceptWdf' })}>
                      Draw 4
                    </button>
                    <button type="button" className="btn primary" onClick={() => play({ t: 'challenge' })}>
                      Challenge
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-panel ic-status">
                  {game === 'palace' ? (
                    <span className="ic-color">Equal or higher</span>
                  ) : game === 'dos' ? (
                    <>
                      <ColorTag color={state.currentColor} prefix="A" />
                      <ColorTag color={state.currentColorB} prefix="B" />
                    </>
                  ) : (
                    <>
                      <span className="pt-label" style={{ textAlign: 'left' }}>
                        Current color
                      </span>
                      <ColorTag color={state.currentColor} />
                    </>
                  )}
                  <span className="ic-dir">
                    <b aria-hidden>{state.direction === 1 ? '↻' : '↺'}</b>
                    {state.direction === 1 ? 'Clockwise' : 'Counter-clockwise'}
                  </span>
                  {game === 'flip' ? <span>{faceSide === 'dark' ? 'Dark side' : 'Light side'}</span> : null}
                  {state.pendingDraw > 0 ? <span className="ic-alert">Draw stack: {state.pendingDraw}</span> : null}
                </div>
              )}
            </div>

            <RecentLog lines={state.log} skip={state.lastMessage} />
          </>
        )}
      </section>

      <section className={`pt-dock${yourTurn ? ' is-mine' : ''}`} aria-label="Your hand">
        {!over ? (
          <div className="pt-dock-bar">
            <p className="pt-note">{hint}</p>
            <div className="pt-actions">
              {canCall ? (
                <button type="button" className="btn primary ic-call" onClick={() => play({ t: 'callIchi' })}>
                  Call Ichi!
                </button>
              ) : null}
              {playing && game === 'palace' && legal.length === 0 ? (
                <button type="button" className="btn primary" onClick={() => play({ t: 'takePile' })}>
                  Take the pile
                </button>
              ) : null}
              {canPass ? (
                <button type="button" className="btn secondary" onClick={() => play({ t: 'pass' })}>
                  Pass and keep it
                </button>
              ) : null}
              {canDraw ? (
                <button type="button" className="btn primary" onClick={() => play({ t: 'draw' })}>
                  {state.pendingDraw > 0 ? `Draw ${state.pendingDraw}` : 'Draw a card'}
                </button>
              ) : null}
              {dosDouble ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => play({ t: 'playTwo', cardIds: [dosDouble[0].id, dosDouble[1].id] })}
                >
                  Play pair of {kindLabel(dosDouble[0].kind)}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {game === 'palace' && (palaceUp.length || palaceDown.length) ? (
          <div className="pt-row">
            {palaceUp.length ? (
              <Pile label="Face-up cards">
                <div className="ic-palace">
                  {palaceUp.map((c) => {
                    const can = playing && legalIds.has(c.id)
                    return (
                      <IchiCardFace
                        key={c.id}
                        card={c}
                        side={faceSide}
                        legal={can}
                        onClick={can ? () => playCard(c.id) : undefined}
                      />
                    )
                  })}
                </div>
              </Pile>
            ) : null}
            {palaceDown.length ? (
              <Pile label={blindTurn ? 'Tap one to flip it' : 'Face-down cards'}>
                <div className="ic-palace">
                  {palaceDown.map((c, i) => (
                    <CardBack
                      key={c.id}
                      size="md"
                      label="?"
                      aria={`Face-down card ${i + 1}`}
                      legal={blindTurn}
                      onClick={blindTurn ? () => play({ t: 'play', cardId: c.id }) : undefined}
                    />
                  ))}
                </div>
              </Pile>
            ) : null}
          </div>
        ) : null}

        <div className="pt-hand">
          {orderedHand.map((c) => {
            const can = playing && legalIds.has(c.id)
            const sel = choosingPile === c.id
            return (
              <HandSlot
                key={c.id}
                aria={cardAria(c, faceSide)}
                disabled={!can}
                selected={sel}
                onClick={() => playCard(c.id)}
              >
                <IchiCardFace card={c} dimmed={playing && !can} legal={can} selected={sel} side={faceSide} />
              </HandSlot>
            )
          })}
        </div>
      </section>
    </div>
  )
}
