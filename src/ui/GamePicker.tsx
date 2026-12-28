import { GAME_FAMILIES, familyAdSrc, familyLabel, type GameFamily } from '../core/family'

type Props = {
  owned: Set<GameFamily>
  busy?: boolean
  onPick: (family: GameFamily) => void
  /** Fired when a gray / not-registered card is tapped (so we can show why nothing started). */
  onLockedPick?: (family: GameFamily) => void
}

export function GamePicker({ owned, busy = false, onPick, onLockedPick }: Props) {
  const open = GAME_FAMILIES.filter((f) => owned.has(f))
  const locked = GAME_FAMILIES.filter((f) => !owned.has(f))
  const card = (fam: GameFamily) => {
    const unlocked = owned.has(fam)
    const label = familyLabel(fam)
    return (
      <button
        key={fam}
        type="button"
        className={`game-picker-card${unlocked ? '' : ' is-locked'}`}
        disabled={busy}
        aria-disabled={!unlocked || busy}
        aria-label={unlocked ? `Play ${label}` : `${label} — not registered`}
        title={unlocked ? label : `${label} — not registered on this account`}
        onClick={() => {
          if (busy) return
          if (!unlocked) {
            onLockedPick?.(fam)
            return
          }
          onPick(fam)
        }}
      >
        <img src={familyAdSrc(fam)} alt="" draggable={false} />
        <span className="game-picker-label">{label}</span>
        {!unlocked ? <span className="game-picker-lock">Locked</span> : null}
      </button>
    )
  }
  return (
    <>
      {open.length ? (
        <div className={`game-picker${open.length > 12 ? ' is-many' : ''}`} role="group" aria-label="Available games">
          {open.map(card)}
        </div>
      ) : null}
      {locked.length ? (
        <section className="lb-locked">
          <h2>Not registered on this table</h2>
          <div className="game-picker is-locked-list" role="group" aria-label="Unregistered games">
            {locked.map(card)}
          </div>
        </section>
      ) : null}
    </>
  )
}
