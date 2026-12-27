import { clampHitStayMpBots, MAX_MP_BOTS, maxHitStayMpBots } from '../core/hitstay/roster'
import { MAX_SEATS } from '../core/hitstay/types'
import '../styles/hitstay.css'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  extraBot: boolean
  onExtraBot: (on: boolean) => void
  onStartSolo?: () => void
  /** Set for a multiplayer lobby, where the host picks how many bots to add. */
  multiplayer?: { humans: number; bots: number; onBots: (n: number) => void }
  disabled?: boolean
  busy?: boolean
}

export function HitStaySetup({
  playerCount,
  onPlayerCount,
  extraBot,
  onExtraBot,
  onStartSolo,
  multiplayer,
  disabled,
  busy,
}: Props) {
  const lockFields = Boolean(disabled)
  const lockStart = Boolean(disabled || busy)
  const seats = Math.max(2, Math.min(4, playerCount))
  const humans = multiplayer?.humans ?? 0
  const bots = multiplayer ? clampHitStayMpBots(multiplayer.bots, humans) : 0
  const maxBots = maxHitStayMpBots(humans)
  return (
    <div className="hs-setup">
      <h2>Hit, Stay</h2>
      <p className="hs-setup-lead">
        {multiplayer ? 'Every player for themselves.' : 'Sit down with bots.'} Reveal one card, bet chips,
        then hit or stay against the limit.
      </p>
      {multiplayer ? (
        <>
          <div className="hs-bots" role="group" aria-labelledby="hs-bots-label">
            <span id="hs-bots-label">Add bots</span>
            <div className="hs-bots-row">
              {Array.from({ length: MAX_MP_BOTS + 1 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={bots === n}
                  aria-label={n === 0 ? 'No bots' : `${n} ${n === 1 ? 'bot' : 'bots'}`}
                  disabled={lockFields || n > maxBots}
                  onClick={() => multiplayer.onBots(n)}
                >
                  {n === 0 ? 'None' : n}
                </button>
              ))}
            </div>
          </div>
          <p>
            {humans} {humans === 1 ? 'player' : 'players'} + {bots} {bots === 1 ? 'bot' : 'bots'} ={' '}
            {humans + bots} of {MAX_SEATS} max.
          </p>
        </>
      ) : (
        <>
          <label>
            Table seats (you + bots)
            <select
              value={seats}
              disabled={lockFields}
              onChange={(e) => onPlayerCount(Number(e.target.value))}
            >
              <option value={2}>2 seats</option>
              <option value={3}>3 seats</option>
              <option value={4}>4 seats</option>
            </select>
          </label>
          <label className="hs-setup-check">
            <input
              type="checkbox"
              checked={extraBot}
              disabled={lockFields}
              onChange={(e) => onExtraBot(e.target.checked)}
            />
            Add an extra computer player
          </label>
          <p>
            {seats + (extraBot ? 1 : 0)} players in this match. The table seats four, and the fifth seat is
            always a computer.
          </p>
        </>
      )}
      {onStartSolo ? (
        <button type="button" disabled={lockStart} onClick={onStartSolo}>
          Deal the table
        </button>
      ) : null}
      <p>
        Closest to the limit without going over wins the pot. The shortest stack caps every
        raise. Pocket cards stay hidden until showdown.
      </p>
    </div>
  )
}
