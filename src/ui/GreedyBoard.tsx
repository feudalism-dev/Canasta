import { useEffect, useState } from 'react'
import {
  bankBlock,
  bestPick,
  bestWild,
  GREEDY_BARRIER,
  GREEDY_RULES,
  GREEDY_ZILCH_LIMIT,
  isCrazy,
  liveDice,
  openWild,
  pendingScore,
  pickedPoints,
  pickedStep,
  scoreDice,
  speedRounds,
  type GreedyDie,
  type GreedyState,
  type GreedyStep,
  type GreedyTurn,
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

function MiniDice({ step }: { step: GreedyStep }) {
  return (
    <span className="gr-minis" role="img" aria-label={`Dice ${step.dice.map((d) => d.value).join(', ')}`}>
      {step.dice.map((d, i) => (
        <span key={i} className={`gr-mini${d.crazy ? ' is-crazy' : d.wild ? ' is-wild' : ''}`}>
          <Pips value={d.value} />
        </span>
      ))}
    </span>
  )
}

/** One entry per roll: the dice kept, what they are, and their points. */
function Steps({ steps, pick }: { steps: GreedyStep[]; pick?: GreedyStep | null }) {
  const all = pick ? [...steps, pick] : steps
  return (
    <ol className="gr-steps">
      {all.map((step, i) => (
        <li key={i} className={pick && i === steps.length ? 'is-now' : ''}>
          <MiniDice step={step} />
          <span>{step.label}</span>
          <b>+{fmt(step.points)}</b>
        </li>
      ))}
    </ol>
  )
}

function turnResult(t: GreedyTurn) {
  if (t.result === 'bank') return `+${fmt(t.points)}`
  if (t.result === 'pass') return 'Passed'
  const name = t.result === 'zilch' ? 'Zilch' : 'Bust'
  return t.points ? `${name} · lost ${fmt(t.points)}` : name
}

function eventCopy(s: GreedyState, me: string) {
  const e = s.event
  if (!e) return null
  const p = s.players.find((x) => x.id === e.playerId)
  const who = e.playerId === me ? 'You' : (p?.name ?? 'Player')
  switch (e.kind) {
    case 'bust': {
      const warn = s.config.zilch && p?.busts === GREEDY_ZILCH_LIMIT - 1 && !s.finalBy
      const lost = e.points ? `${fmt(e.points)} points lost` : 'No scoring dice'
      return { who, title: 'Bust!', note: warn ? `${lost}. One more bust resets the score to 0!` : lost, tone: 'bad' }
    }
    case 'zilch':
      return { who, title: 'Zilch!', note: `Three busts in a row. ${fmt(e.points)} points wiped out.`, tone: 'bad' }
    case 'bank':
      return { who, title: `+${fmt(e.points)}`, note: 'Banked', tone: 'good' }
    case 'hot':
      return { who, title: 'Hot dice!', note: `All six again · ${fmt(e.points)} so far`, tone: 'hot' }
    case 'takeover':
      return { who, title: 'Takeover!', note: `${fmt(e.points)} points carried over`, tone: 'hot' }
    case 'final':
      return { who, title: 'Final round!', note: `${fmt(e.points)} points. Everyone else gets one last turn.`, tone: 'hot' }
    case 'pass':
      return { who, title: 'Passed', note: 'No points this turn', tone: 'bad' }
  }
}

export function GreedyBoard({ ctrl, onExit }: { ctrl: GreedyController; onExit: () => void }) {
  const s = ctrl.state!
  const cfg = s.config
  const me = s.players.find((p) => p.id === ctrl.localId)
  const actor = s.players[s.current]!
  const over = s.phase === 'over'
  const mine = !over && actor.id === ctrl.localId
  const picking = s.phase === 'pick'
  const ready = s.phase === 'ready'
  const wild = picking ? openWild(s) : undefined
  const picked = s.dice.filter((d) => d.picked)
  const pts = pickedPoints(s)
  const pending = pendingScore(s)
  const block = bankBlock(s)
  const live = liveDice(s)
  const left = live.length - picked.length
  const offer = ready ? s.offer : null
  const offerLeft = offer ? offer.dice.filter((d) => !d.kept).length : 0
  const nameOf = (id: string) => (id === ctrl.localId ? 'You' : (s.players.find((p) => p.id === id)?.name ?? ''))
  const rounds = speedRounds(cfg.target)
  const active = GREEDY_RULES.filter((r) => cfg[r.key])
  const danger = cfg.zilch && !s.finalBy && actor.busts === GREEDY_ZILCH_LIMIT - 1

  const seq = s.event?.seq ?? 0
  const [faded, setFaded] = useState(0)
  useEffect(() => {
    const t = window.setTimeout(() => setFaded(seq), seq ? 2000 : 0)
    return () => window.clearTimeout(t)
  }, [seq])
  const e = s.event
  const midTurn = e?.kind === 'hot' || e?.kind === 'takeover'
  // A finished turn stays in the tray until the next roll. A takeover offer needs the tray, so it moves below.
  const turns = s.turns ?? []
  const steps = s.steps ?? []
  const last = turns[turns.length - 1]
  const recap = ready && !offer ? last : undefined
  const pickStep = picking && !wild ? pickedStep(s) : null
  const fresh =
    e != null &&
    faded !== seq &&
    (midTurn ? actor.id === e.playerId && picked.length === 0 && !wild : ready && !recap)
  const ev = !over && (s.phase === 'bust' || fresh) ? eventCopy(s, ctrl.localId) : null

  const scoringIds = picking && !wild ? new Set(bestPick(live, cfg, s.sets).ids) : new Set<number>()
  const useful = (d: GreedyDie) =>
    scoringIds.has(d.id) || scoreDice([d.value], cfg, cfg.zilch ? s.sets : []) != null
  const crazyCount = picked.filter((d) => isCrazy(d, cfg)).length

  const status = over
    ? 'Match over'
    : s.phase === 'bust'
      ? `${nameOf(actor.id)} busted`
      : mine
        ? wild
          ? 'Wild die! Choose its value'
          : picking
            ? 'Pick your scoring dice'
            : offer
              ? 'Take over or start fresh?'
              : 'Your turn — roll!'
        : `${actor.name}'s turn`

  const hint = ctrl.error
    ? ctrl.error
    : !mine || s.phase === 'bust'
      ? over
        ? ''
        : s.phase === 'bust'
          ? 'Next player is up shortly.'
          : ready
            ? `Waiting for ${actor.name} to roll.`
            : `${actor.name} has ${fmt(pending)} on the line.`
      : ready
        ? offer
          ? `Roll ${nameOf(offer.from)}'s ${offerLeft} leftover ${offerLeft === 1 ? 'die' : 'dice'} to carry ${fmt(offer.points)} points.`
          : danger
            ? 'Two busts in a row. One more and your score drops to 0.'
            : cfg.barrier && !actor.onBoard
              ? `Score ${fmt(GREEDY_BARRIER)} in one turn to get on the board.`
              : 'Roll all six dice to start your turn.'
        : wild
          ? 'Pick the number the wild die counts as for this roll.'
          : picked.length === 0
            ? 'Tap the dice you want to keep.'
            : pts == null
              ? 'Those dice do not all score. Remove the ones that do not count.'
              : block
                ? `${block} Keep rolling.`
                : `${left === 0 ? 'Hot dice! Roll all six again' : left === 1 ? 'Roll the last die' : `Roll the other ${left}`} or bank ${fmt(pending)}.`

  const ranked = [...s.players].sort((a, b) => b.score - a.score)
  const winnerNames = s.winners.map(nameOf)
  const canRoll = mine && (ready || (picking && !wild && pts != null))
  const wildBest = wild && mine ? bestWild(s).value : 0
  const shownDice = offer ? offer.dice : s.dice
  const top = Math.max(1, ranked[0]!.score)

  return (
    <div className="gr-root">
      <header className="gr-rail">
        <div className="gr-brand">
          <h2>Greedy</h2>
          <span>{cfg.speed ? `Round ${s.round} of ${rounds}` : `Round ${s.round} · Target ${fmt(cfg.target)}`}</span>
        </div>
        {(s.finalBy || (cfg.speed && s.round === rounds)) && !over ? <strong className="gr-final">Final round</strong> : null}
        <details className="gr-help">
          <summary>How to play</summary>
          <div>
            <p>Roll six dice and keep at least one scoring die from every roll. Then roll the rest again or bank your points.</p>
            <p>If a roll has no scoring dice, you bust and lose that turn's points. Use all six dice and you get hot dice: roll all six again.</p>
            <p>
              Dice only combine within the same roll.{' '}
              {cfg.speed
                ? `The highest score after ${rounds} rounds wins.`
                : `When someone reaches ${fmt(cfg.target)}, everyone else gets one last turn to pass them.`}
            </p>
            {active.map((r) => (
              <p key={r.key}>
                <b>{r.label}:</b> {r.note}
              </p>
            ))}
          </div>
        </details>
      </header>

      <ol className="gr-players" aria-label="Players">
        {s.players.map((p, i) => {
          const turn = !over && i === s.current
          const won = over && s.winners.includes(p.id)
          const tag = won ? 'Winner' : turn ? 'Turn' : !p.onBoard ? 'Not on board' : p.isBot ? 'Bot' : ''
          return (
            <li key={p.id} className={`${turn ? 'is-turn' : ''}${won ? ' is-win' : ''}`}>
              <div className="gr-pname">
                <span>{nameOf(p.id)}</span>
                <small>
                  {tag}
                  {cfg.zilch && p.busts > 0 && !over ? (
                    <em className={`gr-busts${p.busts >= GREEDY_ZILCH_LIMIT - 1 ? ' is-danger' : ''}`}>
                      {tag ? ' · ' : ''}
                      {p.busts}/{GREEDY_ZILCH_LIMIT} busts
                    </em>
                  ) : null}
                </small>
              </div>
              <b>{fmt(p.score)}</b>
              <i className="gr-bar" aria-hidden>
                <i style={{ width: `${Math.min(100, (p.score / (cfg.speed ? top : cfg.target)) * 100)}%` }} />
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
                {recap ? (
                  <div key={`recap-${recap.seq}`} className={`gr-recap is-${recap.result}`} role="status">
                    <p>
                      <span>{nameOf(recap.playerId)}</span>{' '}
                      {recap.result === 'bank' ? 'banked' : recap.result === 'pass' ? 'passed' : 'busted'}
                      {recap.points ? (
                        <strong>
                          {recap.result === 'bank' ? '+' : '−'}
                          {fmt(recap.points)}
                        </strong>
                      ) : null}
                    </p>
                    {recap.steps.length ? <Steps steps={recap.steps} /> : null}
                    {recap.result === 'zilch' ? <small>Three busts in a row. Score reset to 0.</small> : null}
                    {s.finalBy === recap.playerId ? <small>Final round! Everyone else gets one last turn.</small> : null}
                  </div>
                ) : null}
                <div className={`gr-dice${recap ? ' is-hidden' : ''}`} aria-hidden={recap ? true : undefined}>
                  {shownDice.map((d) => {
                    const blank = ready && !offer
                    const crazy = !blank && isCrazy(d, cfg)
                    const isOpen = !blank && d.wild === 'open'
                    const cls = [
                      'gr-die',
                      blank ? 'is-blank' : '',
                      d.kept ? 'is-kept' : '',
                      d.picked ? 'is-picked' : '',
                      offer && !d.kept ? 'is-offer' : '',
                      crazy ? 'is-crazy' : '',
                      isOpen ? 'is-wild' : '',
                      picking && mine && !wild && !d.kept && !d.picked && useful(d) ? 'is-useful' : '',
                      !ready && !d.kept ? 'is-land' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                    const label = blank
                      ? 'Unrolled die'
                      : `${isOpen ? 'Wild die' : `Die ${d.value}`}${crazy ? ', crazy' : ''}${d.wild === 'set' ? ', wild' : ''}${d.kept ? ', kept' : d.picked ? ', picked' : ''}`
                    const face = blank ? (
                      <span className="gr-blank" aria-hidden />
                    ) : isOpen ? (
                      <span className="gr-wildface" aria-hidden>
                        ★
                      </span>
                    ) : (
                      <Pips value={d.value} />
                    )
                    const tag = blank
                      ? ''
                      : d.kept
                        ? 'Kept'
                        : d.picked
                          ? crazy
                            ? 'Crazy!'
                            : 'Picked'
                          : isOpen || d.wild === 'set'
                            ? 'Wild'
                            : crazy
                              ? 'Crazy'
                              : ''
                    return (
                      <div key={`${d.id}:${d.kept ? 'k' : s.rollSeq}`} className="gr-slot">
                        {mine && picking && !wild && !d.kept ? (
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
                        <span
                          className={`gr-tag${d.kept ? ' is-kept' : d.picked ? ' is-picked' : crazy ? ' is-crazy' : ''}`}
                          aria-hidden
                        >
                          {tag}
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

              <div className={`gr-turn${s.phase === 'bust' ? ' is-lost' : ''}`}>
                {offer && last?.steps.length ? (
                  <>
                    <small>How {nameOf(offer.from)} got {fmt(offer.points)}</small>
                    <Steps steps={last.steps} />
                  </>
                ) : steps.length || pickStep ? (
                  <>
                    <small>{s.phase === 'bust' ? 'Lost this turn' : 'Kept this turn'}</small>
                    <Steps steps={steps} pick={pickStep} />
                  </>
                ) : null}
              </div>

              {wild && mine ? (
                <div className="gr-wildpick" role="group" aria-label="Wild die value">
                  {[1, 2, 3, 4, 5, 6].map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`gr-die${v === wildBest ? ' is-useful' : ''}${isCrazy({ ...wild, value: v, wild: 'set' }, cfg) ? ' is-crazy' : ''}`}
                      aria-label={`Use wild die as ${v}`}
                      onClick={() => ctrl.submit({ t: 'wild', value: v })}
                    >
                      <Pips value={v} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="gr-meter">
                  <div>
                    <small>{offer ? 'On offer' : 'Locked in'}</small>
                    <b>{fmt(offer ? offer.points : s.turnScore)}</b>
                  </div>
                  <span aria-hidden>+</span>
                  <div className={picked.length && pts == null ? 'is-bad' : ''}>
                    <small>{crazyCount && pts ? 'Crazy pick' : 'This pick'}</small>
                    <b>{picked.length ? (pts == null ? 'Invalid' : fmt(pts)) : '0'}</b>
                  </div>
                  <span aria-hidden>=</span>
                  <div className="is-total">
                    <small>Turn total</small>
                    <b>{fmt(offer ? offer.points : pending)}</b>
                  </div>
                </div>
              )}

              <p
                className={`gr-hint${ctrl.error || (picked.length && pts == null) || (mine && ready && danger && !offer) ? ' is-bad' : ''}`}
                role="status"
              >
                {hint}
              </p>

              <div className="gr-actions">
                {offer && mine ? (
                  <button type="button" className="gr-btn is-primary gr-roll" onClick={() => ctrl.submit({ t: 'takeover' })}>
                    Take over {fmt(offer.points)}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`gr-btn${offer && mine ? '' : ' is-primary gr-roll'}`}
                  disabled={!canRoll}
                  onClick={() => ctrl.submit({ t: 'roll' })}
                >
                  {ready
                    ? offer
                      ? 'Start fresh'
                      : 'Roll dice'
                    : picking && !wild && pts != null
                      ? left === 0
                        ? 'Hot dice! Roll 6'
                        : `Roll ${left} more`
                      : 'Roll again'}
                </button>
                {ready ? (
                  <button type="button" className="gr-btn" disabled={!mine} onClick={() => ctrl.submit({ t: 'pass' })}>
                    Pass turn
                  </button>
                ) : (
                  <>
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
                  </>
                )}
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
              <dt>Extra matching die</dt>
              <dd>Doubles</dd>
              <dt>{cfg.fullHouse ? '3 pairs / full house' : 'Three pairs'}</dt>
              <dd>1,000</dd>
              <dt>Straight 1–6</dt>
              <dd>1,800</dd>
              {cfg.shortStraight ? (
                <>
                  <dt>Short straight</dt>
                  <dd>900</dd>
                </>
              ) : null}
              {cfg.crazy ? (
                <>
                  <dt>Crazy die</dt>
                  <dd>×2 or more</dd>
                </>
              ) : null}
            </dl>
            {cfg.barrier && me && !me.onBoard && !over ? (
              <p>Bank {fmt(GREEDY_BARRIER)} or more in one turn to get on the board.</p>
            ) : null}
          </section>
          {active.length ? (
            <ul className="gr-active" aria-label="Active rules">
              {active.map((r) => (
                <li key={r.key} title={r.note}>
                  {r.label}
                </li>
              ))}
            </ul>
          ) : null}
          <section className="gr-history" aria-label="Recent turns">
            <h3>Recent turns</h3>
            <ol className="gr-log">
              {turns.length === 0 ? <li>{s.log[0]}</li> : null}
              {[...turns].reverse().map((t) => (
                <li key={t.seq} className={`is-${t.result}`}>
                  <div>
                    <span>{nameOf(t.playerId)}</span>
                    <b>{turnResult(t)}</b>
                  </div>
                  {t.steps.length ? (
                    <div className="gr-log-steps">
                      {t.steps.map((step, i) => (
                        <span key={i} title={step.label}>
                          <MiniDice step={step} />
                          +{fmt(step.points)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </main>
    </div>
  )
}
