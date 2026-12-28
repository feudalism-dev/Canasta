import { GREEDY_BARRIER, GREEDY_MAX_PLAYERS, GREEDY_TARGETS, type GreedyConfig } from '../core/greedy/engine'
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
  const toggle = (key: 'barrier' | 'fullHouse' | 'shortStraight', label: string) => (
    <label className="gr-check">
      <input
        type="checkbox"
        checked={config[key]}
        disabled={disabled}
        onChange={(e) => onConfig({ ...config, [key]: e.target.checked })}
      />
      {label}
    </label>
  )
  return (
    <div className="gr-setup">
      <h2>Greedy</h2>
      <p>Roll six dice, keep your scoring dice, and decide when to bank before you bust.</p>
      <div className="gr-field" role="group" aria-labelledby="gr-target">
        <span id="gr-target">Target score</span>
        <div className="gr-choices">
          {GREEDY_TARGETS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={config.target === t}
              disabled={disabled}
              onClick={() => onConfig({ ...config, target: t })}
            >
              {t.toLocaleString()}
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
      <div className="gr-checks">
        {toggle('barrier', `Need ${GREEDY_BARRIER.toLocaleString()} to get on the board`)}
        {toggle('fullHouse', 'Full house counts as three pairs')}
        {toggle('shortStraight', 'Short straight scores 900')}
      </div>
      {onStartSolo ? (
        <button type="button" className="gr-start" disabled={disabled} onClick={onStartSolo}>
          Start Greedy
        </button>
      ) : null}
    </div>
  )
}
