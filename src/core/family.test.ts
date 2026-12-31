import { describe, expect, it } from 'vitest'
import { familyHintPresent, familyLabel, normalizeFamily, resolveTableFamily } from './family'

describe('family lock', () => {
  it('defaults unknown to canasta', () => {
    expect(normalizeFamily(undefined)).toBe('canasta')
    expect(normalizeFamily('')).toBe('canasta')
  })

  it('prefers rummy from any hint', () => {
    expect(resolveTableFamily(undefined, 'rummy')).toBe('rummy')
    expect(resolveTableFamily('rummy', 'canasta')).toBe('rummy')
    expect(resolveTableFamily('', '')).toBe('canasta')
  })

  it('recognizes trick family', () => {
    expect(normalizeFamily('trick')).toBe('trick')
    expect(resolveTableFamily('trick')).toBe('trick')
    expect(familyHintPresent('trick')).toBe(true)
  })

  it('recognizes ichi family', () => {
    expect(normalizeFamily('ichi')).toBe('ichi')
    expect(resolveTableFamily('ichi')).toBe('ichi')
    expect(familyHintPresent('ichi')).toBe(true)
    expect(normalizeFamily('ICHI')).toBe('ichi')
  })

  it('recognizes skippo family', () => {
    expect(normalizeFamily('skippo')).toBe('skippo')
    expect(resolveTableFamily('skippo')).toBe('skippo')
    expect(familyHintPresent('skippo')).toBe(true)
    expect(normalizeFamily('SKIPPO')).toBe('skippo')
  })

  it('recognizes phaseit family', () => {
    expect(normalizeFamily('phaseit')).toBe('phaseit')
    expect(resolveTableFamily('phaseit')).toBe('phaseit')
    expect(familyHintPresent('phaseit')).toBe(true)
    expect(normalizeFamily('PHASEIT')).toBe('phaseit')
    expect(normalizeFamily('phase-it')).toBe('phaseit')
  })

  it('recognizes yotsy family', () => {
    expect(normalizeFamily('yotsy')).toBe('yotsy')
    expect(resolveTableFamily('yotsy')).toBe('yotsy')
    expect(familyHintPresent('yotsy')).toBe(true)
    expect(normalizeFamily('yahtzee')).toBe('yotsy')
  })

  it('recognizes rowshambo family', () => {
    expect(normalizeFamily('rowshambo')).toBe('rowshambo')
    expect(resolveTableFamily('rowshambo')).toBe('rowshambo')
    expect(familyHintPresent('rowshambo')).toBe(true)
    expect(normalizeFamily('rsb')).toBe('rowshambo')
    expect(normalizeFamily('row-sham-bo')).toBe('rowshambo')
    expect(normalizeFamily('row_sham_bo')).toBe('rowshambo')
  })

  it('recognizes battlefleet family', () => {
    expect(normalizeFamily('battlefleet')).toBe('battlefleet')
    expect(resolveTableFamily('battlefleet')).toBe('battlefleet')
    expect(familyHintPresent('battlefleet')).toBe(true)
    expect(normalizeFamily('battle-fleet')).toBe('battlefleet')
    expect(normalizeFamily('bf')).toBe('battlefleet')
  })

  it('recognizes warfront family', () => {
    expect(normalizeFamily('warfront')).toBe('warfront')
    expect(resolveTableFamily('warfront')).toBe('warfront')
    expect(familyHintPresent('warfront')).toBe(true)
    expect(normalizeFamily('war-front')).toBe('warfront')
    expect(normalizeFamily('wf')).toBe('warfront')
    expect(normalizeFamily('theater')).toBe('warfront')
  })

  it('recognizes codemaster family', () => {
    expect(normalizeFamily('codemaster')).toBe('codemaster')
    expect(resolveTableFamily('codemaster')).toBe('codemaster')
    expect(familyHintPresent('codemaster')).toBe(true)
    expect(normalizeFamily('code-master')).toBe('codemaster')
    expect(normalizeFamily('mastermind')).toBe('codemaster')
    expect(normalizeFamily('cm')).toBe('codemaster')
  })

  it('recognizes hitstay family', () => {
    expect(normalizeFamily('hitstay')).toBe('hitstay')
    expect(resolveTableFamily('hitstay')).toBe('hitstay')
    expect(familyHintPresent('hitstay')).toBe(true)
    expect(normalizeFamily('hit-stay')).toBe('hitstay')
    expect(normalizeFamily('hs')).toBe('hitstay')
  })

  it('recognizes the dominoes family', () => {
    expect(normalizeFamily('dominoes')).toBe('dominoes')
    expect(normalizeFamily('triominoes')).toBe('dominoes')
    expect(familyHintPresent('dominoes')).toBe(true)
    expect(familyLabel('dominoes')).toBe('Dominoes & More')
  })

  it('recognizes greedy family', () => {
    expect(normalizeFamily('greedy')).toBe('greedy')
    expect(resolveTableFamily('greedy')).toBe('greedy')
    expect(familyHintPresent('greedy')).toBe(true)
    expect(normalizeFamily('farkle')).toBe('greedy')
  })

  it('detects whether a real family hint exists', () => {
    expect(familyHintPresent(undefined, '')).toBe(false)
    expect(familyHintPresent('rummy')).toBe(true)
    expect(familyHintPresent('', 'canasta')).toBe(true)
  })
})
