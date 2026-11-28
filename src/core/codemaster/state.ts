import { codeMasterConfig, codeMasterVariantLabel } from './variants'
import type {
  CodeMasterPlayer,
  CodeMasterState,
  CodeMasterSymbol,
  CodeMasterVariant,
} from './types'

export function cloneCodeMaster(state: CodeMasterState): CodeMasterState {
  return structuredClone(state)
}

/** Seeded mulberry32 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randomCode(
  alphabet: CodeMasterSymbol[],
  slots: number,
  seed: number,
): CodeMasterSymbol[] {
  const rng = createRng(seed)
  const out: CodeMasterSymbol[] = []
  for (let i = 0; i < slots; i++) {
    out.push(alphabet[Math.floor(rng() * alphabet.length)]!)
  }
  return out
}

export function createCodeMasterMatch(
  names: string[],
  computers: boolean[],
  variant: CodeMasterVariant = 'classic',
  seed = Date.now(),
): CodeMasterState {
  const config = codeMasterConfig(variant, names.length)
  const n = config.playerCount
  const useNames = names.slice(0, n)
  while (useNames.length < n) useNames.push(`P${useNames.length + 1}`)
  const useComp = computers.slice(0, n)
  while (useComp.length < n) useComp.push(true)

  const players: CodeMasterPlayer[] = useNames.map((name, i) => ({
    id: `p${i}`,
    name,
    seat: i,
    isComputer: Boolean(useComp[i]),
    guesses: [],
    eliminated: false,
  }))

  const secret = randomCode(config.alphabet, config.slots, seed)
  const label = codeMasterVariantLabel(variant)
  const opener = players[0]!
  const msg = `${label} — ${n} player${n === 1 ? '' : 's'} · ${config.slots} slots · ${config.maxGuesses} guesses. ${opener.name} starts.`

  return {
    config,
    players,
    phase: 'play',
    secret,
    current: 0,
    winnerId: null,
    log: [msg],
    lastMessage: msg,
    startedAt: Date.now(),
  }
}
