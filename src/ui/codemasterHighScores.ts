import type { CodeMasterVariant } from '../core/codemaster/types'

const KEY = 'codemaster.highscores.v1'
const MAX_PER_BOARD = 10

export type CodeMasterHighScoreEntry = {
  name: string
  score: number
  guesses: number
  maxGuesses: number
  variant: CodeMasterVariant
  allowDuplicates: boolean
  at: number
  /** Match id (usually startedAt) so remounts do not double-post. */
  matchId?: number
}

export type CodeMasterHighScoreBoard = {
  variant: CodeMasterVariant
  allowDuplicates: boolean
  entries: CodeMasterHighScoreEntry[]
}

type Store = {
  boards: Record<string, CodeMasterHighScoreEntry[]>
}

export function codeMasterBoardKey(
  variant: CodeMasterVariant,
  allowDuplicates: boolean,
): string {
  return `${variant}:${allowDuplicates ? 'dup' : 'uniq'}`
}

function emptyStore(): Store {
  return { boards: {} }
}

function readStore(): Store {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyStore()
    const parsed = JSON.parse(raw) as Partial<Store>
    if (!parsed || typeof parsed !== 'object' || !parsed.boards) return emptyStore()
    return { boards: parsed.boards }
  } catch {
    return emptyStore()
  }
}

function writeStore(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    /* quota / private mode */
  }
}

export function loadCodeMasterHighScores(
  variant: CodeMasterVariant,
  allowDuplicates: boolean,
): CodeMasterHighScoreEntry[] {
  const key = codeMasterBoardKey(variant, allowDuplicates)
  const list = readStore().boards[key]
  return Array.isArray(list) ? list.slice(0, MAX_PER_BOARD) : []
}

/**
 * Insert a cracked score. Returns the updated board (best first).
 * Zero / failed scores are ignored.
 */
export function recordCodeMasterHighScore(
  entry: Omit<CodeMasterHighScoreEntry, 'at'> & { at?: number; matchId?: number },
): CodeMasterHighScoreEntry[] {
  if (entry.score <= 0) {
    return loadCodeMasterHighScores(entry.variant, entry.allowDuplicates)
  }
  const key = codeMasterBoardKey(entry.variant, entry.allowDuplicates)
  const store = readStore()
  const prev = store.boards[key] ?? []
  if (entry.matchId != null && prev.some((e) => e.matchId === entry.matchId)) {
    return prev.slice(0, MAX_PER_BOARD)
  }
  const next: CodeMasterHighScoreEntry = {
    name: (entry.name || 'Player').slice(0, 24),
    score: Math.floor(entry.score),
    guesses: entry.guesses,
    maxGuesses: entry.maxGuesses,
    variant: entry.variant,
    allowDuplicates: entry.allowDuplicates,
    at: entry.at ?? Date.now(),
    matchId: entry.matchId,
  }
  const merged = [...prev, next]
    .sort((a, b) => b.score - a.score || a.guesses - b.guesses || a.at - b.at)
    .slice(0, MAX_PER_BOARD)
  store.boards[key] = merged
  writeStore(store)
  return merged
}
