import {
  GREEDY_MAX_PLAYERS,
  GREEDY_RULES,
  GREEDY_TARGETS,
  speedRounds,
  type GreedyConfig,
} from '../core/greedy/engine'
import { clampGreedyBots, maxGreedyBots } from '../core/greedy/roster'
import '../styles/greedy.css'

type Props = {
  config: GreedyConfig
  onConfig: (c: GreedyConfig) => void
  playerCount: number
  onPlayerCount: (n: number) => void
  multiplayer?: { humans: number; bots: number; onBots: (n: number) => void }
  onStartSolo?: () => void
  disabled?: boolean
}

export function GreedySetup({ config, onConfig, playerCount, onPlayerCount, multiplayer, onStartSolo, disabled }: Props) {
  const humans = multiplayer?.humans ?? 0
  const bots = multiplayer ? clampGreedyBots(multiplayer.bots, humans) : 0
  const maxBots = maxGreedyBots(humans)
  return (
    <div className="gr-setup">
      <h2>Greedy</h2>
      <p>Roll six dice, keep your scoring dice, and decide when to bank before you bust.</p>
      <div className="gr-field" role="group" aria-labelledby="gr-target">
        <span id="gr-target">{config.speed ? 'Game length' : 'Target score'}</span>
        <div className="gr-choices">
          {GREEDY_TARGETS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={config.target === t}
              disabled={disabled}
              onClick={() => onConfig({ ...config, target: t })}
            >
              {config.speed ? `${speedRounds(t)} rounds` : t.toLocaleString()}
            </button>
          ))}
        </div>
      </div>
      {multiplayer ? (
        <div className="gr-field" role="group" aria-labelledby="gr-bots">
          <span id="gr-bots">
            Add bots · {humans + bots} of {GREEDY_MAX_PLAYERS} players
          </span>
          <div className="gr-choices">
            {[0, 1, 2].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={bots === n}
                aria-label={n === 0 ? 'No bots' : `${n} ${n === 1 ? 'bot' : 'bots'}`}
                disabled={disabled || n > maxBots}
                onClick={() => multiplayer.onBots(n)}
              >
                {n === 0 ? 'None' : n}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="gr-field" role="group" aria-labelledby="gr-count">
          <span id="gr-count">Players (you + bots)</span>
          <div className="gr-choices">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={playerCount === n}
                aria-label={`${n} players`}
                disabled={disabled}
                onClick={() => onPlayerCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      <fieldset className="gr-rules">
        <legend>Rules and variants</legend>
        {GREEDY_RULES.map((r) => (
          <label key={r.key} className={`gr-check${config[r.key] ? ' is-on' : ''}`}>
            <input
              type="checkbox"
              checked={config[r.key]}
              disabled={disabled}
              onChange={(e) => onConfig({ ...config, [r.key]: e.target.checked })}
            />
            <span>
              <b>{r.label}</b>
              <small>{r.note}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {onStartSolo ? (
        <button type="button" className="gr-start" disabled={disabled} onClick={onStartSolo}>
          Start Greedy
        </button>
      ) : null}
    </div>
  )
}
