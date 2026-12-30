import { useEffect, useRef, useState } from 'react'
import {
  fetchScores,
  mergeGames,
  HIGH_SCORE_GAMES,
  isWinsGame,
  normalizeGames,
  refreshScores,
  scoreGameLabel,
  WINS_GAMES,
  type ScoreGame,
  type ScoreGames,
  type ScoreRow,
} from '../sl/scoresApi'
import {
  cacheAgeLabel,
  loadScoreboardCache,
  writeScoreboardCachePatch,
} from './scoreboardCache'
import { applyUiScale } from './uiScale'

type Scope = 'local' | 'net'
type Period = 'w' | 'm' | 'l'

type Props = {
  slCap: string
}

function emptyGames(): ScoreGames {
  return normalizeGames(null)
}

const SCOPES: [Scope, string][] = [
  ['local', 'This parlor'],
  ['net', 'Network'],
]

const PERIODS: [Period, string][] = [
  ['w', 'Weekly'],
  ['m', 'Monthly'],
  ['l', 'Lifetime'],
]

function monthName(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month)
  if (!m) return 'this month'
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

function formatScore(n: number): string {
  return n.toLocaleString()
}

export function Scoreboard({ slCap }: Props) {
  const cached = loadScoreboardCache()
  const [game, setGame] = useState<ScoreGame>('c')
  const [scope, setScope] = useState<Scope>('local')
  const [period, setPeriod] = useState<Period>('w')
  const [local, setLocal] = useState<ScoreGames>(() => cached?.local ?? emptyGames())
  const [net, setNet] = useState<ScoreGames>(() => cached?.net ?? emptyGames())
  const [err, setErr] = useState('')
  const [month, setMonth] = useState(() => cached?.month ?? '')
  const [linked, setLinked] = useState(false)
  const [cachedAt, setCachedAt] = useState(() => cached?.savedAt ?? 0)
  const localRef = useRef(local)
  const netRef = useRef(net)
  const monthRef = useRef(month)
  const cachedAtRef = useRef(cachedAt)
  localRef.current = local
  netRef.current = net
  monthRef.current = month
  cachedAtRef.current = cachedAt

  useEffect(() => {
    applyUiScale(1)
  }, [])

  useEffect(() => {
    if (!slCap) {
      setErr('Waiting for the scoreboard link… Reset the scoreboard scripts if this stays blank.')
      setLinked(false)
      return
    }
    let alive = true
    let failStreak = 0
    let timer: number | undefined
    const pull = async (refreshNet: boolean) => {
      try {
        const data = refreshNet ? await refreshScores(slCap, game) : await fetchScores(slCap, game)
        if (!alive) return
        if (!data.ok) {
          setLinked(false)
          failStreak += 1
          const at = cachedAtRef.current
          setErr(
            at > 0
              ? `Offline — showing scores from ${cacheAgeLabel(at)}.`
              : data.error || 'Scoreboard error',
          )
          return
        }
        failStreak = 0
        const nextLocal = data.local ? mergeGames(localRef.current, data.local) : localRef.current
        const nextNet = data.net ? mergeGames(netRef.current, data.net) : netRef.current
        const nextMonth = data.month || monthRef.current
        const snap = writeScoreboardCachePatch(
          localRef.current,
          netRef.current,
          monthRef.current,
          data.local,
          data.net,
          data.month,
        )
        setLocal(nextLocal)
        setNet(nextNet)
        if (data.month) setMonth(nextMonth)
        setCachedAt(snap.savedAt)
        setErr('')
        setLinked(true)
      } catch {
        if (!alive) return
        setLinked(false)
        failStreak += 1
        const at = cachedAtRef.current
        setErr(
          at > 0
            ? `Offline — showing scores from ${cacheAgeLabel(at)}. Reconnecting…`
            : 'Cannot reach scoreboard — reset the core script or gear → Refresh.',
        )
      } finally {
        if (!alive) return
        const delay = failStreak === 0 ? 8000 : Math.min(45000, 8000 + failStreak * 6000)
        timer = window.setTimeout(() => void pull(false), delay)
      }
    }
    void pull(true)
    return () => {
      alive = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [slCap, game])

  const rows: ScoreRow[] = (scope === 'local' ? local : net)[game][period] || []
  const wins = isWinsGame(game)
  const when = period === 'w' ? 'this week' : period === 'm' ? monthName(month) : 'all time'
  const showingCache = !linked && cachedAt > 0

  const gameButtons = (title: string, games: ScoreGame[]) => (
    <section className="scoreboard-group" aria-label={title}>
      <h2>{title}</h2>
      <div className="scoreboard-games">
        {games.map((g) => (
          <button key={g} type="button" className={g === game ? 'is-on' : ''} aria-pressed={g === game} onClick={() => setGame(g)}>
            {scoreGameLabel(g)}
          </button>
        ))}
      </div>
    </section>
  )

  let empty = ''
  if (rows.length === 0) {
    if (!linked && !showingCache) empty = 'Scores will appear here once the scoreboard connects.'
    else if (scope === 'net') empty = 'Nothing on the network board yet. It only works where the parcel allows the Experience.'
    else if (wins) empty = 'No wins yet. Beat another player at a nearby table to get on the board.'
    else empty = 'No scores yet. Finish a match at a nearby table to get on the board.'
  }

  return (
    <div className="scoreboard-root">
      <div className="table-felt" />
      <nav className="scoreboard-side" aria-label="Games">
        {gameButtons('High scores', HIGH_SCORE_GAMES)}
        {gameButtons('Matches won', WINS_GAMES)}
      </nav>
      <main className="scoreboard-main">
        <header className="scoreboard-head">
          <h1>{scoreGameLabel(game)}</h1>
          <p className="scoreboard-sub">
            {wins ? 'Matches won against other players' : 'Best score in one match'}, {when}
          </p>
        </header>
        <div className="scoreboard-tabs">
          <div role="group" aria-label="Where">
            {SCOPES.map(([id, label]) => (
              <button key={id} type="button" className={scope === id ? 'is-on' : ''} aria-pressed={scope === id} onClick={() => setScope(id)}>
                {label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="When">
            {PERIODS.map(([id, label]) => (
              <button key={id} type="button" className={period === id ? 'is-on' : ''} aria-pressed={period === id} onClick={() => setPeriod(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {err ? (
          <p className="scoreboard-err" role="status">
            {err}
          </p>
        ) : null}
        {empty ? (
          <p className="scoreboard-empty" role="status">
            {empty}
          </p>
        ) : (
          <ol className="scoreboard-list">
            {Array.from({ length: 10 }, (_, i) => {
              const row = rows[i]
              return (
                <li key={i} className={row ? '' : 'is-empty'}>
                  <span className="scoreboard-rank">{i + 1}</span>
                  <span className="scoreboard-name">{row ? row.n : ''}</span>
                  <span className="scoreboard-pts">
                    {row ? formatScore(row.s) : ''}
                    {row && wins ? <small>{row.s === 1 ? ' win' : ' wins'}</small> : null}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </main>
    </div>
  )
}
