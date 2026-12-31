import type { CodeMasterHouse, CodeMasterVariant } from '../core/codemaster/types'
import { codeMasterTip, codeMasterVariantOptions } from '../core/codemaster/variants'
import '../styles/codemaster.css'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  variant: CodeMasterVariant
  onVariant: (v: CodeMasterVariant) => void
  house: CodeMasterHouse
  onHouse: (h: CodeMasterHouse) => void
  onStartSolo?: () => void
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
    <div className="cm-setup">
      <div className="cm-setup-field">
        <label className="cm-setup-field">
          Variant
          <select
            value={variant}
            disabled={lockFields}
            aria-describedby="cm-variant-tip"
            onChange={(e) => onVariant(e.target.value as CodeMasterVariant)}
          >
            {codeMasterVariantOptions().map((o) => (
              <option key={o.value} value={o.value} disabled={!o.ready}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <span id="cm-variant-tip" className="cm-setup-tip">
          {codeMasterTip(variant)}
        </span>
      </div>
      <label className="cm-setup-field">
        Players
        <select
          value={playerCount}
          disabled={lockFields}
          onChange={(e) => onPlayerCount(Number(e.target.value))}
        >
          <option value={1}>Solo</option>
          <option value={2}>You + 1 bot</option>
          <option value={3}>You + 2 bots</option>
          <option value={4}>You + 3 bots</option>
        </select>
      </label>
      <label className="cm-setup-check">
        <input
          type="checkbox"
          disabled={lockFields}
          checked={house.allowDuplicates}
          onChange={(e) => onHouse({ ...house, allowDuplicates: e.target.checked })}
        />
        Allow repeats (the same symbol more than once)
      </label>
      {onStartSolo ? (
        <button type="button" className="cm-setup-start" disabled={lockStart} onClick={onStartSolo}>
          Start match
        </button>
      ) : null}
      <p className="cm-setup-rules">
        Black key pegs count right symbols in the right slot. White key pegs count right symbols in
        the wrong slot. Key peg order does not match the slots. With two players, one sets the code
        and the other breaks it, then they swap. A faster crack and a harder code both score more.
      </p>
    </div>
  )
}
