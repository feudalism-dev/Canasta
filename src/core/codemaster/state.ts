import { codeMasterConfig, codeMasterVariantLabel } from './variants'
import type {
  CodeMasterHouse,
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
  allowDuplicates = false,
): CodeMasterSymbol[] {
  const rng = createRng(seed)
  if (allowDuplicates || alphabet.length < slots) {
    const out: CodeMasterSymbol[] = []
    for (let i = 0; i < slots; i++) {
      out.push(alphabet[Math.floor(rng() * alphabet.length)]!)
    }
    return out
  }
  // Sample without replacement.
  const pool = [...alphabet]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = pool[i]!
    pool[i] = pool[j]!
    pool[j] = tmp
  }
  return pool.slice(0, slots)
}

export function createCodeMasterMatch(
  names: string[],
  computers: boolean[],
  variant: CodeMasterVariant = 'classic',
  seed = Date.now(),
  house?: Partial<CodeMasterHouse>,
): CodeMasterState {
  const config = codeMasterConfig(variant, names.length, house)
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

  const secret = randomCode(
    config.alphabet,
    config.slots,
    seed,
    config.house.allowDuplicates,
  )
  const label = codeMasterVariantLabel(variant)
  const opener = players[0]!
  const dupNote = config.house.allowDuplicates ? 'duplicates on' : 'no duplicates'
  const msg = `${label} — ${n} player${n === 1 ? '' : 's'} · ${config.slots} slots · ${config.maxGuesses} guesses · ${dupNote}. ${opener.name} starts.`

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
    makerIndex: -1,
    round: 0,
    scores: players.map(() => 0),
    roundScore: null,
  }
}

/** Two players: seat 0 sets the first code, then they swap. */
export function createCodeMasterDuel(
  names: string[],
  computers: boolean[],
  variant: CodeMasterVariant = 'classic',
  house?: Partial<CodeMasterHouse>,
): CodeMasterState {
  const pairNames = [names[0] || 'Player 1', names[1] || 'Player 2']
  const pairComp = [Boolean(computers[0]), Boolean(computers[1])]
  const base = createCodeMasterMatch(pairNames, pairComp, variant, 1, house)
  const config = { ...base.config, playerCount: 2, mode: 'duel' as const }
  const maker = base.players[0]!
  const msg = `${codeMasterVariantLabel(variant)} duel — ${maker.name} sets the first code. Fewer guesses and a harder code score more.`
  return {
    ...base,
    config,
    phase: 'setCode',
    secret: [],
    current: 0,
    makerIndex: 0,
    round: 0,
    scores: [0, 0],
    roundScore: null,
    log: [msg],
    lastMessage: msg,
  }
}
