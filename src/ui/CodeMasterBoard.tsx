import { useMemo, useState } from 'react'
import type {
  CodeMasterMove,
  CodeMasterState,
  CodeMasterSymbol,
  CodeMasterVariant,
} from '../core/codemaster/types'
import { codeMasterVariantLabel, symbolLabel } from '../core/codemaster/variants'
import '../styles/codemaster.css'

type Props = {
  state: CodeMasterState
  localPlayerId: string
  onMove: (move: CodeMasterMove) => void
  onNewMatch?: () => void
  onLeave?: () => void
  error?: string | null
}

function pegClass(symbol: CodeMasterSymbol | null | undefined, variant: CodeMasterVariant): string {
  if (!symbol) return 'cm-peg empty'
  if (variant === 'cipher' || variant === 'digits') {
    const kind = /[0-9]/.test(symbol) ? 'digit' : 'letter'
    return `cm-peg sym-${kind}`
  }
  return `cm-peg sym-${symbol}`
}

/** Stable scramble so key-peg holes never line up with code slots. */
function scrambleMarks(
  cells: Array<'exact' | 'near' | 'blank'>,
  seed: number,
): Array<'exact' | 'near' | 'blank'> {
  const out = cells.slice()
  let s = (seed ^ (out.length * 2654435761)) >>> 0
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    const j = s % (i + 1)
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  return out
}

function MarkGrid({
  exact,
  near,
  slots,
  seed = 0,
}: {
  exact: number
  near: number
  slots: number
  seed?: number
}) {
  // Counts only — pin placement is scrambled and does not map to code positions.
  const cells: Array<'exact' | 'near' | 'blank'> = []
  for (let i = 0; i < exact; i++) cells.push('exact')
  for (let i = 0; i < near; i++) cells.push('near')
  while (cells.length < slots) cells.push('blank')
  const shown = scrambleMarks(cells, seed + exact * 17 + near * 31)
  return (
    <div
      className="cm-marks"
      aria-label={`${exact} black, ${near} white — pin positions do not match code slots`}
      title={`${exact} black · ${near} white (order unrelated to slots)`}
    >
      {shown.map((k, i) => (
        <span key={i} className={`cm-mark ${k}`} />
      ))}
    </div>
  )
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
  const myTurn =
    state.phase === 'play' &&
    state.players[state.current]?.id === localPlayerId &&
    !me?.eliminated
  const slots = state.config.slots
  const [draft, setDraft] = useState<(CodeMasterSymbol | null)[]>(() =>
    Array.from({ length: slots }, () => null),
  )
  const [brush, setBrush] = useState<CodeMasterSymbol>(state.config.alphabet[0]!)

  // Keep draft length in sync if variant changes via new match
  const draftSlots = useMemo(() => {
    if (draft.length === slots) return draft
    return Array.from({ length: slots }, (_, i) => draft[i] ?? null)
  }, [draft, slots])

  const setSlot = (i: number, symbol: CodeMasterSymbol | null) => {
    const next = [...draftSlots]
    next[i] = symbol
    setDraft(next)
  }

  const submit = () => {
    if (!myTurn || !me) return
    if (draftSlots.some((s) => !s)) return
    onMove({
      type: 'submitGuess',
      playerId: localPlayerId,
      code: draftSlots as CodeMasterSymbol[],
    })
    setDraft(Array.from({ length: slots }, () => null))
  }

  const viewer = me ?? state.players[0]!
  const emptyRows = Math.max(0, state.config.maxGuesses - viewer.guesses.length)

  return (
    <div className="cm-root">
      <div className="cm-header">
        <h2>Code Master · {codeMasterVariantLabel(state.config.variant)}</h2>
        <div className="cm-msg">{error || state.lastMessage}</div>
        {onLeave ? (
          <button type="button" className="cm-quit" onClick={onLeave}>
            Quit to Menu
          </button>
        ) : null}
      </div>

      <div className="cm-layout">
        <div className="cm-board">
          <div className="cm-legend" aria-label="Peg legend">
            <span className="cm-legend-item">
              <span className="cm-mark exact" /> Black = that many right symbol + right slot
            </span>
            <span className="cm-legend-item">
              <span className="cm-mark near" /> White = that many right symbol, wrong slot
            </span>
            <span className="cm-legend-item">Pin positions do not match code slots</span>
            {!state.config.house.allowDuplicates ? (
              <span className="cm-legend-item">House: no duplicate symbols</span>
            ) : null}
          </div>
          <div className="cm-rows">
            {viewer.guesses.map((g, gi) => (
              <div className="cm-row" key={`g-${gi}`}>
                <span className="cm-row-num">{gi + 1}</span>
                <div className="cm-pegs">
                  {g.code.map((s, i) => (
                    <span
                      key={i}
                      className={pegClass(s, state.config.variant)}
                      title={symbolLabel(s, state.config.variant)}
                    >
                      {state.config.variant === 'cipher' || state.config.variant === 'digits'
                        ? s
                        : ''}
                    </span>
                  ))}
                </div>
                <MarkGrid exact={g.exact} near={g.near} slots={slots} seed={gi + 1} />
              </div>
            ))}
            {Array.from({ length: emptyRows }, (_, i) => (
              <div className="cm-row" key={`e-${i}`}>
                <span className="cm-row-num">{viewer.guesses.length + i + 1}</span>
                <div className="cm-pegs">
                  {Array.from({ length: slots }, (_, si) => (
                    <span key={si} className="cm-peg empty" />
                  ))}
                </div>
                <MarkGrid exact={0} near={0} slots={slots} />
              </div>
            ))}
          </div>

          {state.phase === 'play' && myTurn ? (
            <div className="cm-draft">
              <div className="cm-draft-label">Your guess</div>
              <div className="cm-pegs cm-draft-slots">
                {draftSlots.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSlot(i, brush)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setSlot(i, null)
                    }}
                    title="Click to place · right-click to clear"
                  >
                    <span className={pegClass(s, state.config.variant)}>
                      {s &&
                      (state.config.variant === 'cipher' || state.config.variant === 'digits')
                        ? s
                        : ''}
                    </span>
                  </button>
                ))}
              </div>
              <div className="cm-palette" role="listbox" aria-label="Symbols">
                {state.config.alphabet.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    className={brush === sym ? 'is-on' : ''}
                    onClick={() => setBrush(sym)}
                    title={symbolLabel(sym, state.config.variant)}
                  >
                    <span className={pegClass(sym, state.config.variant)}>
                      {state.config.variant === 'cipher' || state.config.variant === 'digits'
                        ? sym
                        : ''}
                    </span>
                  </button>
                ))}
              </div>
              <div className="cm-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={draftSlots.some((s) => !s)}
                  onClick={submit}
                >
                  Submit guess
                </button>
                <button
                  type="button"
                  onClick={() => setDraft(Array.from({ length: slots }, () => null))}
                >
                  Clear
                </button>
              </div>
            </div>
          ) : null}

          {state.phase === 'gameEnd' ? (
            <div className="cm-secret">
              <div className="cm-draft-label">Secret</div>
              <div className="cm-pegs">
                {state.secret.map((s, i) => (
                  <span key={i} className={pegClass(s, state.config.variant)}>
                    {state.config.variant === 'cipher' || state.config.variant === 'digits'
                      ? s
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <aside className="cm-side">
          <h3>Players</h3>
          <ul className="cm-scores">
            {state.players.map((p, idx) => (
              <li
                key={p.id}
                className={[
                  idx === state.current && state.phase === 'play' ? 'is-turn' : '',
                  p.eliminated ? 'is-out' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <strong>
                  {p.name}
                  {p.id === localPlayerId ? ' (you)' : ''}
                  {p.id === state.winnerId ? ' ★' : ''}
                </strong>
                <span>
                  {p.guesses.length}/{state.config.maxGuesses} guesses
                  {p.eliminated ? ' · out' : ''}
                </span>
              </li>
            ))}
          </ul>

          {state.phase === 'gameEnd' ? (
            <div className="cm-end-actions">
              {onNewMatch ? (
                <button type="button" className="primary" onClick={onNewMatch}>
                  New match
                </button>
              ) : null}
              {onLeave ? (
                <button type="button" className="cm-quit" onClick={onLeave}>
                  Quit to Menu
                </button>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  )
}
