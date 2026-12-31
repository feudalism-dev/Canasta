import type { CodeMasterConfig, CodeMasterHouse, CodeMasterVariant } from './types'

export const DEFAULT_CODEMASTER_HOUSE: CodeMasterHouse = {
  allowDuplicates: false,
}

const CLASSIC_COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange']
const DELUXE_COLORS = [
  'red',
  'blue',
  'green',
  'yellow',
  'purple',
  'orange',
  'cyan',
  'pink',
]
const CIPHER_ALPHABET = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
]
const DIGIT_ALPHABET = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

export function codeMasterVariantLabel(v: CodeMasterVariant): string {
  if (v === 'deluxe') return 'Deluxe'
  if (v === 'cipher') return 'Cipher'
  if (v === 'digits') return 'Digits'
  return 'Classic'
}

export function codeMasterTip(v: CodeMasterVariant): string {
  if (v === 'deluxe') return '8 colors, 5 slots — a tougher board.'
  if (v === 'cipher') return 'Letters A–F mixed with digits 0–9.'
  if (v === 'digits') return 'Digits 0–9 across 6 slots.'
  return 'Classic 6 colors and 4 pegs.'
}

export function codeMasterVariantOptions(): {
  value: CodeMasterVariant
  label: string
  ready: boolean
}[] {
  return [
    { value: 'classic', label: 'Classic', ready: true },
    { value: 'deluxe', label: 'Deluxe', ready: true },
    { value: 'cipher', label: 'Cipher', ready: true },
    { value: 'digits', label: 'Digits', ready: true },
  ]
}

export function codeMasterConfig(
  variant: CodeMasterVariant,
  playerCount: number,
  house: Partial<CodeMasterHouse> = {},
): CodeMasterConfig {
  const n = Math.max(1, Math.min(4, Math.floor(playerCount) || 1))
  const resolvedHouse: CodeMasterHouse = {
    ...DEFAULT_CODEMASTER_HOUSE,
    ...house,
  }
  if (variant === 'deluxe') {
    return {
      variant,
      playerCount: n,
      slots: 5,
      maxGuesses: 12,
      alphabet: [...DELUXE_COLORS],
      house: resolvedHouse,
      mode: 'race',
    }
  }
  if (variant === 'cipher') {
    return {
      variant,
      playerCount: n,
      slots: 5,
      maxGuesses: 12,
      alphabet: [...CIPHER_ALPHABET],
      house: resolvedHouse,
      mode: 'race',
    }
  }
  if (variant === 'digits') {
    return {
      variant,
      playerCount: n,
      slots: 6,
      maxGuesses: 12,
      alphabet: [...DIGIT_ALPHABET],
      house: resolvedHouse,
      mode: 'race',
    }
  }
  return {
    variant: 'classic',
    playerCount: n,
    slots: 4,
    maxGuesses: 10,
    alphabet: [...CLASSIC_COLORS],
    house: resolvedHouse,
    mode: 'race',
  }
}

export function symbolLabel(symbol: string, variant: CodeMasterVariant): string {
  if (variant === 'cipher' || variant === 'digits') return symbol
  return symbol.charAt(0).toUpperCase() + symbol.slice(1)
}
