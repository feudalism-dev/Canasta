import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { longestTrain } from '../core/dominoes/bot'
import { crossPlays, crossPoints, playsBySquare } from '../core/dominoes/crossroads'
import { canDraw, endsTotal, isTriple, legalPlays, openEnds, tilePips, trainEnd } from '../core/dominoes/engine'
import { rotate } from '../core/dominoes/triangle'
import type { DominoState, LineEnd, Tile } from '../core/dominoes/types'
import { dominoInfo, lowWins } from '../core/dominoes/variants'
import type { DominoController } from '../net/dominoSession'
import { eventLine, goalLine, lastTurn, prompt, roundSummary, sayTile } from './dominoText'
import { CrossView, LineView, TileFace, TrainsView, TriangleView, type LineSpot, type TriangleSpot } from './DominoTiles'
import { playDealSfx, playSfx, playYourTurnBell } from './sfx'
import { plain, signed } from './trickResults'
import '../styles/trick.css'
import '../styles/rummy.css'
import '../styles/dominoes.css'

/** How long the last tile stays on show before the results cover it. */
const RESULT_HOLD_MS = 1800
/** How long a score stays in the banner before the next instruction. */
const SCORE_HOLD_MS = 1700

type SortMode = 'number' | 'train' | 'weight'

/** Order the rack. Train order also turns each tile so the run reads top to bottom. */
function sortRack(s: DominoState, hand: Tile[], me: number, mode: SortMode): { tiles: Tile[]; run: number } {
  const byNumber = [...hand].sort((a, b) => Math.max(...b.sides) - Math.max(...a.sides) || tilePips(b) - tilePips(a))
  if (mode === 'weight') return { tiles: [...hand].sort((a, b) => tilePips(b) - tilePips(a)), run: 0 }
  if (mode === 'number') return { tiles: byNumber, run: 0 }
  let from = trainEnd(s, me)
  const run = longestTrain(hand, from).map((t) => {
    const sides = t.sides[0] === from ? t.sides : [t.sides[1]!, t.sides[0]!]
    from = sides[1]!
    return { ...t, sides }
  })
  const used = new Set(run.map((t) => t.id))
  return { tiles: [...run, ...byNumber.filter((t) => !used.has(t.id))], run: run.length }
}

export function DominoBoard({ ctrl, onExit }: { ctrl: DominoController; onExit: () => void }) {
  const s = ctrl.state!
  const v = s.config.variant
  const info = dominoInfo(v)
  const me = Math.max(0, s.players.findIndex((p) => p.id === ctrl.localId))
  const you = s.players[me]!
  const n = s.players.length
  const ended = s.phase !== 'play'
  const mine = !ended && s.current === me
  const mexican = v === 'mexican'
  const triangle = v === 'triangle'
  const crossroads = v === 'crossroads'

  const [picked, setPicked] = useState<number | null>(null)
  /** Crossroads: the square the chosen tile starts from, and which way it is turned. */
  const [aim, setAim] = useState<{ key: string; turn: number } | null>(null)
  const [note, setNote] = useState('')
  const [rules, setRules] = useState(false)
  const help = useRef<HTMLButtonElement>(null)
  const closeRules = () => {
    setRules(false)
    help.current?.focus()
  }
  const [sort, setSort] = useState<SortMode>(mexican ? 'train' : 'number')
  const [shown, setShown] = useState(ended)
  const [calm, setCalm] = useState(0)

  const last = s.events[s.events.length - 1]
  const seq = last?.seq ?? 0

  const plays = useMemo(() => (mine ? legalPlays(s) : []), [s, mine])
  const playable = new Set(plays.map((p) => p.tile))
  const drawable = mine && !plays.length && canDraw(s)
  const passing = mine && !plays.length && !drawable

  // Every new move clears the old selection. A turn with only one playable tile starts with it selected.
  useEffect(() => {
    const only = new Set(plays.map((p) => p.tile))
    setPicked(only.size === 1 ? [...only][0]! : null)
    setAim(null)
    setNote('')
  }, [seq, s.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!note) return
    const t = window.setTimeout(() => setNote(''), 2600)
    return () => window.clearTimeout(t)
  }, [note, seq])

  useEffect(() => {
    if (!last?.points) return
    const t = window.setTimeout(() => setCalm(seq), SCORE_HOLD_MS)
    return () => window.clearTimeout(t)
  }, [seq]) // eslint-disable-line react-hooks/exhaustive-deps

  const heard = useRef(seq)
  useEffect(() => {
    if (heard.current === seq || !last) return
    heard.current = seq
    if (last.kind === 'deal') playDealSfx()
    else if (last.kind === 'draw') playSfx('draw')
    else if (last.kind === 'play') playSfx(ended ? 'go-out' : 'discard')
  }, [seq]) // eslint-disable-line react-hooks/exhaustive-deps

  const belled = useRef(false)
  useEffect(() => {
    if (mine && !belled.current) playYourTurnBell()
    belled.current = mine
  }, [mine])

  const watched = useRef(!ended)
  useEffect(() => {
    if (!ended) {
      watched.current = true
      setShown(false)
      return
    }
    const t = window.setTimeout(
      () => {
        setShown(true)
        playSfx('round-end')
      },
      watched.current ? RESULT_HOLD_MS : 0,
    )
    return () => window.clearTimeout(t)
  }, [ended])

  const rack = useMemo(() => sortRack(s, you.hand, me, sort), [s, you.hand, me, sort])
  const tile = you.hand.find((t) => t.id === picked)
  const spots = tile ? plays.filter((p) => p.tile === tile.id) : []
  const name = (i: number) => (i === me ? 'You' : (s.players[i]?.name ?? ''))

  const play = (end: string) => {
    if (tile) ctrl.submit({ t: 'play', tile: tile.id, end })
  }

  const tap = (t: Tile) => {
    if (!mine) return
    if (!playable.has(t.id)) {
      setPicked(null)
      setNote(
        s.lead != null
          ? 'The highest tile has to start the first round'
          : s.mustCover != null
            ? `${sayTile(t.sides)} doesn’t cover the double`
            : `${sayTile(t.sides)} doesn’t fit anywhere`,
      )
      return
    }
    setNote('')
    if (picked === t.id && spots.length === 1) play(spots[0]!.end)
    else if (picked !== t.id) {
      setPicked(t.id)
      setAim(null)
    }
  }

  const lineSpots = (): LineSpot[] => {
    if (!tile) return []
    const [x, y] = tile.sides as [number, number]
    const ends = openEnds(s)
    return spots.map((p) => {
      const at = ends.find((e) => e.end === p.end)
      const a = at ? at.value : x
      return { end: p.end as LineEnd, a, b: at ? (x === at.value ? y : x) : y, points: p.points }
    })
  }

  /** Two rotations in one place always show the same numbers, so one target is enough. */
  const triangleSpots = (): TriangleSpot[] => {
    const out = new Map<string, TriangleSpot>()
    for (const p of spots) {
      const [x, y, r] = p.end.split(',').map(Number) as [number, number, number]
      out.set(`${x},${y}`, { x, y, corners: rotate(tile!.sides, r), points: p.points, end: p.end })
    }
    return [...out.values()]
  }

  // Crossroads: many placements share a square, so the player picks a square and then turns the tile.
  const ways = useMemo(() => playsBySquare(crossroads && mine && tile ? crossPlays(s.grid, tile.sides) : []), [s.grid, crossroads, mine, tile])
  const only = spots.length === 1 ? [...ways.keys()][0] : undefined
  const from = aim?.key ?? only
  const options = (from && ways.get(from)) || []
  const aimed = options[(aim?.turn ?? 0) % Math.max(options.length, 1)]
  const chosen = crossroads ? (aimed ? `${aimed.x},${aimed.y},${aimed.d}` : undefined) : spots.length === 1 ? spots[0]!.end : undefined
  const turnTile = () => from && setAim({ key: from, turn: (aim?.turn ?? 0) + 1 })
  const canTurn = crossroads && options.length > 1

  const order = s.players.map((_, i) => (me + i) % n)
  const trainOrder = [...order, n]
  const lastId = last?.kind === 'play' ? last.tileId : undefined

  const board = mexican ? (
    <TrainsView
      lastId={lastId}
      picking={spots.length > 0}
      spots={spots.map((p) => Number(p.end.slice(1)))}
      onPlay={play}
      rows={trainOrder.map((i) => {
        const t = s.trains[i]!
        const cover = s.mustCover === i
        const free = t.owner === -1
        return {
          index: i,
          train: t,
          next: trainEnd(s, i),
          name: free ? 'Mexican Train' : i === me ? 'Your train' : `${s.players[i]!.name}`,
          note: cover ? 'Cover the double' : free ? 'Anyone can play' : t.open ? (i === me ? 'Open to everyone' : 'Open to you') : 'Closed',
          yours: i === me,
          open: free || t.open,
          cover,
        }
      })}
    />
  ) : triangle ? (
    <TriangleView cells={s.cells} lastId={lastId} spots={triangleSpots()} onPlay={play} />
  ) : crossroads ? (
    <CrossView
      grid={s.grid}
      lastId={lastId}
      squares={[...ways].map(([key, list]) => {
        const [x, y] = key.split(',').map(Number) as [number, number]
        return { key, x, y, points: crossPoints(list[0]!.matches) }
      })}
      options={options}
      aim={aimed}
      onSquare={(key) => setAim({ key, turn: 0 })}
      onAim={() => (canTurn ? turnTile() : chosen && play(chosen))}
    />
  ) : (
    <LineView line={s.line} spinner={s.spinner} lastId={lastId} spots={lineSpots()} onPlay={play} />
  )

  const scoring = last && last.points !== 0 && calm !== seq
  const banner = ctrl.error || note || (ended ? eventLine(s, last!, name(last!.player)) : scoring ? eventLine(s, last, name(last.player)) : mine ? (aimed && s.grid.length ? `${canTurn ? 'Tap the tile to turn it, or play it' : 'Play it here'} for ${crossPoints(aimed.matches)}` : prompt(s, picked)) : last && last.kind !== 'deal' && last.player !== me ? eventLine(s, last, name(last.player)) : `${name(s.current)}’s turn`)
  const tone =
    ctrl.error || note
      ? ' is-error'
      : (scoring || ended) && last!.kind === 'play'
        ? last!.player === me
          ? ' is-ours'
          : ' is-theirs'
        : mine
          ? ' is-turn'
          : ''

  const nextSort: SortMode = sort === 'number' ? (mexican ? 'train' : 'weight') : 'number'
  const sortLabel = { number: 'Sort by number', train: 'Sort by train', weight: 'Sort by total' }[nextSort]
  const rows = rack.tiles.length > (triangle ? 10 : 17) ? 2 : 1
  const per = Math.ceil(rack.tiles.length / rows)

  const pile =
    v === 'block' ? null : (
      <button type="button" className={`dm-pile${drawable ? ' is-open' : ''}`} disabled={!drawable} onClick={() => ctrl.submit({ t: 'draw' })} aria-label={`Draw pile, ${s.stock.length} left`}>
        <TileFace sides={[]} />
        <span>
          <b>{s.stock.length}</b> to draw
        </span>
      </button>
    )

  const results = () => {
    const over = s.phase === 'over'
    const r = roundSummary(s, me)
    const champs = s.winners.map((id) => s.players.findIndex((p) => p.id === id))
    const won = champs.includes(me)
    const headline = !over
      ? r.headline
      : champs.length > 1
        ? `${champs.map(name).join(' and ')} tie`
        : won
          ? 'You win the match!'
          : `${name(champs[0]!)} wins the match`
    const ranked = [...s.result!.rows].sort((a, b) => (lowWins(v) ? a.total - b.total : b.total - a.total))
    const left = s.config.goal - s.round
    return (
      <div className="tk-over" role="dialog" aria-label={over ? 'Match result' : 'Round result'}>
        <div className={`tk-card is-${over ? (won ? 'good' : 'bad') : r.tone}`}>
          <p className="tk-kicker">
            {info.label} · {over ? 'final score' : `round ${s.round}${mexican ? ` of ${s.config.goal}` : ''}`}
          </p>
          <h2>{headline}</h2>
          <p className="tk-why">{over && mexican ? `Lowest total after ${s.round} rounds.` : r.detail}</p>
          <ol className={n > 2 ? 'is-many' : ''}>
            {ranked.map((row) => {
              const down = lowWins(v) ? row.delta > 0 : row.delta < 0
              return (
                <li key={row.player} className={row.player === me ? 'is-ours' : ''}>
                  <span className="tk-who">
                    <strong>
                      {name(row.player)}
                      {over && champs.includes(row.player) ? <em>Winner</em> : null}
                    </strong>
                    <small>{row.left.length ? `${row.pips} ${row.pips === 1 ? (triangle ? 'point' : 'dot') : triangle ? 'points' : 'dots'} left` : 'Went out'}</small>
                  </span>
                  <span className={`tk-delta${row.delta === 0 ? '' : down ? ' is-down' : ' is-up'}`}>
                    <b>{signed(row.delta)}</b>
                    <small>this round</small>
                  </span>
                  <span className="tk-sum">
                    <b>{plain(row.total)}</b>
                    <small>total</small>
                  </span>
                  {row.left.length ? (
                    <span className={`dm-left${triangle ? ' is-tri' : ''}`} role="img" aria-label={`Left: ${row.left.map((t) => sayTile(t.sides)).join(', ')}`}>
                      {row.left.map((t) => (
                        <TileFace key={t.id} sides={t.sides} numerals={mexican} flat />
                      ))}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ol>
          {over ? null : (
            <p className="tk-target">{mexican ? `${left} ${left === 1 ? 'round' : 'rounds'} to go. The lowest total wins.` : `${goalLine(s)} the match.`}</p>
          )}
          <div className="tk-choices">
            {over ? (
              <>
                {ctrl.newMatch ? (
                  <button type="button" className="tk-btn is-primary" onClick={() => ctrl.newMatch!()}>
                    New match
                  </button>
                ) : null}
                <button type="button" className={`tk-btn${ctrl.newMatch ? '' : ' is-primary'}`} onClick={onExit}>
                  Back to menu
                </button>
              </>
            ) : (
              <button type="button" className="tk-btn is-primary" onClick={() => ctrl.submit({ t: 'next' })}>
                Deal next round
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`tk-root rm-root dm-root is-${v}`}>
      <header className={`rm-players${n > 2 ? ' is-crowded' : ''}`} style={{ '--n': n } as CSSProperties}>
        {order.map((i) => {
          const p = s.players[i]!
          const turn = !ended && s.current === i
          return (
            <div key={p.id} className={`rm-player${turn ? ' is-turn' : ''}${i === me ? ' is-you' : ''}`}>
              <strong>{name(i)}</strong>
              <b>{plain(p.score)}</b>
              <small>
                {p.hand.length} {p.hand.length === 1 ? 'tile' : 'tiles'}
              </small>
              <p>{lastTurn(s, i) || (turn ? 'To play' : '\u00a0')}</p>
            </div>
          )
        })}
      </header>

      <div className="rm-facts dm-facts">
        <span>
          <b>{info.label}</b> · Round {s.round}
          {mexican ? ` of ${s.config.goal}` : ''} · {goalLine(s)}
        </span>
        <button ref={help} type="button" onClick={() => setRules(true)}>
          How to play
        </button>
      </div>

      <div className={`dm-felt${v === 'block' ? ' is-wide' : ''}`}>
        {v === 'block' ? null : (
          <aside className="dm-side">
            {pile}
            {v === 'fives' ? (
              <p className="dm-stat">
                <span>Open ends</span>
                <b>{endsTotal(s)}</b>
              </p>
            ) : mexican ? (
              <p className="dm-stat">
                <span>Trains start at</span>
                <b>{s.engine}</b>
              </p>
            ) : null}
          </aside>
        )}
        <div className="dm-stage">{board}</div>
      </div>

      <p className={`tk-banner${tone}`} role="status">
        <strong>{banner}</strong>
      </p>

      <div
        className={`dm-rack${triangle ? ' is-tri' : ''}${rows > 1 ? ' is-two' : ''}`}
        role="group"
        aria-label="Your tiles"
        style={{ '--per': Math.max(per, 1), '--rows': rows } as CSSProperties}
      >
        {rack.tiles.map((t, i) => {
          const can = playable.has(t.id)
          return (
            <button
              key={t.id}
              type="button"
              className={`dm-slot${mine ? (can ? ' is-lit' : ' is-dim') : ''}${picked === t.id ? ' is-picked' : ''}${rack.run && i === rack.run ? ' is-break' : ''}`}
              aria-label={`${sayTile(t.sides)}${isTriple(t.sides) ? ', triple' : ''}${mine && !can ? ', doesn’t fit' : ''}`}
              aria-pressed={picked === t.id}
              onClick={() => tap(t)}
            >
              <TileFace sides={t.sides} numerals={mexican} />
            </button>
          )
        })}
      </div>

      <footer className="rm-dock">
        <button type="button" className="tk-btn rm-sort" onClick={() => setSort(nextSort)}>
          {sortLabel}
        </button>
        {canTurn ? (
          <button type="button" className="tk-btn" onClick={turnTile}>
            Turn tile
          </button>
        ) : v === 'block' ? null : (
          <button type="button" className={`tk-btn${drawable ? ' is-primary' : ''}`} disabled={!drawable} onClick={() => ctrl.submit({ t: 'draw' })}>
            Draw{triangle && drawable ? ' (−5)' : ''}
          </button>
        )}
        {passing ? (
          <button type="button" className="tk-btn is-primary" onClick={() => ctrl.submit({ t: 'pass' })}>
            Pass{triangle ? ' (−10)' : ''}
          </button>
        ) : (
          <button type="button" className={`tk-btn${chosen ? ' is-primary' : ''}`} disabled={!chosen} onClick={() => chosen && play(chosen)}>
            {tile ? `Play ${sayTile(tile.sides)}${aimed?.matches.length ? ` (+${crossPoints(aimed.matches)})` : ''}` : 'Play'}
          </button>
        )}
      </footer>

      {rules ? (
        <div className="tk-over" role="dialog" aria-label="How to play" onKeyDown={(e) => e.key === 'Escape' && closeRules()}>
          <div className="tk-card dm-rules">
            <h2>{info.label}</h2>
            <ul>
              {info.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="tk-choices">
              <button type="button" className="tk-btn is-primary" autoFocus onClick={closeRules}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {ended && shown ? results() : null}
    </div>
  )
}
