import { ichiVariantOptions } from '../core/ichi/variants'
import type { IchiVariant } from '../core/ichi/types'
import { VariantChoices } from './VariantChoices'

type Props = {
  value: IchiVariant
  disabled?: boolean
  onChange: (v: IchiVariant) => void
}

export function IchiVariantSelect(props: Props) {
  return <VariantChoices {...props} options={ichiVariantOptions()} />
}
