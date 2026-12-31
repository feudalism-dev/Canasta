import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { breakerMatchScore, breakerScoreForPlayer } from '../core/codemaster/score'
import type {
  CodeMasterMove,
  CodeMasterState,
  CodeMasterSymbol,
  CodeMasterVariant,
} from '../core/codemaster/types'
import { codeMasterVariantLabel, symbolLabel } from '../core/codemaster/variants'
import {
  loadCodeMasterHighScores,
  recordCodeMasterHighScore,
  type CodeMasterHighScoreEntry,
} from './codemasterHighScores'
import '../styles/codemaster.css'

type Props = {
  state: CodeMasterState
  localPlayerId: string
  onMove: (move: CodeMasterMove) => void
  onNewMatch?: () => void
  onLeave?: () => void
  error?: string | null
}

/** Shape marks so color pegs stay distinguishable without relying on hue alone. */
const COLOR_GLYPHS: Record<string, string> = {
  red: '●',
  blue: '▲',
  green: '■',
  yellow: '◆',
  purple: '★',
  orange: '✚',
  cyan: '▬',
  pink: '✕',
}

function isTextVariant(variant: CodeMasterVariant): boolean {
  return variant === 'cipher' || variant === 'digits'
}

function pegClass(symbol: CodeMasterSymbol | null | undefined, variant: CodeMasterVariant): string {
  if (!symbol) return 'cm-peg empty'
  if (isTextVariant(variant)) {
    const kind = /[0-9]/.test(symbol) ? 'digit' : 'letter'
    return `cm-peg sym-${kind}`
  }
  return `cm-peg sym-${symbol}`
}

function Peg({
  symbol,
  variant,
  hidden,
}: {
  symbol: CodeMasterSymbol | null | undefined
  variant: CodeMasterVariant
  hidden?: boolean
}) {
  const text = isTextVariant(variant)
  return (
    <span
      className={pegClass(symbol, variant)}
      role={symbol && !hidden ? 'img' : undefined}
      aria-label={symbol && !hidden ? symbolLabel(symbol, variant) : undefined}
      aria-hidden={!symbol || hidden ? true : undefined}
    >
      {symbol ? (
        text ? (
          symbol
        ) : (
          <span className="cm-glyph" aria-hidden>
            {COLOR_GLYPHS[symbol] ?? ''}
          </span>
        )
      ) : null}
    </span>
  )
}

function MarkGrid({ exact, near }: { exact: number; near: number }) {
  // Counts only. Black pegs, then white pegs. No hole lines up with a code slot.
  return (
    <div className="cm-feedback" role="img" aria-label={`${exact} black, ${near} white. Key peg order does not match the slots.`}>
      <div className="cm-marks" aria-hidden>
        {Array.from({ length: exact }, (_, i) => (
          <span key={`b${i}`} className="cm-mark exact" />
        ))}
        {Array.from({ length: near }, (_, i) => (
          <span key={`w${i}`} className="cm-mark near" />
        ))}
        {exact + near === 0 ? <span className="cm-mark blank" /> : null}
      </div>
      <span className="cm-counts" aria-hidden>
        <b>{exact}</b> black · <b>{near}</b> white
      </span>
    </div>
  )
}

function emptyDraft(slots: number): (CodeMasterSymbol | null)[] {
  return Array.from({ length: slots }, () => null)
}

function nextEmpty(draft: (CodeMasterSymbol | null)[], from: number): number {
  for (let step = 1; step <= draft.length; step++) {
    const i = (from + step) % draft.length
    if (!draft[i]) return i
  }
  return Math.min(from + 1, draft.length - 1)
}

export function CodeMasterBoard({
  state,
  localPlayerId,
  onMove,
  onNewMatch,
  onLeave,
  error,
}: Props) {
  const me = state.players.find((p) => p.id === localPlayerId)
  const current = state.players[state.current]
  const duel = state.config.mode === 'duel'
  const maker = duel ? state.players[state.makerIndex] : undefined
  const breaker = duel ? state.players[state.makerIndex === 0 ? 1 : 0] : undefined
  const iAmMaker = Boolean(maker && maker.id === localPlayerId)
  const settingCode = duel && state.phase === 'setCode' && iAmMaker
  const myTurn =
    (state.phase === 'play' && current?.id === localPlayerId && !me?.eliminated) || settingCode
  const { slots, variant, alphabet, maxGuesses, house } = state.config
  const [draft, setDraft] = useState<(CodeMasterSymbol | null)[]>(() => emptyDraft(slots))
  const [active, setActive] = useState(0)
  const [highScores, setHighScores] = useState<CodeMasterHighScoreEntry[]>(() =>
    loadCodeMasterHighScores(variant, house.allowDuplicates),
  )
  const recordedEndRef = useRef<number | null>(null)

  const myScore = useMemo(
    () => breakerScoreForPlayer(state, localPlayerId),
    [state, localPlayerId],
  )

  useEffect(() => {
    setHighScores(loadCodeMasterHighScores(variant, house.allowDuplicates))
  }, [variant, house.allowDuplicates])

  useEffect(() => {
    setDraft(emptyDraft(slots))
    setActive(0)
  }, [state.startedAt, state.round, state.phase, slots])

  useEffect(() => {
    if (state.phase !== 'gameEnd') {
      recordedEndRef.current = null
      return
    }
    if (recordedEndRef.current === state.startedAt) return
    recordedEndRef.current = state.startedAt
    if (duel || state.winnerId !== localPlayerId || myScore.points <= 0 || !me) return
    setHighScores(
      recordCodeMasterHighScore({
        name: me.name,
        score: myScore.points,
        guesses: myScore.guessesUsed,
        maxGuesses: myScore.maxGuesses,
        variant: state.config.variant,
        allowDuplicates: state.config.house.allowDuplicates,
        matchId: state.startedAt,
      }),
    )
  }, [state.phase, state.startedAt, state.winnerId, state.config, localPlayerId, myScore, me, duel])

  // Keep draft length in sync if variant changes via new match
  const draftSlots = useMemo(() => {
    if (draft.length === slots) return draft
    return Array.from({ length: slots }, (_, i) => draft[i] ?? null)
  }, [draft, slots])

  const viewer = duel ? (breaker ?? me ?? state.players[0]!) : (me ?? state.players[0]!)
  const used = viewer.guesses.length
  const last = viewer.guesses[used - 1]
  const canDraft =
    settingCode || (state.phase === 'play' && Boolean(me) && !me?.eliminated && used < maxGuesses && (!duel || !iAmMaker))
  const filled = draftSlots.filter(Boolean).length
  const ready = myTurn && filled === slots

  const place = (symbol: CodeMasterSymbol) => {
    if (!house.allowDuplicates && draftSlots.some((d, i) => d === symbol && i !== active)) return
    const next = [...draftSlots]
    next[active] = symbol
    setDraft(next)
    setActive(nextEmpty(next, active))
  }

  const clearSlot = (i: number) => {
    const next = [...draftSlots]
    next[i] = null
    setDraft(next)
    setActive(i)
  }

  const pickSlot = (i: number) => {
    if (i === active && draftSlots[i]) clearSlot(i)
    else setActive(i)
  }

  const clearAll = () => {
    setDraft(emptyDraft(slots))
    setActive(0)
  }

  const reuseLast = () => {
    if (!last) return
    setDraft([...last.code])
    setActive(0)
  }

  const submit = () => {
    if (!ready) return
    onMove({
      type: settingCode ? 'submitCode' : 'submitGuess',
      playerId: localPlayerId,
      code: draftSlots as CodeMasterSymbol[],
    })
    clearAll()
  }

  useEffect(() => {
    if (!canDraft) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, select, textarea, [contenteditable="true"]')) return
      if (isTextVariant(variant)) {
        const key = e.key.toUpperCase()
        if (alphabet.includes(key)) {
          e.preventDefault()
          place(key)
          return
        }
      }
      if (e.key === 'Backspace') {
        e.preventDefault()
        if (draftSlots[active]) clearSlot(active)
        else if (active > 0) clearSlot(active - 1)
        return
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        setActive((i) => (i + (e.key === 'ArrowRight' ? 1 : slots - 1)) % slots)
        return
      }
      if (e.key === 'Enter' && !target?.closest('button')) {
        e.preventDefault()
        submit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const over = state.phase === 'gameEnd'
  const roundOver = state.phase === 'roundEnd'
  const winner = state.players.find((p) => p.id === state.winnerId)
  const won = state.winnerId === localPlayerId
  const secretOpen = over || roundOver || (duel && iAmMaker && state.secret.length === slots)
  const stake = breakerMatchScore({
    cracked: true,
    guessesUsed: used + 1,
    maxGuesses,
    variant,
    allowDuplicates: house.allowDuplicates,
  }).points

  const status = over
    ? 'Match finished'
    : roundOver
      ? 'Round over — the code is revealed.'
      : settingCode
        ? 'Set the secret code.'
        : duel && state.phase === 'setCode'
          ? `${maker?.name ?? 'The code maker'} is setting the code…`
          : myTurn
            ? `Your turn · guess ${used + 1} of ${maxGuesses}`
            : `${current?.name ?? 'Another player'} is guessing…`

  return (
    <div className={`cm-root cm-${variant}`}>
      <header className="cm-header">
        <div className="cm-brand">
          <h2>Code Master</h2>
          <span>
            {codeMasterVariantLabel(variant)} · {slots} slots · {maxGuesses} guesses
            {house.allowDuplicates ? ' · repeats on' : ' · no repeats'}
          </span>
        </div>
        <p className={`cm-msg${error ? ' is-error' : ''}`} role="status">
          {error || status}
        </p>
        {onLeave ? (
          <button type="button" className="cm-quit" onClick={onLeave}>
            Quit to Menu
          </button>
        ) : null}
      </header>

      <div className="cm-layout">
        <section
          className="cm-board"
          aria-label="Your guess board"
          style={{ '--cm-rows': maxGuesses, '--cm-slots': slots } as CSSProperties}
        >
          <div className={`cm-secret${secretOpen ? ' is-open' : ''}`}>
            <span aria-hidden />
            <div className="cm-pegs">
              {secretOpen
                ? state.secret.map((s, i) => <Peg key={i} symbol={s} variant={variant} />)
                : Array.from({ length: slots }, (_, i) => (
                    <span key={i} className="cm-peg is-covered" aria-hidden>
                      ?
                    </span>
                  ))}
            </div>
            <span className="cm-label">{secretOpen ? 'Secret code' : 'Hidden code'}</span>
          </div>

          <ol className="cm-rows">
            {Array.from({ length: maxGuesses }, (_, gi) => {
              const g = viewer.guesses[gi]
              const isNext = canDraft && gi === used
              return (
                <li
                  key={gi}
                  className={[
                    'cm-row',
                    g ? 'is-done' : 'is-empty',
                    isNext ? 'is-next' : '',
                    g && gi === used - 1 ? 'is-latest' : '',
                    g?.exact === slots ? 'is-crack' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="cm-row-num">{gi + 1}</span>
                  <div className="cm-pegs">
                    {Array.from({ length: slots }, (_, i) => (
                      <Peg
                        key={i}
                        symbol={g ? g.code[i] : isNext ? draftSlots[i] : null}
                        variant={variant}
                      />
                    ))}
                  </div>
                  {g ? (
                    <MarkGrid exact={g.exact} near={g.near} />
                  ) : (
                    <span className="cm-row-note">{isNext ? 'Next guess' : ''}</span>
                  )}
                </li>
              )
            })}
          </ol>
        </section>

        <section className="cm-console" aria-label={over ? 'Match result' : 'Build your guess'}>
          {over || roundOver ? (
            <div className={`cm-result${won || (duel && (state.scores[me?.seat ?? 0] ?? 0) > 0) ? ' is-win' : ''}`}>
              <span className="cm-label">{roundOver ? 'Round over' : 'Match over'}</span>
              <h3>
                {duel
                  ? roundOver
                    ? state.roundScore?.cracked
                      ? 'Code cracked'
                      : 'Code held'
                    : winner
                      ? `${winner.name} wins`
                      : 'Tie'
                  : won
                    ? 'Code cracked!'
                    : winner
                      ? `${winner.name} won`
                      : 'Out of guesses'}
              </h3>
              <p className="cm-result-copy">
                {duel && state.roundScore
                  ? `${state.players.find((p) => p.id === state.roundScore?.breakerId)?.name ?? 'Breaker'} ${state.roundScore.breakerPoints} · ${state.players.find((p) => p.id === state.roundScore?.makerId)?.name ?? 'Maker'} ${state.roundScore.makerPoints}. Complexity ${state.roundScore.complexity}.`
                  : won
                    ? `You solved it on guess ${used} of ${maxGuesses}.`
                    : winner
                      ? `${winner.name} solved it in ${winner.guesses.length} guess${winner.guesses.length === 1 ? '' : 'es'}.`
                      : 'The secret code is revealed at the top of the board.'}
              </p>
              {duel ? (
                <div className="cm-score">
                  <strong>
                    {(state.scores[0] ?? 0).toLocaleString()} – {(state.scores[1] ?? 0).toLocaleString()}
                  </strong>
                  <span>
                    {state.players[0]?.name} · {state.players[1]?.name}
                  </span>
                </div>
              ) : won && myScore.points > 0 ? (
                <div className="cm-score">
                  <strong>{myScore.points.toLocaleString()}</strong>
                  <span>
                    points · {myScore.leftoverRows} × {myScore.basePerRow}
                    {myScore.noDupBonus > 0 ? ` + ${myScore.noDupBonus} no-repeats bonus` : ''}
                  </span>
                </div>
              ) : (
                <p className="cm-hint">No score this match. Crack the code to post one.</p>
              )}
              {roundOver ? (
                <div className="cm-actions">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onMove({ type: 'nextRound', playerId: localPlayerId })}
                  >
                    Next round
                  </button>
                </div>
              ) : null}
              <div className="cm-actions">
                {over && onNewMatch ? (
                  <button type="button" className="primary" onClick={onNewMatch}>
                    New match
                  </button>
                ) : null}
                {onLeave ? (
                  <button type="button" onClick={onLeave}>
                    Quit to Menu
                  </button>
                ) : null}
              </div>
            </div>
          ) : canDraft ? (
            <div className="cm-draft">
              <div className="cm-console-head">
                <h3>{settingCode ? 'Set the code' : `Guess ${used + 1}`}</h3>
                <span className="cm-stake">
                  {settingCode ? 'The breaker will not see this' : <>Worth <b>{stake.toLocaleString()}</b> if cracked</>}
                </span>
              </div>

              {last ? (
                <p className="cm-last">
                  Last guess: <b>{last.exact}</b> black, <b>{last.near}</b> white
                </p>
              ) : (
                <p className="cm-last">
                  {house.allowDuplicates
                    ? 'Fill every slot, then submit. Repeats are allowed.'
                    : 'Fill every slot with a different symbol, then submit.'}
                </p>
              )}

              <div className="cm-pegs cm-big cm-draft-slots">
                {draftSlots.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    className={i === active ? 'is-active' : ''}
                    aria-pressed={i === active}
                    aria-label={`Slot ${i + 1}: ${s ? symbolLabel(s, variant) : 'empty'}${
                      i === active && s ? '. Tap again to clear' : ''
                    }`}
                    onClick={() => pickSlot(i)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      clearSlot(i)
                    }}
                  >
                    <Peg symbol={s} variant={variant} hidden />
                  </button>
                ))}
              </div>
              <p className="cm-hint">
                Slot {active + 1} selected.{' '}
                {draftSlots[active] ? 'Tap it again to clear it.' : 'Choose a symbol below.'}
              </p>

              <div
                className={`cm-palette${isTextVariant(variant) ? ' is-text' : ''}`}
                role="group"
                aria-label="Symbols"
              >
                {alphabet.map((sym) => {
                  const taken =
                    !house.allowDuplicates && draftSlots.some((d, i) => d === sym && i !== active)
                  return (
                    <button
                      key={sym}
                      type="button"
                      disabled={taken}
                      aria-label={`Place ${symbolLabel(sym, variant)} in slot ${active + 1}`}
                      onClick={() => place(sym)}
                    >
                      <Peg symbol={sym} variant={variant} hidden />
                    </button>
                  )
                })}
              </div>

              <div className="cm-actions">
                <button type="button" className="primary" disabled={!ready} onClick={submit}>
                  {settingCode ? 'Lock the code' : myTurn ? 'Submit guess' : 'Wait for your turn'}
                </button>
                <button type="button" disabled={!last} onClick={reuseLast}>
                  Reuse last
                </button>
                <button type="button" disabled={filled === 0} onClick={clearAll}>
                  Clear
                </button>
              </div>
              <p className="cm-hint">
                {filled < slots
                    ? `${slots - filled} slot${slots - filled === 1 ? '' : 's'} left to fill.`
                    : 'Ready to submit.'}
              </p>
            </div>
          ) : (
            <div className="cm-result">
              <h3>{duel && state.phase === 'setCode' ? 'Waiting for the code' : 'No guesses left'}</h3>
              <p className="cm-result-copy">
                {duel && state.phase === 'setCode'
                  ? `${maker?.name ?? 'The code maker'} is choosing the secret.`
                  : duel
                    ? `${breaker?.name ?? 'The breaker'} is guessing.`
                    : 'The other players are finishing their boards.'}
              </p>
            </div>
          )}

          <div className="cm-legend" aria-label="Key peg legend">
            <span className="cm-legend-item">
              <span className="cm-mark exact" aria-hidden />
              <span>
                <b>Black</b> right symbol, right slot
              </span>
            </span>
            <span className="cm-legend-item">
              <span className="cm-mark near" aria-hidden />
              <span>
                <b>White</b> right symbol, wrong slot
              </span>
            </span>
            <span className="cm-legend-note">Black pegs first, then white. They are counts. No peg sits in a code slot.</span>
          </div>
        </section>

        <aside className="cm-side">
          <h3 className="cm-label">{duel ? 'Duel' : state.players.length > 1 ? 'Race' : 'Player'}</h3>
          <ul className="cm-scores">
            {state.players.map((p, idx) => {
              const best = p.guesses.reduce((m, g) => Math.max(m, g.exact), 0)
              const turn = idx === state.current && (state.phase === 'play' || state.phase === 'setCode')
              return (
                <li
                  key={p.id}
                  className={[
                    turn ? 'is-turn' : '',
                    p.eliminated ? 'is-out' : '',
                    p.id === state.winnerId ? 'is-winner' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="cm-player-top">
                    <strong>
                      {p.name}
                      {p.id === localPlayerId && p.name !== 'You' ? ' (you)' : ''}
                    </strong>
                    {p.id === state.winnerId ? (
                      <span className="cm-tag">Winner</span>
                    ) : p.eliminated ? (
                      <span className="cm-tag">Out</span>
                    ) : turn ? (
                      <span className="cm-tag">Turn</span>
                    ) : null}
                  </div>
                  <div className="cm-meter" aria-hidden>
                    <i style={{ width: `${(p.guesses.length / maxGuesses) * 100}%` }} />
                  </div>
                  <span>
                    {duel
                      ? `${state.scores[idx] ?? 0} pts · ${idx === state.makerIndex ? 'maker' : 'breaker'}`
                      : `${p.guesses.length}/${maxGuesses} guesses${p.guesses.length > 0 ? ` · best ${best} black` : ''}`}
                  </span>
                </li>
              )
            })}
          </ul>

          {duel ? null : (
            <div className="cm-hi">
              <h3 className="cm-label">High scores</h3>
              <p className="cm-hi-note">
                {codeMasterVariantLabel(variant)}
                {house.allowDuplicates ? ' · repeats on' : ' · no repeats'}
              </p>
              {highScores.length === 0 ? (
                <p className="cm-hi-empty">Crack a code to post a score.</p>
              ) : (
                <ol className="cm-hi-list">
                  {highScores.map((e, i) => (
                    <li
                      key={`${e.at}-${e.score}-${i}`}
                      className={over && e.matchId === state.startedAt ? 'is-new' : ''}
                    >
                      <span className="cm-hi-rank">{i + 1}</span>
                      <span className="cm-hi-name">{e.name}</span>
                      <span className="cm-hi-pts">{e.score.toLocaleString()}</span>
                      <span className="cm-hi-meta">
                        {e.guesses}/{e.maxGuesses}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
