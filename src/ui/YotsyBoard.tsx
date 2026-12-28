import { useEffect, useMemo, useRef, useState } from 'react'
import { pumpYotsyBots } from '../ai/yotsyBot'
import {
  categoryLabel,
  fiveKindCategory,
  hasFiveKindBonus,
  hasUpperBonus,
  lowerCategories,
  turnsNeeded,
  UPPER_CATEGORIES,
  upperFace,
} from '../core/yotsy/categories'
import { dieColor, isYahtzee } from '../core/yotsy/dice'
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
import type { YotsyCategory, YotsyMove, YotsyState, YotsyVariant } from '../core/yotsy/types'
import { yotsyTip, yotsyVariantLabel } from '../core/yotsy/variants'
import { COMPUTER_NAMES } from '../core/tableSeating'
import { Loading } from './ParlorTable'
import { tableLine } from './parlorTableText'
import { yotsyBonusGoal, yotsyHint } from './yotsyText'
import '../styles/yotsy.css'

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

function Pips({ value }: { value: number }) {
  const on = PIP_MAP[value] ?? []
  return (
    <span className="yt-pips" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <i key={i} className={on.includes(i) ? 'on' : ''} />
      ))}
    </span>
  )
}

export function YotsyBoard({ yourName, variant, playerCount = 2, onExit, controller }: Props) {
  const [tick, setTick] = useState(0)
  const [fallback, setFallback] = useState<YotsyState | null>(null)
  const [err, setErr] = useState('')
  const [aiThinking, setAiThinking] = useState(false)
  const [rolling, setRolling] = useState(false)
  const [tumble, setTumble] = useState(0)
  const [scratch, setScratch] = useState<YotsyCategory | null>(null)
  const [callout, setCallout] = useState<number | null>(null)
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
    const names = [yourName || 'You', ...COMPUTER_NAMES].slice(0, playerCount)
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
  const acting = state?.players[state.current]
  const actingName = acting?.name ?? 'Someone'
  const gameVariant = state?.config.variant ?? variant
  const boxes = turnsNeeded(gameVariant)
  const colored = gameVariant === 'kismet'
  const lower = lowerCategories(gameVariant)
  const rollKey = state?.hasRolled ? `${state.round}:${state.rollsLeft}` : ''
  const scoreSeq = state?.lastScore?.seq ?? 0

  useEffect(() => {
    if (!rolling) return
    const id = window.setInterval(() => setTumble((t) => t + 1), 70)
    return () => window.clearInterval(id)
  }, [rolling])

  useEffect(() => {
    setScratch(null)
  }, [rollKey])

  useEffect(() => {
    if (!scoreSeq) return
    setCallout(scoreSeq)
    const id = window.setTimeout(() => setCallout(null), 2200)
    return () => window.clearTimeout(id)
  }, [scoreSeq])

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
    setScratch(null)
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
      }, 550)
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

  const nameOf = (i: number) => (i === localIndex ? 'You' : state.players[i]!.name)
  const total = (i: number) => playerTotal(state.players[i]!, gameVariant)
  const ranked = state.players.map((_, i) => i).sort((a, b) => total(b) - total(a))
  const top = total(ranked[0]!)
  const leaders = ranked.filter((i) => total(i) === top)
  const leader = top > 0 && leaders.length === 1 ? leaders[0]! : null
  const showUpperBonus = hasUpperBonus(gameVariant)
  const showFiveBonus = hasFiveKindBonus(gameVariant)
  const fiveLabel = categoryLabel(fiveKindCategory(gameVariant), gameVariant)
  const canHold = yourTurn && state.hasRolled && state.rollsLeft > 0 && !rolling
  const canRoll = yourTurn && state.rollsLeft > 0 && !rolling
  const heldCount = state.dice.filter((d) => d.held).length
  const turnNo = Math.min(boxes, (acting?.turnsDone ?? 0) + 1)
  const servida = matchOver && gameVariant === 'generala' && Boolean(state.lastMessage?.includes('servida'))
  const winners = servida
    ? [state.players.findIndex((p) => p.id === state.winnerId)]
    : matchOver
      ? leaders
      : []
  const best = previews ? Math.max(0, ...previews.values()) : 0
  const five = state.hasRolled && !rolling && isYahtzee(state.dice.map((d) => d.value))
  const last = state.lastScore
  const lastIndex = last ? state.players.findIndex((p) => p.id === last.playerId) : -1
  const history = state.log.filter((l) => l.includes(' scores ')).slice(-4).reverse()
  const myUpper = upperSubtotal(you.card)
  const goal = yotsyBonusGoal(myUpper, gameVariant)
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

  const status = matchOver
    ? 'Final scores'
    : rolling
      ? 'Rolling…'
      : yourTurn
        ? !state.hasRolled
          ? 'Your turn'
          : state.rollsLeft > 0
            ? 'Hold dice or choose a score'
            : 'Choose a score'
        : thinking
          ? `${actingName} is playing`
          : `${actingName}'s turn`

  const colClass = (i: number) =>
    [
      i === localIndex ? 'is-me' : '',
      !matchOver && i === state.current ? 'is-turn' : '',
      winners.includes(i) ? 'is-win' : '',
    ]
      .filter(Boolean)
      .join(' ')

  const row = (c: YotsyCategory) => {
    const label = categoryLabel(c, gameVariant)
    const face = upperFace(c)
    const preview = previews?.get(c)
    const canScore = preview != null && !rolling
    const armed = scratch === c
    const pick = () => {
      if (!canScore) return
      if (preview === 0 && !armed) {
        setScratch(c)
        return
      }
      play({ t: 'score', category: c })
    }
    return (
      <tr
        key={c}
        className={[
          canScore ? (preview > 0 ? 'is-open' : 'is-zero') : '',
          canScore && preview > 0 && preview === best ? 'is-best' : '',
          armed ? 'is-armed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={canScore ? pick : undefined}
      >
        <th scope="row">
          {face != null ? (
            <span className={`yt-mini${colored ? ` is-${dieColor(face)}` : ''}`}>
              <Pips value={face} />
            </span>
          ) : null}
          <span className="yt-label">{label}</span>
          <small>{armed ? 'Tap again to scratch' : yotsyHint(c, gameVariant)}</small>
        </th>
        {state.players.map((p, i) => {
          const filled = p.card[c]
          const fresh = last?.playerId === p.id && last.category === c
          return (
            <td key={p.id} className={`${colClass(i)}${fresh ? ' is-fresh' : ''}`}>
              {filled != null ? (
                <span className={filled === 0 ? 'yt-ink is-scratched' : 'yt-ink'}>{filled}</span>
              ) : i === localIndex && canScore ? (
                <button
                  type="button"
                  className="yt-pick"
                  aria-label={
                    preview === 0
                      ? armed
                        ? `Confirm scratching ${label} for 0`
                        : `Scratch ${label} for 0`
                      : `Score ${label} for ${preview}`
                  }
                  onClick={(e) => {
                    e.stopPropagation()
                    pick()
                  }}
                >
                  {preview === 0 ? (armed ? '0?' : '0') : `+${preview}`}
                </button>
              ) : null}
            </td>
          )
        })}
      </tr>
    )
  }

  const sumRow = (label: string, fn: (i: number) => number, cls = '') => (
    <tr className={`yt-sum ${cls}`}>
      <th scope="row">{label}</th>
      {state.players.map((p, i) => (
        <td key={p.id} className={colClass(i)}>
          {fn(i)}
        </td>
      ))}
    </tr>
  )

  return (
    <div className={`yt-root yt-${gameVariant}`}>
      <header className="yt-rail">
        <div className="yt-brand">
          <h2>{yotsyVariantLabel(gameVariant)}</h2>
          <span>{matchOver ? 'Match complete' : `Round ${turnNo} of ${boxes}`}</span>
        </div>
        <details className="yt-help">
          <summary>How to play</summary>
          <div>
            <p>{yotsyTip(gameVariant)}</p>
            <p>
              Roll up to three times. Tap a die to hold it, then tap a row on the scorecard. A 0 scratches
              that row and needs a second tap.
            </p>
            {colored ? <p>1 and 6 are black, 2 and 5 are red, 3 and 4 are green.</p> : null}
          </div>
        </details>
      </header>

      <main className="yt-main">
        <section className="yt-table" aria-label="Dice table">
          <div className={`yt-status${yourTurn ? ' is-mine' : ''}`} role="status">
            <strong>{err || status}</strong>
            {five && !matchOver ? <em className="yt-five">{fiveLabel}!</em> : null}
          </div>

          {matchOver ? (
            <div className="yt-result">
              <p className="yt-kicker">{winners.length > 1 ? 'Tie game' : 'Winner'}</p>
              <h3>
                {winners.length > 1
                  ? `${winners.map(nameOf).join(' & ')} tie!`
                  : winners[0] === localIndex
                    ? 'You win!'
                    : `${nameOf(winners[0]!)} wins!`}
              </h3>
              <p className="yt-result-note">
                {servida ? 'Generala servida on the first roll.' : `${top} points`}
              </p>
              <ol className="yt-standings">
                {ranked.map((i) => (
                  <li key={i} className={winners.includes(i) ? 'is-win' : ''}>
                    <span>{nameOf(i)}</span>
                    <b>{total(i)}</b>
                  </li>
                ))}
              </ol>
              <div className="yt-result-actions">
                {newMatch ? (
                  <button type="button" className="yt-btn is-primary" onClick={() => newMatch()}>
                    Play again
                  </button>
                ) : null}
                <button type="button" className="yt-btn" onClick={onExit}>
                  Leave table
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={`yt-tray${yourTurn ? ' is-live' : ''}`}>
                <div className="yt-dice">
                  {state.dice.map((d, i) => {
                    const spinning = rolling && !(state.hasRolled && d.held)
                    const blank = !state.hasRolled && !rolling
                    const value = spinning ? ((tumble * 7 + i * 3) % 6) + 1 : d.value
                    const color = colored && !blank ? dieColor(value) : null
                    const cls = [
                      'yt-die',
                      d.held ? 'is-held' : '',
                      spinning ? 'is-spin' : '',
                      blank ? 'is-blank' : '',
                      color ? `is-${color}` : '',
                      !spinning && !d.held && rollKey ? 'is-land' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                    const aria = blank
                      ? 'Unrolled die'
                      : `Die ${value}${color ? `, ${color}` : ''}${d.held ? ', held' : ''}`
                    const face = blank ? <span className="yt-blank" aria-hidden /> : <Pips value={value} />
                    return (
                      <div key={`${d.id}:${rollKey}`} className={`yt-slot${d.held ? ' is-held' : ''}`}>
                        {canHold ? (
                          <button
                            type="button"
                            className={cls}
                            aria-label={aria}
                            aria-pressed={d.held}
                            onClick={() => play({ t: 'toggleHold', dieId: d.id })}
                          >
                            {face}
                          </button>
                        ) : (
                          <div className={cls} role="img" aria-label={aria}>
                            {face}
                          </div>
                        )}
                        <span className="yt-hold" aria-hidden>
                          {d.held ? 'Held' : canHold ? 'Hold' : ''}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {last && callout === last.seq && lastIndex >= 0 ? (
                  <div key={last.seq} className="yt-callout" role="status">
                    <span>{nameOf(lastIndex)}</span>
                    <strong>{last.points === 0 ? 'Scratched' : `+${last.points + last.bonus}`}</strong>
                    <small>
                      {categoryLabel(last.category, gameVariant)}
                      {last.bonus ? ` · ${last.bonus} bonus` : ''}
                    </small>
                  </div>
                ) : null}
              </div>

              <div className="yt-controls">
                <div className="yt-rolls">
                  <span className="yt-roll-dots" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <i key={i} className={i < state.rollsLeft ? 'on' : ''} />
                    ))}
                  </span>
                  <span>
                    {state.rollsLeft} roll{state.rollsLeft === 1 ? '' : 's'} left
                  </span>
                </div>
                <button
                  type="button"
                  className="yt-btn is-primary yt-roll"
                  disabled={!canRoll || heldCount === 5}
                  onClick={() => play({ t: 'roll' })}
                >
                  {rolling
                    ? 'Rolling…'
                    : !yourTurn
                      ? `Waiting for ${actingName}`
                      : !state.hasRolled
                        ? 'Roll dice'
                        : state.rollsLeft <= 0
                          ? 'No rolls left'
                          : heldCount === 5
                            ? 'All dice held'
                            : heldCount > 0
                              ? `Reroll ${5 - heldCount}`
                              : 'Roll again'}
                </button>
              </div>
            </>
          )}

          {!matchOver && state.players.length > 1 ? (
            <ol className="yt-players" aria-label="Players">
              {state.players.map((p, i) => (
                <li key={p.id} className={i === state.current ? 'is-turn' : ''}>
                  <span>{nameOf(i)}</span>
                  <b>{total(i)}</b>
                  <small>{i === state.current ? 'Playing' : leader === i ? 'In the lead' : `${p.turnsDone}/${boxes} boxes`}</small>
                </li>
              ))}
            </ol>
          ) : null}

          {showUpperBonus && !matchOver ? (
            <div className="yt-bonus">
              <div>
                <span>Your upper bonus</span>
                <b>{goal ? `${myUpper} / ${goal.goal} for +${goal.reward}` : `+${upperBonus(you.card, gameVariant)} earned`}</b>
              </div>
              <i aria-hidden>
                <i style={{ width: `${goal ? Math.min(100, (myUpper / goal.goal) * 100) : 100}%` }} />
              </i>
            </div>
          ) : null}

          {!matchOver ? (
            <ol className="yt-log" aria-label="Recent scores">
              {history.length === 0 ? (
                <li>Scores will appear here.</li>
              ) : (
                history.map((l, i) => <li key={`${state.log.length}-${i}`}>{tableLine(l)}</li>)
              )}
            </ol>
          ) : null}
        </section>

        <section className="yt-sheet" aria-label="Scorecard">
          <table className={`yt-card yt-cols-${state.players.length}`}>
            <thead>
              <tr>
                <th scope="col" className="yt-corner">
                  {previews && !rolling ? 'Tap a row to score' : 'Scorecard'}
                </th>
                {state.players.map((p, i) => (
                  <th key={p.id} scope="col" className={colClass(i)} title={p.name}>
                    <span>{nameOf(i)}</span>
                    <small>
                      {winners.includes(i)
                        ? 'Winner'
                        : !matchOver && i === state.current
                          ? 'Turn'
                          : leader === i
                            ? 'Lead'
                            : `${p.turnsDone}/${boxes}`}
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {UPPER_CATEGORIES.map(row)}
              {sumRow('Upper total', (i) => upperSubtotal(state.players[i]!.card))}
              {showUpperBonus
                ? sumRow(gameVariant === 'kismet' ? 'Bonus · 63 / 71 / 78' : 'Bonus · 63+', (i) =>
                    upperBonus(state.players[i]!.card, gameVariant),
                  )
                : null}
              <tr className="yt-gap" aria-hidden>
                <td colSpan={state.players.length + 1} />
              </tr>
              {lower.map(row)}
              {sumRow('Lower total', (i) => lowerSubtotal(state.players[i]!.card, gameVariant))}
              {showFiveBonus
                ? sumRow(`${gameVariant === 'kismet' ? 'Kismet' : 'Yotsy'} bonus`, (i) => state.players[i]!.yahtzeeBonuses)
                : null}
            </tbody>
            <tfoot>{sumRow('Total', total, 'yt-total')}</tfoot>
          </table>
        </section>
      </main>
    </div>
  )
}
