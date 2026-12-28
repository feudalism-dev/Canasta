import { skippoVariantOptions } from '../core/skippo/variants'
import type { SkippoVariant } from '../core/skippo/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: SkippoVariant
  disabled?: boolean
  onChange: (v: SkippoVariant) => void
}

export function SkippoVariantSelect(props: Props) {
  return <VariantChoices {...props} options={skippoVariantOptions()} />
}
