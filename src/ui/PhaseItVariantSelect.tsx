import { phaseItVariantOptions } from '../core/phaseit/variants'
import type { PhaseItVariant } from '../core/phaseit/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: PhaseItVariant
  disabled?: boolean
  onChange: (v: PhaseItVariant) => void
}

export function PhaseItVariantSelect(props: Props) {
  return <VariantChoices {...props} options={phaseItVariantOptions()} />
}
