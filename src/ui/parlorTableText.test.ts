import { describe, expect, it } from 'vitest'
import { seatName, tableLine } from './parlorTableText'

describe('parlor table text', () => {
  it('fixes verbs after the default You name', () => {
    expect(tableLine('Hand 1 — Classic Ichi. You leads.')).toBe('Hand 1 — Classic Ichi. You lead.')
    expect(tableLine("You hits on You's meld.")).toBe('You hit on your meld.')
    expect(tableLine('Brass draws.')).toBe('Brass draws.')
  })

  it('only tags named local players', () => {
    expect(seatName('You', true)).toBe('You')
    expect(seatName('Ann', true)).toBe('Ann (you)')
  })
})
