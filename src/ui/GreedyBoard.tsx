import { useEffect, useState } from 'react'
import {
  bankBlock,
  bestPick,
  GREEDY_BARRIER,
  liveDice,
  pendingScore,
  pickedPoints,
  scoreDice,
  type GreedyDie,
  type GreedyState,
} from '../core/greedy/engine'
import type { GreedyController } from '../net/greedySession'
import '../styles/greedy.css'

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

const fmt = (n: number) => n.toLocaleString()

function Pips({ value }: { value: number }) {
  return (
    <span className="gr-pips" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <i key={i} className={PIPS[value]?.includes(i) ? 'on' : ''} />
      ))}
    </span>
  )
}

function eventCopy(s: GreedyState, me: string) {
  const e = s.event
  if (!e) return null
  const p = s.players.find((x) => x.id === e.playerId)
  const who = e.playerId === me ? 'You' : (p?.name ?? 'Player')
  switch (e.kind) {
    case 'bust':
      return { who, title: 'Bust!', note: e.points ? `${fmt(e.points)} points lost` : 'No scoring dice', tone: 'bad' }
    case 'bank':
      return { who, title: `+${fmt(e.points)}`, note: 'Banked', tone: 'good' }
    case 'hot':
      return { who, title: 'Hot dice!', note: `All six again · ${fmt(e.points)} so far`, tone: 'hot' }
    case 'final':
      return { who, title: 'Final round!', note: `${fmt(e.points)} points. Everyone else gets one last turn.`, tone: 'hot' }
  }
}

export function GreedyBoard({ ctrl, onExit }: { ctrl: GreedyController; onExit: () => void }) {
  const s = ctrl.state!
  const me = s.players.find((p) => p.id === ctrl.localId)
  const actor = s.players[s.current]!
  const over = s.phase === 'over'
  const mine = !over && actor.id === ctrl.localId
  const picking = s.phase === 'pick'
  const picked = s.dice.filter((d) => d.picked)
  const pts = pickedPoints(s)
  const pending = pendingScore(s)
  const block = bankBlock(s)
  const live = liveDice(s)
  const left = live.length - picked.length
  const nameOf = (id: string) => (id === ctrl.localId ? 'You' : (s.players.find((p) => p.id === id)?.name ?? ''))

  const seq = s.event?.seq ?? 0
  const [faded, setFaded] = useState(0)
  useEffect(() => {
    const t = window.setTimeout(() => setFaded(seq), seq ? 2000 : 0)
    return () => window.clearTimeout(t)
  }, [seq])
  const e = s.event
  const fresh =
    e != null &&
    faded !== seq &&
    (e.kind === 'hot' ? actor.id === e.playerId && picked.length === 0 : s.phase === 'ready')
  const ev = !over && (s.phase === 'bust' || fresh) ? eventCopy(s, ctrl.localId) : null

  const scoringIds = picking ? new Set(bestPick(live, s.config).ids) : new Set<number>()
  const useful = (d: GreedyDie) => scoringIds.has(d.id) || scoreDice([d.value], s.config) != null

  const status = over
    ? 'Match over'
    : s.phase === 'bust'
      ? `${nameOf(actor.id)} busted`
      : mine
        ? picking
          ? 'Pick your scoring dice'
          : 'Your turn — roll!'
        : `${actor.name}'s turn`

  const hint = ctrl.error
    ? ctrl.error
    : !mine || s.phase === 'bust'
      ? over
        ? ''
        : s.phase === 'bust'
        ? 'Next player is up shortly.'
        : s.phase === 'ready'
          ? `Waiting for ${actor.name} to roll.`
          : `${actor.name} has ${fmt(pending)} on the line.`
      : s.phase === 'ready'
        ? s.config.barrier && !actor.onBoard
          ? `Score ${fmt(GREEDY_BARRIER)} in one turn to get on the board.`
          : 'Roll all six dice to start your turn.'
        : picked.length === 0
          ? 'Tap the dice you want to keep.'
          : pts == null
            ? 'Those dice do not all score. Remove the ones that do not count.'
            : block
              ? `${block} Keep rolling.`
              : `${left === 0 ? 'Hot dice! Roll all six again' : left === 1 ? 'Roll the last die' : `Roll the other ${left}`} or bank ${fmt(pending)}.`

  const ranked = [...s.players].sort((a, b) => b.score - a.score)
  const winnerNames = s.winners.map(nameOf)
  const canRoll = mine && (s.phase === 'ready' || (picking && pts != null))

  return (
    <div className="gr-root">
      <header className="gr-rail">
        <div className="gr-brand">
          <h2>Greedy</h2>
          <span>
            Round {s.round} · Target {fmt(s.config.target)}
          </span>
        </div>
        {s.finalBy && !over ? <strong className="gr-final">Final round</strong> : null}
        <details className="gr-help">
          <summary>How to play</summary>
          <div>
            <p>Roll six dice and keep at least one scoring die from every roll. Then roll the rest again or bank your points.</p>
            <p>If a roll has no scoring dice, you bust and lose that turn's points. Use all six dice and you get hot dice: roll all six again.</p>
            <p>Dice only combine within the same roll. When someone reaches {fmt(s.config.target)}, everyone else gets one last turn to pass them.</p>
          </div>
        </details>
      </header>

      <ol className="gr-players" aria-label="Players">
        {s.players.map((p, i) => {
          const turn = !over && i === s.current
          const won = over && s.winners.includes(p.id)
          return (
            <li key={p.id} className={`${turn ? 'is-turn' : ''}${won ? ' is-win' : ''}`}>
              <div className="gr-pname">
                <span>{nameOf(p.id)}</span>
                <small>{won ? 'Winner' : turn ? 'Turn' : !p.onBoard ? 'Not on board' : p.isBot ? 'Bot' : ''}</small>
              </div>
              <b>{fmt(p.score)}</b>
              <i className="gr-bar" aria-hidden>
                <i style={{ width: `${Math.min(100, (p.score / s.config.target) * 100)}%` }} />
              </i>
            </li>
          )
        })}
      </ol>

      <main className="gr-main">
        <section className="gr-table" aria-label="Dice table">
          <div className={`gr-status${mine ? ' is-mine' : ''}`} role="status">
            <strong>{status}</strong>
          </div>

          {over ? (
            <div className="gr-result">
              <p className="gr-kicker">{s.winners.length > 1 ? 'Tie game' : 'Winner'}</p>
              <h3>
                {s.winners.length > 1
                  ? `${winnerNames.join(' & ')} tie!`
                  : s.winners[0] === ctrl.localId
                    ? 'You win!'
                    : `${winnerNames[0]} wins!`}
              </h3>
              <p className="gr-result-note">{fmt(ranked[0]!.score)} points</p>
              <ol>
                {ranked.map((p) => (
                  <li key={p.id} className={s.winners.includes(p.id) ? 'is-win' : ''}>
                    <span>{nameOf(p.id)}</span>
                    <b>{fmt(p.score)}</b>
                  </li>
                ))}
              </ol>
              <div className="gr-actions">
                {ctrl.newMatch ? (
                  <button type="button" className="gr-btn is-primary" onClick={() => ctrl.newMatch?.()}>
                    Play again
                  </button>
                ) : (
                  <span>Waiting for the host to start a new match.</span>
                )}
                <button type="button" className="gr-btn" onClick={onExit}>
                  Leave table
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={`gr-tray${mine ? ' is-live' : ''}${s.phase === 'bust' ? ' is-bust' : ''}`}>
                <div className="gr-dice">
                  {s.dice.map((d) => {
                    const blank = s.phase === 'ready'
                    const cls = [
                      'gr-die',
                      blank ? 'is-blank' : '',
                      d.kept ? 'is-kept' : '',
                      d.picked ? 'is-picked' : '',
                      picking && mine && !d.kept && !d.picked && useful(d) ? 'is-useful' : '',
                      !blank && !d.kept ? 'is-land' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                    const label = blank
                      ? 'Unrolled die'
                      : `Die ${d.value}${d.kept ? ', kept' : d.picked ? ', picked' : ''}`
                    const face = blank ? <span className="gr-blank" aria-hidden /> : <Pips value={d.value} />
                    return (
                      <div key={`${d.id}:${d.kept ? 'k' : s.rollSeq}`} className="gr-slot">
                        {mine && picking && !d.kept ? (
                          <button
                            type="button"
                            className={cls}
                            aria-label={label}
                            aria-pressed={d.picked}
                            onClick={() => ctrl.submit({ t: 'pick', id: d.id })}
                          >
                            {face}
                          </button>
                        ) : (
                          <div className={cls} role="img" aria-label={label}>
                            {face}
                          </div>
                        )}
                        <span className={`gr-tag${d.kept ? ' is-kept' : d.picked ? ' is-picked' : ''}`} aria-hidden>
                          {d.kept ? 'Kept' : d.picked ? 'Picked' : ''}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {ev ? (
                  <div key={seq} className={`gr-callout is-${ev.tone}`} role="status">
                    <span>{ev.who}</span>
                    <strong>{ev.title}</strong>
                    <small>{ev.note}</small>
                  </div>
                ) : null}
              </div>

              <div className="gr-meter">
                <div>
                  <small>Locked in</small>
                  <b>{fmt(s.turnScore)}</b>
                </div>
                <span aria-hidden>+</span>
                <div className={picked.length && pts == null ? 'is-bad' : ''}>
                  <small>This pick</small>
                  <b>{picked.length ? (pts == null ? 'Invalid' : fmt(pts)) : '0'}</b>
                </div>
                <span aria-hidden>=</span>
                <div className="is-total">
                  <small>Turn total</small>
                  <b>{fmt(pending)}</b>
                </div>
              </div>

              <p className={`gr-hint${ctrl.error || (picked.length && pts == null) ? ' is-bad' : ''}`} role="status">
                {hint}
              </p>

              <div className="gr-actions">
                <button
                  type="button"
                  className="gr-btn is-primary gr-roll"
                  disabled={!canRoll}
                  onClick={() => ctrl.submit({ t: 'roll' })}
                >
                  {s.phase === 'ready'
                    ? 'Roll dice'
                    : picking && pts != null
                      ? left === 0
                        ? 'Hot dice! Roll 6'
                        : `Roll ${left} more`
                      : 'Roll again'}
                </button>
                <button
                  type="button"
                  className="gr-btn is-bank"
                  disabled={!mine || block != null}
                  onClick={() => ctrl.submit({ t: 'bank' })}
                >
                  Bank {picking && pts != null ? fmt(pending) : ''}
                </button>
                <button
                  type="button"
                  className="gr-btn"
                  disabled={!mine || !picking}
                  onClick={() => ctrl.submit({ t: 'best' })}
                >
                  Pick best
                </button>
              </div>
            </>
          )}
        </section>

        <aside className="gr-side">
          <section className="gr-sheet" aria-label="Scoring">
            <h3>Scoring</h3>
            <dl>
              <dt>Each 1</dt>
              <dd>100</dd>
              <dt>Each 5</dt>
              <dd>50</dd>
              <dt>Three 1s</dt>
              <dd>1,000</dd>
              <dt>Three of a kind</dt>
              <dd>Face × 100</dd>
              <dt>Each extra matching die</dt>
              <dd>Doubles</dd>
              <dt>{s.config.fullHouse ? 'Three pairs or full house' : 'Three pairs'}</dt>
              <dd>1,000</dd>
              <dt>Straight 1–6</dt>
              <dd>1,800</dd>
              {s.config.shortStraight ? (
                <>
                  <dt>Short straight</dt>
                  <dd>900</dd>
                </>
              ) : null}
            </dl>
            {s.config.barrier && me && !me.onBoard && !over ? (
              <p>Bank {fmt(GREEDY_BARRIER)} or more in one turn to get on the board.</p>
            ) : null}
          </section>
          <section className="gr-history" aria-label="Recent turns">
            <h3>Recent turns</h3>
            <ol className="gr-log">
              {[...s.log].reverse().slice(0, 6).map((l, i) => (
                <li key={`${i}:${l}`}>{l}</li>
              ))}
            </ol>
          </section>
        </aside>
      </main>
    </div>
  )
}
