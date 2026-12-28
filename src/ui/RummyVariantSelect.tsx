import { rummyVariantOptions } from '../core/rummy/variants'
import type { RummyVariant } from '../core/rummy/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: RummyVariant
  disabled?: boolean
  onChange: (v: RummyVariant) => void
}

export function RummyVariantSelect(props: Props) {
  return <VariantChoices {...props} options={rummyVariantOptions()} />
}
