import { MATCH_TARGETS, rowShamBoVariantOptions } from '../core/rowshambo/variants'
import type { RowShamBoVariant } from '../core/rowshambo/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: RowShamBoVariant
  playTo: number
  disabled?: boolean
  onChange: (v: RowShamBoVariant) => void
  onPlayTo: (n: number) => void
}

export function RowShamBoVariantSelect({ value, playTo, disabled, onChange, onPlayTo }: Props) {
  return (
    <>
      <VariantChoices value={value} options={rowShamBoVariantOptions()} disabled={disabled} onChange={onChange} />
      <label className="field">
        <span>Match to</span>
        <select
          value={playTo}
          disabled={disabled}
          onChange={(e) => onPlayTo(Number(e.target.value))}
        >
          {MATCH_TARGETS.map((n) => (
            <option key={n} value={n}>
              {n} points
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
