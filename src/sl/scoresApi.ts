/** JSONP client for the in-world scoreboard HTTP-IN. */

export type ScoreRow = {
  u: string
  n: string
  s: number
}

export type ScoreBundle = {
  w: ScoreRow[]
  m: ScoreRow[]
  l: ScoreRow[]
}

/** One-letter boards. The scoreboard scripts use the same letters and the same split (GAMES / WIN_GAMES). */
const HIGH_SCORE_LABELS = {
  c: 'Canasta',
  h: 'Hand & Foot',
  s: 'Samba',
  b: 'Bolivia',
  y: 'Yotsy',
  m: 'Code Master',
} as const

const WINS_LABELS = {
  r: 'Rummy',
  t: 'Trick Games',
  i: 'Ichi',
  o: 'Skippo',
  p: 'Phase It',
  w: 'Row! Sham! Bo!',
  f: 'Battle Fleet',
  v: 'Warfront',
  g: 'Greedy',
  x: 'Hit, Stay',
  d: 'Dominoes & More',
} as const

export type ScoreGame = keyof typeof HIGH_SCORE_LABELS | keyof typeof WINS_LABELS

export const HIGH_SCORE_GAMES = Object.keys(HIGH_SCORE_LABELS) as ScoreGame[]
export const WINS_GAMES = Object.keys(WINS_LABELS) as ScoreGame[]
export const SCORE_GAMES: ScoreGame[] = [...HIGH_SCORE_GAMES, ...WINS_GAMES]

/** Boards that rank matches won. The rest rank the best single score. */
export function isWinsGame(g: ScoreGame): boolean {
  return g in WINS_LABELS
}

export type ScoreGames = Record<ScoreGame, ScoreBundle>

export type ScorePayload = {
  ok: boolean
  week?: string
  month?: string
  game?: ScoreGame
  local?: Partial<ScoreGames>
  net?: Partial<ScoreGames>
  error?: string
}

type JsonpParams = Record<string, string | number | boolean | undefined | null>

function validCallbackName(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)
}

function nextCallback(): string {
  return `cnsc_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
}

function ensureTrailingSlash(url: string): string {
  if (!url) return url
  return url.endsWith('/') ? url : `${url}/`
}

function emptyBundle(): ScoreBundle {
  return { w: [], m: [], l: [] }
}

function emptyGames(): ScoreGames {
  const out = {} as ScoreGames
  for (const g of SCORE_GAMES) out[g] = emptyBundle()
  return out
}

function asBundle(raw: unknown): ScoreBundle {
  if (!raw || typeof raw !== 'object') return emptyBundle()
  const o = raw as Partial<ScoreBundle>
  return {
    w: Array.isArray(o.w) ? o.w : [],
    m: Array.isArray(o.m) ? o.m : [],
    l: Array.isArray(o.l) ? o.l : [],
  }
}

export function isScoreGame(raw: unknown): raw is ScoreGame {
  return typeof raw === 'string' && (SCORE_GAMES as string[]).includes(raw)
}

export function scoreGameLabel(g: ScoreGame): string {
  return { ...HIGH_SCORE_LABELS, ...WINS_LABELS }[g]
}

/** Full empty boards (initial UI state). */
export function normalizeGames(raw: unknown): ScoreGames {
  if (!raw || typeof raw !== 'object') return emptyGames()
  const o = raw as Record<string, unknown>
  const out = emptyGames()
  for (const g of SCORE_GAMES) out[g] = asBundle(o[g])
  return out
}

/** Merge a one-game payload into existing boards (LSL returns one game per poll). */
export function mergeGames(base: ScoreGames, patch: unknown): ScoreGames {
  if (!patch || typeof patch !== 'object') return base
  const o = patch as Record<string, unknown>
  const next: ScoreGames = { ...base }
  for (const g of SCORE_GAMES) {
    if (o[g] != null) next[g] = asBundle(o[g])
  }
  return next
}

export function jsonpScores(apiBase: string, params: JsonpParams = {}, timeoutMs = 8000): Promise<ScorePayload> {
  return new Promise((resolve, reject) => {
    if (!apiBase) {
      reject(new Error('No scoreboard HTTP-IN URL (sl_cap)'))
      return
    }
    const cb = nextCallback()
    if (!validCallbackName(cb)) {
      reject(new Error('bad callback'))
      return
    }
    const script = document.createElement('script')
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('scoreboard request timed out'))
    }, timeoutMs)
    const cleanup = () => {
      window.clearTimeout(timer)
      delete (window as unknown as Record<string, unknown>)[cb]
      script.remove()
    }
    ;(window as unknown as Record<string, unknown>)[cb] = (data: ScorePayload) => {
      cleanup()
      resolve(data || { ok: false, error: 'empty' })
    }
    const q = new URLSearchParams()
    q.set('cb', cb)
    Object.entries(params).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') return
      q.set(k, String(v))
    })
    script.src = `${ensureTrailingSlash(apiBase)}?${q.toString()}`
    script.onerror = () => {
      cleanup()
      reject(new Error('scoreboard JSONP failed'))
    }
    document.head.appendChild(script)
  })
}

export function fetchScores(slCap: string, game: ScoreGame = 'c'): Promise<ScorePayload> {
  return jsonpScores(slCap, { action: 'scores', game }, 10000)
}

export function refreshScores(slCap: string, game: ScoreGame = 'c'): Promise<ScorePayload> {
  return jsonpScores(slCap, { action: 'refresh', game }, 12000)
}
