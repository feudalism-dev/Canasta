import type { CodeMasterVariant } from '../core/codemaster/types'
import { codeMasterTip, codeMasterVariantOptions } from '../core/codemaster/variants'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  variant: CodeMasterVariant
  onVariant: (v: CodeMasterVariant) => void
  onStartSolo: () => void
  disabled?: boolean
  busy?: boolean
}

export function CodeMasterSetup({
  playerCount,
  onPlayerCount,
  variant,
  onVariant,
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
      <button type="button" disabled={lockStart} onClick={onStartSolo}>
        Start solo vs bots
      </button>
      <p style={{ fontSize: '0.8rem', opacity: 0.75, margin: 0 }}>
        {codeMasterTip(variant)} First to crack the shared secret wins. Use{' '}
        <strong>Quit to Menu</strong> anytime.
      </p>
    </div>
  )
}
