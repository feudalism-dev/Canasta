import type { CSSProperties, ReactNode } from 'react'
import { familyAdSrc, familyLabel, type GameFamily } from '../core/family'
import { isWild } from '../core/cards'
import { publicMeldCards, publicMeldsAsEngine, spectatorConfig, type PublicBoard } from '../core/publicBoard'
import { shortNames, type ObserverGroup, type ObserverItem, type ObserverMap, type ObserverPlayer, type ObserverView } from '../core/table/observer'
import type { TableRosterEntry } from '../sl/tableApi'
import { CardView } from './CardView'
import { LineView, TrainsView, CrossView, TriangleView } from './DominoTiles'
import { MeldTray } from './MeldTray'
import { tableLine } from './parlorTableText'
import '../styles/observer.css'

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

/** Shapes back up the peg colors. */
const PEG_GLYPHS: Record<string, string> = {
  red: '●',
  blue: '▲',
  green: '■',
  yellow: '◆',
  purple: '★',
  orange: '✚',
  cyan: '▬',
  pink: '✕',
}

function Die({ value, tone = '' }: { value: number; tone?: string }) {
  const cls = `ob-die ${tone
    .split(' ')
    .filter(Boolean)
    .map((t) => `is-${t}`)
    .join(' ')}`
  return (
    <span className={cls} role="img" aria-label={value ? `Die ${value}` : 'Wild die'}>
      {value ? (
        [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <i key={i} className={PIPS[value]?.includes(i) ? 'on' : ''} />)
      ) : (
        <b>★</b>
      )}
    </span>
  )
}

function Item({ item }: { item: ObserverItem }) {
  if (item.kind === 'peg') {
    const glyph = PEG_GLYPHS[item.symbol]
    return (
      <span className={`ob-peg is-${glyph ? item.symbol : 'text'}`} role="img" aria-label={item.symbol}>
        {glyph ?? item.symbol}
      </span>
    )
  }
  if (item.kind === 'sign') {
    return (
      <span className={`ob-item ob-sign${item.result ? ` is-${item.result}` : ''}`}>
        {item.play ? (
          <img
            src={`${import.meta.env.BASE_URL}assets/rowshambo/${item.play === 'down' ? 'card-back' : item.play}.png`}
            alt={item.play === 'down' ? 'Face down' : item.play}
          />
        ) : (
          <span className="ob-tile is-none">–</span>
        )}
        <small>{item.tag}</small>
        {item.result ? <b>{{ win: 'Wins', lose: 'Out', tie: 'Tie' }[item.result]}</b> : null}
      </span>
    )
  }
  return (
    <span className="ob-item">
      {item.kind === 'card' ? (
        <CardView card={item.card} size="lg" palette={item.rooster ? 'rooster' : 'french'} />
      ) : item.kind === 'die' ? (
        <Die value={item.value} tone={item.tone} />
      ) : (
        <span className={`ob-tile is-${item.tone ?? 'none'}${item.text.length > 3 ? ' is-long' : ''}`}>{item.text}</span>
      )}
      {item.tag != null ? <small>{item.tag}</small> : null}
    </span>
  )
}

function Group({ group }: { group: ObserverGroup }) {
  return (
    <section className={`ob-group${group.active ? ' is-active' : ''}`}>
      {group.label ? <h3>{group.label}</h3> : null}
      <div className="ob-items">
        {group.items.map((item, i) => (
          <Item key={i} item={item} />
        ))}
      </div>
      {group.note ? <p>{group.note}</p> : null}
    </section>
  )
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRST'

function MapView({ map }: { map: ObserverMap }) {
  if (map.kind === 'dominoes' || map.kind === 'triangles' || map.kind === 'crossroads' || map.kind === 'trains') {
    return (
      <div className="ob-map ob-tiles">
        {map.kind === 'dominoes' ? (
          <LineView line={map.line} spinner={map.spinner} lastId={map.lastId} />
        ) : map.kind === 'triangles' ? (
          <TriangleView cells={map.cells} lastId={map.lastId} />
        ) : map.kind === 'crossroads' ? (
          <CrossView grid={map.grid} lastId={map.lastId} />
        ) : (
          <TrainsView rows={map.rows.map((r, index) => ({ ...r, index }))} />
        )}
      </div>
    )
  }
  if (map.kind === 'fleet') {
    return (
      <figure className="ob-map">
        <svg viewBox="-1.2 -1.2 21.3 21.3" role="img" aria-label="Sea chart">
          {map.seas.map((s, i) => (
            <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} className={`ob-sea side-${s.side}${s.out ? ' is-out' : ''}`} />
          ))}
          {map.marks.map((m) =>
            m.mark === 'miss' ? (
              <circle key={`${m.x},${m.y}`} cx={m.x + 0.5} cy={m.y + 0.5} r={0.2} className="ob-miss" />
            ) : (
              <rect key={`${m.x},${m.y}`} x={m.x + 0.06} y={m.y + 0.06} width={0.88} height={0.88} rx={0.16} className={`ob-${m.mark}`} />
            ),
          )}
          <path className="ob-grid" d={Array.from({ length: 21 }, (_, i) => `M${i} 0V20M0 ${i}H20`).join('')} />
          {[...LETTERS].map((l, i) => (
            <g key={l} className="ob-axis">
              <text x={i + 0.5} y={-0.3}>{l}</text>
              <text x={-0.6} y={i + 0.75}>{i + 1}</text>
            </g>
          ))}
        </svg>
        <figcaption>
          <i className="ob-key is-miss" /> Miss <i className="ob-key is-hit" /> Hit <i className="ob-key is-sunk" /> Sunk
        </figcaption>
      </figure>
    )
  }
  return (
    <figure className="ob-map">
      <svg viewBox="-0.08 -0.08 1.16 1.16" role="img" aria-label="War map">
        {map.links.map(([a, b]) => (
          <line key={`${a}-${b}`} className="ob-link-line" x1={map.spots[a]?.x} y1={map.spots[a]?.y} x2={map.spots[b]?.x} y2={map.spots[b]?.y} />
        ))}
        {map.spots.map((s, i) => (
          <g key={i} className={`ob-spot side-${s.side}${s.facility ? ' is-facility' : ''}`}>
            <circle cx={s.x} cy={s.y} r={0.058} />
            {s.units ? <text x={s.x} y={s.y + 0.024}>{s.units}</text> : null}
          </g>
        ))}
      </svg>
      <figcaption>
        Numbers are units <i className="ob-key is-facility" /> Earns points
      </figcaption>
    </figure>
  )
}

function Players({ players }: { players: ObserverPlayer[] }) {
  return (
    <ol className="ob-players" data-count={players.length} aria-label="Players">
      {players.map((p) => (
        <li
          key={p.seat}
          data-seat={p.seat}
          className={`${p.turn ? 'is-turn' : ''}${p.winner ? ' is-win' : ''}${p.out ? ' is-out' : ''}`}
        >
          <span className="ob-name">
            {p.side != null ? <i className={`side-${p.side}`} /> : null}
            {p.name}
          </span>
          <b className="ob-score">{p.score}</b>
          <span className="ob-detail">{p.winner ? 'Winner' : p.detail}</span>
          {p.unit ? <small className="ob-unit">{p.unit}</small> : null}
        </li>
      ))}
    </ol>
  )
}

function CanastaTable({ board }: { board: PublicBoard }) {
  const config = spectatorConfig(board)
  const top = board.top ? { id: 'spec-top', ...board.top } : null
  // Late in a match the open melds no longer fit side by side, so each shows one card and its count.
  const widths = board.teams.map((t) => t.melds.reduce((w, m) => w + (m.kind !== 'open' ? 10 : 7 + publicMeldCards(m).length * 3), 0))
  const most = Math.max(...board.teams.map((t) => t.melds.length))
  const tight = Math.max(...widths) > 78
  const book = tight ? Math.min(8, 77 / most - 1.2) : 8.4
  return (
    <div className={`ob-canasta${tight ? ' is-tight' : ''}`} style={{ '--book': book } as CSSProperties}>
      {([0, 1] as const).map((team) => (
        <div key={team} data-team-tray={team}>
          <MeldTray
            title={`Team ${team === 0 ? 'A' : 'B'}`}
            melds={publicMeldsAsEngine(board.teams[team].melds)}
            config={config}
            redThrees={board.teams[team].redThrees}
          />
        </div>
      ))}
      <div className="ob-piles">
        <div data-stock-pile>
          <CardView facedown size="lg" />
          <small>{board.stock} left</small>
        </div>
        <div data-discard-pile className={board.frozen ? 'is-frozen' : ''}>
          {top ? <CardView card={top} size="lg" sideways={isWild(top) || board.frozen} /> : <span className="ob-tile is-none">–</span>}
          <small>
            {board.frozen ? 'Frozen · ' : ''}
            {board.discardCount} in pile
          </small>
        </div>
      </div>
    </div>
  )
}

export function ObserverBoard({ view, canasta, family }: { view: ObserverView; canasta?: PublicBoard; family: GameFamily }) {
  const cards = view.groups.reduce((n, g) => n + g.items.length, 0)
  const showTable = !view.final && canasta
  return (
    <div className={`ob-root is-${family}${view.map ? ' has-map' : ''}${view.map && family === 'dominoes' ? ' has-tiles' : ''}`}>
      <header className="ob-head">
        <h1>{view.game}</h1>
        <p>
          {view.facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </p>
      </header>

      <div className={`ob-turn${view.final ? ' is-over' : ''}`} role="status">
        <strong>{tableLine(view.headline)}</strong>
        {view.detail ? <span>{view.detail}</span> : null}
      </div>

      <main className={`ob-stage is-${view.layout}${cards > 34 ? ' is-packed' : cards > 16 ? ' is-dense' : ''}`}>
        {view.final ? (
          <div className="ob-final">
            <h2>{view.final.title}</h2>
            {view.final.note ? <p>{view.final.note}</p> : null}
          </div>
        ) : null}
        {showTable ? <CanastaTable board={canasta} /> : null}
        {view.map ? <MapView map={view.map} /> : null}
        {view.groups.length ? (
          <div className="ob-groups" style={{ '--ob-rows': view.groups.length } as CSSProperties}>
            {view.groups.map((g, i) => (
              <Group key={i} group={g} />
            ))}
          </div>
        ) : view.empty ? (
          <p className="ob-empty">{view.empty}</p>
        ) : null}
        {view.tally ? (
          <div className={`ob-tally${view.tally.tone ? ` is-${view.tally.tone}` : ''}`}>
            <span>{view.tally.label}</span>
            <b>{view.tally.value}</b>
          </div>
        ) : null}
        {view.steps.length ? (
          <ol className="ob-steps" aria-label="How the points were made">
            {view.steps.map((s, i) => (
              <li key={i}>
                {s.dice.map((d, n) => (
                  <Die key={n} value={d.value} tone={d.crazy ? 'crazy' : ''} />
                ))}
                <b>+{s.points.toLocaleString('en-US')}</b>
              </li>
            ))}
          </ol>
        ) : null}
      </main>

      {view.note ? <p className="ob-note">{tableLine(view.note)}</p> : null}
      <Players players={view.players} />
    </div>
  )
}

/** Shown when no cards are down yet: choosing a game, filling a lobby, or dealing. */
export function ObserverWaiting({
  family,
  title,
  note,
  roster = [],
}: {
  family: GameFamily | null
  title: string
  note: ReactNode
  roster?: TableRosterEntry[]
}) {
  return (
    <div className={`ob-root ob-wait${family ? '' : ' is-blank'}`}>
      {family ? <img src={familyAdSrc(family)} alt={familyLabel(family)} /> : null}
      <div className="ob-turn" role="status">
        <strong>{title}</strong>
        <span>{note}</span>
      </div>
      {roster.length ? (
        <ol className="ob-players" data-count={roster.length} aria-label="Players">
          {roster.map((r) => (
            <li key={r.seat} className={r.joined ? 'is-turn' : ''}>
              <span className="ob-name">{shortNames(r.name) || `Seat ${r.seat + 1}`}</span>
              <span className="ob-detail">{r.joined ? 'Joined' : 'Not joined yet'}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
