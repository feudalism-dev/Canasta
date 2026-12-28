import { yotsyVariantOptions } from '../core/yotsy/variants'
import type { YotsyVariant } from '../core/yotsy/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: YotsyVariant
  disabled?: boolean
  onChange: (v: YotsyVariant) => void
}

export function YotsyVariantSelect(props: Props) {
  return <VariantChoices {...props} options={yotsyVariantOptions()} />
}
