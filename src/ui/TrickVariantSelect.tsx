import { trickVariantOptions } from '../core/trick/variants'
import type { TrickVariant } from '../core/trick/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: TrickVariant
  disabled?: boolean
  onChange: (v: TrickVariant) => void
}

export function TrickVariantSelect(props: Props) {
  return <VariantChoices {...props} options={trickVariantOptions()} />
}
