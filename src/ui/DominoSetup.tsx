import { clampDominoBots, maxDominoBots } from '../core/dominoes/roster'
import type { DominoConfig } from '../core/dominoes/types'
import { DOMINO_MAX_PLAYERS, DOMINO_VARIANTS, dominoConfig, dominoInfo } from '../core/dominoes/variants'
import '../styles/greedy.css'
import '../styles/dominoes.css'

type Props = {
  config: DominoConfig
  onConfig: (c: DominoConfig) => void
  playerCount: number
  onPlayerCount: (n: number) => void
  multiplayer?: { humans: number; bots: number; onBots: (n: number) => void }
  onStartSolo?: () => void
  disabled?: boolean
}

export function DominoSetup({ config, onConfig, playerCount, onPlayerCount, multiplayer, onStartSolo, disabled }: Props) {
  const info = dominoInfo(config.variant)
  const humans = multiplayer?.humans ?? 0
  const bots = multiplayer ? clampDominoBots(multiplayer.bots, humans) : 0
  const maxBots = maxDominoBots(humans)
  return (
    <div className="gr-setup dm-setup">
      <h2>Dominoes &amp; More</h2>
      <div className="dm-games" role="group" aria-label="Game">
        {DOMINO_VARIANTS.map((v) => (
          <button key={v.value} type="button" aria-pressed={config.variant === v.value} disabled={disabled} onClick={() => onConfig(dominoConfig(v.value))}>
            <b>{v.label}</b>
            <small>{v.blurb}</small>
          </button>
        ))}
      </div>
      <div className="gr-field" role="group" aria-labelledby="dm-goal">
        <span id="dm-goal">{info.goalLabel}</span>
        <div className="gr-choices">
          {info.goals.map((g) => (
            <button key={g} type="button" aria-pressed={config.goal === g} disabled={disabled} onClick={() => onConfig({ ...config, goal: g })}>
              {g}
            </button>
          ))}
        </div>
      </div>
      {multiplayer ? (
        <div className="gr-field" role="group" aria-labelledby="dm-bots">
          <span id="dm-bots">
            Add bots · {humans + bots} of {DOMINO_MAX_PLAYERS} players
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
        <div className="gr-field" role="group" aria-labelledby="dm-count">
          <span id="dm-count">Players, including bots</span>
          <div className="gr-choices">
            {[2, 3, 4].map((n) => (
              <button key={n} type="button" aria-pressed={playerCount === n} aria-label={`${n} players`} disabled={disabled} onClick={() => onPlayerCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {onStartSolo ? (
        <button type="button" className="gr-start" disabled={disabled} onClick={onStartSolo}>
          Start {info.label}
        </button>
      ) : null}
    </div>
  )
}
