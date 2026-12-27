import '../styles/hitstay.css'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  extraBot: boolean
  onExtraBot: (on: boolean) => void
  onStartSolo?: () => void
  /** Humans seated at a shared table; omit for a solo setup. */
  humans?: number
  disabled?: boolean
  busy?: boolean
}

export function HitStaySetup({
  playerCount,
  onPlayerCount,
  extraBot,
  onExtraBot,
  onStartSolo,
  humans,
  disabled,
  busy,
}: Props) {
  const lockFields = Boolean(disabled)
  const lockStart = Boolean(disabled || busy)
  const shared = humans != null
  const floor = Math.max(2, Math.min(4, humans ?? 1))
  const seats = Math.max(floor, Math.min(4, playerCount))
  return (
    <div className="hs-setup">
      <h2>Hit, Stay</h2>
      <p className="hs-setup-lead">
        {shared ? 'Every player for themselves.' : 'Sit down with bots.'} Reveal one card, bet chips, then
        hit or stay against the limit.
      </p>
      <label>
        {shared ? 'Table seats (bots fill open seats)' : 'Table seats (you + bots)'}
        <select
          value={seats}
          disabled={lockFields}
          onChange={(e) => onPlayerCount(Number(e.target.value))}
        >
          {[2, 3, 4]
            .filter((n) => n >= floor)
            .map((n) => (
              <option key={n} value={n}>
                {n} seats
              </option>
            ))}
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
