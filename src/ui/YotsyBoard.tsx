import { useEffect, useMemo, useRef, useState } from 'react'
import { pumpYotsyBots } from '../ai/yotsyBot'
import {
  hasFiveKindBonus,
  hasUpperBonus,
  lowerCategories,
  turnsNeeded,
  UPPER_CATEGORIES,
  categoryLabel,
} from '../core/yotsy/categories'
import { dieColor } from '../core/yotsy/dice'
import { applyYotsyMove } from '../core/yotsy/rules'
import {
  lowerSubtotal,
  openCategories,
  playerTotal,
  scoreWithJoker,
  upperBonus,
  upperSubtotal,
} from '../core/yotsy/score'
import { createYotsyMatch } from '../core/yotsy/state'
import type { YotsyCategory, YotsyDie, YotsyMove, YotsyState, YotsyVariant } from '../core/yotsy/types'
import { yotsyTip, yotsyVariantLabel } from '../core/yotsy/variants'
import { Loading, ResultPanel, Seat, TableHeader, TurnBanner } from './ParlorTable'
import { seatName, tableLine } from './parlorTableText'

export type YotsyBoardController = {
  state: YotsyState
  localIndex: number
  aiThinking?: boolean
  submit: (move: YotsyMove) => { ok: true } | { ok: false; error: string }
  newMatch?: () => void
  onChange?: (cb: () => void) => () => void
}

type Props = {
  yourName: string
  variant: YotsyVariant
  playerCount?: number
  onExit: () => void
  controller?: YotsyBoardController | null
}

const PIP_MAP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

function DieFace({
  die,
  rolling,
  waiting,
  colored,
  onClick,
}: {
  die: YotsyDie
  rolling?: boolean
  waiting?: boolean
  colored?: boolean
  onClick?: () => void
}) {
  const pips = waiting ? [] : (PIP_MAP[die.value] ?? [4])
  const color = colored && !waiting ? dieColor(die.value) : null
  const cls = [
    'yotsy-die',
    die.held ? 'is-held' : '',
    rolling && !die.held ? 'is-rolling' : '',
    waiting ? 'is-waiting' : '',
    onClick ? 'is-clickable' : '',
    color ? `is-${color}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const aria = waiting
    ? 'Unrolled die'
    : `Die ${die.value}${color ? `, ${color}` : ''}${die.held ? ', held' : ''}`
  const body = (
    <span className="yotsy-die-face" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <span
          key={i}
          className={`yotsy-pip${pips.includes(i) ? ' is-on' : ''}${color ? ` is-${color}` : ''}`}
        />
      ))}
    </span>
  )
  return (
    <div className="yo-die-wrap">
      {onClick ? (
        <button type="button" className={cls} onClick={onClick} aria-label={aria} aria-pressed={die.held}>
          {body}
        </button>
      ) : (
        <div className={cls} role="img" aria-label={aria}>
          {body}
        </div>
      )}
      <span className={`yo-hold${die.held ? ' is-held' : ''}`} aria-hidden>
        {die.held ? 'Held' : onClick ? 'Hold' : ''}
      </span>
    </div>
  )
}

export function YotsyBoard({ yourName, variant, playerCount = 2, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<YotsyState | null>(null)
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [rolling, setRolling] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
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
    let cur = createYotsyMatch(names, computers, variant)
    setFallback(cur)
    fallbackRef.current = cur
    void (async () => {
      setAiThinking(true)
      cur = await pumpYotsyBots(cur, {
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
  const matchOver = state?.phase === 'matchEnd'
  const yourTurn = state != null && state.current === localIndex && state.phase === 'play'
  const actingName = state?.players[state.current]?.name ?? 'Someone'
  const gameVariant = state?.config.variant ?? variant
  const boxes = turnsNeeded(gameVariant)
  const colored = gameVariant === 'kismet'
  const lower = lowerCategories(gameVariant)

  const resumeFallback = (next: YotsyState) => {
    setFallback(next)
    fallbackRef.current = next
    const gen = ++pumpGen.current
    void pumpYotsyBots(next, {
      isCancelled: () => gen !== pumpGen.current,
      onThinking: setAiThinking,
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

  const play = (move: YotsyMove) => {
    setErr('')
    setViewing(null)
    const doSubmit = () => {
      if (controller) {
        const res = controller.submit(move)
        if (!res.ok) setErr(res.error)
        return
      }
      const cur = fallbackRef.current
      if (!cur) return
      const res = applyYotsyMove(cur, move)
      if (!res.ok) {
        setErr(res.error)
        return
      }
      resumeFallback(res.state)
    }

    if (move.t === 'roll') {
      setRolling(true)
      window.setTimeout(() => {
        setRolling(false)
        doSubmit()
      }, 650)
      return
    }
    doSubmit()
  }

  const previews = useMemo(() => {
    if (!state || !you || !yourTurn || !state.hasRolled) return null
    const vals = state.dice.map((d) => d.value)
    const served = state.rollsLeft === 2
    const map = new Map<YotsyCategory, number>()
    for (const c of openCategories(you.card, gameVariant)) {
      map.set(c, scoreWithJoker(vals, c, you.card, gameVariant, { served }))
    }
    return map
  }, [state, you, yourTurn, tick, gameVariant])

  if (!state || !you) return <Loading text="Shaking the cup…" onExit={onExit} />

  const lastScore = [...state.log].reverse().find((l) => l.includes(' scores '))
  const status = state.hasRolled ? state.lastMessage || '' : lastScore || state.lastMessage || ''
  const ranked = [...state.players].sort(
    (a, b) => playerTotal(b, gameVariant) - playerTotal(a, gameVariant),
  )
  const topScore = playerTotal(ranked[0]!, gameVariant)
  const leaderId =
    topScore > 0 && (!ranked[1] || playerTotal(ranked[1], gameVariant) < topScore) ? ranked[0]!.id : null
  const showUpperBonus = hasUpperBonus(gameVariant)
  const showFiveBonus = hasFiveKindBonus(gameVariant)
  const bonusLabel = gameVariant === 'kismet' ? 'Bonus (63/71/78)' : 'Bonus (63+)'
  const fiveBonusLabel = gameVariant === 'kismet' ? 'Kismet bonus' : 'Yotsy bonus'
  const viewIndex = viewing != null && state.players[viewing] ? viewing : localIndex
  const viewed = state.players[viewIndex]!
  const ownCard = viewIndex === localIndex
  const canHold = yourTurn && state.hasRolled && state.rollsLeft > 0 && !rolling
  const turnNo = Math.min(boxes, Math.max(1, state.players[state.current]!.turnsDone + 1))
  const winner = state.players.find((p) => p.id === state.winnerId)
  const newMatch = controller
    ? controller.newMatch
    : () =>
        resumeFallback(
          createYotsyMatch(
            state.players.map((p) => p.name),
            state.players.map((p) => p.isComputer),
            gameVariant,
          ),
        )

  const renderCardCol = (cats: YotsyCategory[], title: 'Upper' | 'Lower') => (
    <div className="yo-col">
      <h3>{title}</h3>
      {cats.map((c) => {
        const filled = viewed.card[c]
        const open = filled == null
        const preview = ownCard ? previews?.get(c) : undefined
        const canScore = ownCard && yourTurn && state.hasRolled && open && !rolling
        const label = categoryLabel(c, gameVariant)
        const cls = [
          'yo-box',
          open ? '' : 'is-filled',
          filled === 0 ? 'is-scratched' : '',
          canScore ? 'is-open' : '',
          canScore && preview === 0 ? 'is-zero' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <button
            key={c}
            type="button"
            className={cls}
            disabled={!canScore}
            aria-label={
              canScore ? `Score ${label} for ${preview ?? 0}` : `${label}: ${filled ?? 'empty'}`
            }
            onClick={() => play({ t: 'score', category: c })}
          >
            <span>{label}</span>
            <strong>{filled != null ? filled : preview != null ? `+${preview}` : '—'}</strong>
          </button>
        )
      })}
      {title === 'Upper' ? (
        <>
          <div className="yo-box is-meta">
            <span>Upper subtotal</span>
            <strong>{upperSubtotal(viewed.card)}</strong>
          </div>
          {showUpperBonus ? (
            <div className="yo-box is-meta">
              <span>{bonusLabel}</span>
              <strong>{upperBonus(viewed.card, gameVariant)}</strong>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="yo-box is-meta">
            <span>Lower subtotal</span>
            <strong>{lowerSubtotal(viewed.card, gameVariant)}</strong>
          </div>
          {showFiveBonus ? (
            <div className="yo-box is-meta">
              <span>{fiveBonusLabel}</span>
              <strong>{viewed.yahtzeeBonuses}</strong>
            </div>
          ) : null}
        </>
      )}
    </div>
  )

  return (
    <div className="pt-root yo-root">
      <TableHeader
        title={yotsyVariantLabel(gameVariant)}
        meta={`Turn ${turnNo} of ${boxes} · ${state.players.length} player${state.players.length === 1 ? '' : 's'}`}
        tip={yotsyTip(gameVariant)}
      />

      <TurnBanner
        mine={yourTurn}
        error={err}
        title={
          matchOver
            ? 'Match over'
            : yourTurn
              ? !state.hasRolled
                ? 'Your turn — roll the dice'
                : state.rollsLeft > 0
                  ? 'Hold dice, roll again, or pick a score'
                  : 'Pick a score box'
              : thinking
                ? `${actingName} is playing…`
                : `${actingName}'s turn`
        }
        detail={matchOver ? '' : status}
      />

      <div className="yo-body">
        <div className="yo-left">
          {matchOver ? (
            <ResultPanel
              title={`${winner?.name ?? 'Someone'} wins`}
              note={
                gameVariant === 'generala' && state.lastMessage?.includes('servida')
                  ? state.lastMessage
                  : `${winner ? playerTotal(winner, gameVariant) : 0} points`
              }
            >
              {newMatch ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setViewing(null)
                    newMatch()
                  }}
                >
                  New match
                </button>
              ) : null}
              <button type="button" className="btn ghost" onClick={onExit}>
                Leave table
              </button>
            </ResultPanel>
          ) : (
            <section className="yo-tray" aria-label="Dice">
              <div className="yo-dice">
                {state.dice.map((d) => (
                  <DieFace
                    key={d.id}
                    die={d}
                    rolling={rolling}
                    waiting={!state.hasRolled && !rolling}
                    colored={colored}
                    onClick={canHold ? () => play({ t: 'toggleHold', dieId: d.id }) : undefined}
                  />
                ))}
              </div>
              <div className="yo-rolls" aria-label={`${state.rollsLeft} rolls left`}>
                {[0, 1, 2].map((i) => (
                  <i key={i} className={i < state.rollsLeft ? 'is-on' : ''} />
                ))}
                <span>
                  {state.rollsLeft} roll{state.rollsLeft === 1 ? '' : 's'} left
                </span>
              </div>
              <button
                type="button"
                className="btn primary yo-roll"
                disabled={!yourTurn || state.rollsLeft <= 0 || rolling}
                onClick={() => play({ t: 'roll' })}
              >
                {rolling
                  ? 'Rolling…'
                  : !yourTurn
                    ? `${actingName}'s dice`
                    : state.hasRolled
                      ? state.rollsLeft > 0
                        ? 'Roll again'
                        : 'No rolls left'
                      : 'Roll dice'}
              </button>
              <p className="pt-note">
                {colored
                  ? '1 and 6 are black · 2 and 5 red · 3 and 4 green. Tap a die to hold it.'
                  : 'Tap a die to hold it. Roll up to three times, then tap a score box.'}
              </p>
            </section>
          )}

          <div className="pt-seats" aria-label="Match scores">
            {state.players.map((p, pi) => (
              <Seat
                key={p.id}
                name={seatName(p.name, pi === localIndex)}
                score={playerTotal(p, gameVariant)}
                scoreLabel="Total points"
                detail={`${p.turnsDone} of ${boxes} boxes filled`}
                turn={!matchOver && state.current === pi}
                winner={matchOver && p.id === state.winnerId}
                tags={!matchOver && p.id === leaderId ? ['Lead'] : []}
                selected={state.players.length > 1 && pi === viewIndex}
                onClick={state.players.length > 1 ? () => setViewing(pi === localIndex ? null : pi) : undefined}
              />
            ))}
          </div>
          {state.players.length > 1 ? (
            <p className="pt-note">Tap a player to see their scorecard.</p>
          ) : null}
        </div>

        <section className="pt-panel" aria-label="Scorecard">
          <div className="yo-card-head">
            <h3>{ownCard ? 'Your scorecard' : `${viewed.name}'s scorecard`}</h3>
            {ownCard ? (
              previews ? <span className="pt-note">Gold boxes are open</span> : null
            ) : (
              <button type="button" className="btn ghost" onClick={() => setViewing(null)}>
                Back to yours
              </button>
            )}
          </div>
          <div className="yo-card">
            {renderCardCol(UPPER_CATEGORIES, 'Upper')}
            {renderCardCol(lower, 'Lower')}
          </div>
          <div className="yo-box is-total">
            <span>Total</span>
            <strong>{playerTotal(viewed, gameVariant)}</strong>
          </div>
          {lastScore && state.hasRolled && !matchOver ? (
            <p className="pt-note">{tableLine(lastScore)}</p>
          ) : null}
        </section>
      </div>
    </div>
  )
}
