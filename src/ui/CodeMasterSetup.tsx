import type { CodeMasterHouse, CodeMasterVariant } from '../core/codemaster/types'
import { codeMasterTip, codeMasterVariantOptions } from '../core/codemaster/variants'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  variant: CodeMasterVariant
  onVariant: (v: CodeMasterVariant) => void
  house: CodeMasterHouse
  onHouse: (h: CodeMasterHouse) => void
  onStartSolo: () => void
  disabled?: boolean
  busy?: boolean
}

export function CodeMasterSetup({
  playerCount,
  onPlayerCount,
  variant,
  onVariant,
  house,
  onHouse,
  onStartSolo,
  disabled,
  busy,
}: Props) {
  const lockFields = Boolean(disabled)
  const lockStart = Boolean(disabled || busy)
  return (
    <div className="cm-setup" style={{ display: 'grid', gap: '0.6rem', maxWidth: 380 }}>
      <label>
        Variant{' '}
        <select
          value={variant}
          disabled={lockFields}
          onChange={(e) => onVariant(e.target.value as CodeMasterVariant)}
        >
          {codeMasterVariantOptions().map((o) => (
            <option key={o.value} value={o.value} disabled={!o.ready}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Players (you + bots){' '}
        <select
          value={playerCount}
          disabled={lockFields}
          onChange={(e) => onPlayerCount(Number(e.target.value))}
        >
          <option value={1}>1</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
          <option value={4}>4</option>
        </select>
      </label>
      <fieldset
        disabled={lockFields}
        style={{ border: '1px solid rgba(212,175,110,0.35)', borderRadius: 4, padding: '0.45rem 0.55rem' }}
      >
        <legend style={{ fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          House rules
        </legend>
        <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
          <input
            type="checkbox"
            checked={house.allowDuplicates}
            onChange={(e) => onHouse({ ...house, allowDuplicates: e.target.checked })}
          />
          Allow the same symbol more than once in the code
        </label>
      </fieldset>
      <button type="button" disabled={lockStart} onClick={onStartSolo}>
        Start solo vs bots
      </button>
      <p style={{ fontSize: '0.8rem', opacity: 0.75, margin: 0 }}>
        {codeMasterTip(variant)} Black/white counts only — pin order does not match slots.
        Black = right symbol in the right slot. White =
        right symbol, wrong slot. Faster cracks score higher on the local high-score board.
        Use <strong>Quit to Menu</strong> anytime.
      </p>
    </div>
  )
}
