import { buildMeldFromPack, canAddCards, inferMeldRank, isSequenceMeld, validateMeldCards } from '../core/melds'
import { meldCountPoints, rankLabel, suitGlyph, type Card, type MeldRank } from '../core/cards'
import type { MatchState } from '../core/types'
import { initialMeldMinimum } from '../core/variants'
import { CardView } from './CardView'

type Props = {
  state: MatchState
  localIndex: number
  groups: string[][]
  onMeld: () => void
  onAdd: (meldIndex: number, cardIds: string[]) => void
  onDiscard: () => void
  onPass?: () => void
  onClear: () => void
  onDropGroup: (index: number) => void
  onRequestGoOut?: () => void
  partnerName?: string
}

function inspectGroup(ids: string[], hand: Card[], config: MatchState['config']) {
  const cards = ids.map((id) => hand.find((c) => c.id === id)).filter((c): c is Card => Boolean(c))
  const pts = cards.reduce((n, c) => n + meldCountPoints(c), 0)
  const built = buildMeldFromPack(cards, config)
  if (!built.error && isSequenceMeld(built.meld)) {
    return {
      cards,
      pts,
      rank: null as MeldRank | null,
      label: `${suitGlyph(built.meld.suit ?? 'S')} sequence`,
      ok: true,
    }
  }
  const rank = inferMeldRank(cards)
  const err = rank ? validateMeldCards(cards, rank, config) : cards.length ? 'Need a complete set' : 'Empty'
  return { cards, pts, rank, label: null as string | null, ok: !err && Boolean(rank) }
}

export function MeldBuilder({
  state,
  localIndex,
  groups,
  onMeld,
  onAdd,
  onDiscard,
  onPass,
  onClear,
  onDropGroup,
  onRequestGoOut,
  partnerName = 'partner',
}: Props) {
  const me = state.players[localIndex]!
  const team = state.teams[me.team]!
  const need = initialMeldMinimum(state.config, team.score, state.round)
  const inspected = groups.map((ids) => inspectGroup(ids, me.hand, state.config))
  const selected = inspected.flatMap((g) => g.cards)
  const pts = selected.reduce((n, c) => n + meldCountPoints(c), 0)
  const allComplete = inspected.length > 0 && inspected.every((g) => g.ok)
  const canMeld = allComplete && (team.hasInitialMeld || pts >= need)
  // Offer Add per staged group so Ace+7 selected still shows "Add Ace to Aces".
  const addable = inspected.flatMap((g) => {
    if (!g.cards.length) return []
    const ids = g.cards.map((c) => c.id)
    return team.melds
      .map((m, i) => ({ i, m, ids, err: canAddCards(m, g.cards, state.config) }))
      .filter((x) => !x.err)
  })
  const myPlay = state.phase === 'awaitingPlay' && state.currentPlayer === localIndex
  const one = selected.length === 1 && groups.length === 1
  const canPass =
    Boolean(onPass) &&
    state.phase === 'awaitingPlay' &&
    state.currentPlayer === localIndex &&
    me.hand.length === 1
  const canDiscard =
    state.phase === 'awaitingPlay' &&
    state.currentPlayer === localIndex &&
    (one || me.hand.length === 1)
  const stuckGoOutHint =
    team.hasInitialMeld &&
    selected.length > 1 &&
    !canMeld &&
    addable.length > 0 &&
    !canDiscard
  const showStaging = !team.hasInitialMeld && selected.length >= 2
  const meldLabel = !allComplete
    ? 'Meld'
    : inspected.length === 1 && (inspected[0]!.label || inspected[0]!.rank)
      ? inspected[0]!.label
        ? `Meld ${inspected[0]!.cards.length}-card ${inspected[0]!.label}`
        : `Meld ${inspected[0]!.cards.length} ${inspected[0]!.rank === 'WILD' ? 'wilds' : inspected[0]!.rank}`
      : `Meld ${inspected.length} sets`

  return (
    <div className="meld-builder">
      {!team.hasInitialMeld ? (
        <div className={`meter ${pts >= need ? 'is-met' : ''}`}>
          <span>Initial meld</span>
          <div className="meter-bar">
            <i style={{ width: `${Math.min(100, (pts / Math.max(need, 1)) * 100)}%` }} />
          </div>
          <strong>
            {pts} / {need}
          </strong>
        </div>
      ) : null}
      {showStaging ? (
        <div className="proposed">
          <p className="proposed-cap">Private — others cannot see this</p>
          <div className="proposed-row">
            {inspected.map((g, i) => (
              <button
                type="button"
                key={`g-${i}`}
                className={`proposed-set ${g.ok ? 'is-ok' : 'is-short'}`}
                onClick={() => onDropGroup(i)}
                title="Remove this set"
              >
                <div className="proposed-spread">
                  {g.cards.slice(0, 4).map((c) => (
                    <CardView key={c.id} card={c} size="sm" />
                  ))}
                </div>
                <span>
                  {g.ok
                    ? g.label
                      ? `${g.label} · ${g.pts}`
                      : `${g.rank === 'WILD' ? 'Wild' : g.rank} · ${g.pts}`
                    : g.rank
                      ? `${g.rank === 'WILD' ? 'Wild' : rankLabel(g.rank)} · short`
                      : 'Short'}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="builder-actions">
        <span className="builder-note">
          {selected.length
            ? `${selected.length} selected · ${pts} pts`
            : myPlay
              ? 'Tap cards or a rank label to select them.'
              : ''}
        </span>
        <button type="button" className="btn primary" disabled={!canMeld || !myPlay} onClick={onMeld}>
          {meldLabel}
        </button>
        {(myPlay ? addable : []).map((x) => (
          <button
            key={`${x.i}-${x.ids.join(',')}`}
            type="button"
            className="btn secondary"
            onClick={() => onAdd(x.i, x.ids)}
          >
            Add {x.ids.length} to{' '}
            {isSequenceMeld(x.m)
              ? `Run ${x.m.rank}${x.m.suit ? ` ${suitGlyph(x.m.suit)}` : ''}`
              : x.m.rank === 'WILD'
                ? 'wilds'
                : x.m.rank}
          </button>
        ))}
        <button
          type="button"
          className={`btn ${canDiscard && !canMeld && !addable.length ? 'primary' : 'secondary'}`}
          disabled={!canDiscard}
          onClick={onDiscard}
        >
          Discard
        </button>
        {onRequestGoOut ? (
          <button type="button" className="btn secondary" onClick={onRequestGoOut}>
            Ask {partnerName} to go out
          </button>
        ) : null}
        {canPass ? (
          <button type="button" className="btn ghost" onClick={onPass}>
            Pass
          </button>
        ) : null}
        <button type="button" className="btn ghost" disabled={!selected.length} onClick={onClear}>
          Clear
        </button>
      </div>
      {!team.hasInitialMeld && showStaging && !canMeld ? (
        <p className="hint">
          {allComplete
            ? `Need ${need}; these sets are ${pts}. Add another set, or Clear — nothing is on the table yet.`
            : 'Finish each set (two naturals plus a wild, or three naturals). A new rank starts the next set.'}
        </p>
      ) : null}
      {stuckGoOutHint ? (
        <p className="hint">
          Add matching cards to open books first. Closed books cannot take more cards — discard leftovers one at a
          time to go out.
        </p>
      ) : null}
    </div>
  )
}
