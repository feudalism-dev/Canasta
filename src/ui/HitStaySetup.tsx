import '../styles/hitstay.css'

type Props = {
  playerCount: number
  onPlayerCount: (n: number) => void
  onStartSolo: () => void
  disabled?: boolean
  busy?: boolean
}

export function HitStaySetup({
  playerCount,
  onPlayerCount,
  onStartSolo,
  disabled,
  busy,
}: Props) {
  const lockFields = Boolean(disabled)
  const lockStart = Boolean(disabled || busy)
  return (
    <div className="hs-setup">
      <h2>Hit, Stay</h2>
      <p className="hs-setup-lead">
        Sit down with bots. Reveal one card, bet chips, then hit or stay against the limit.
      </p>
      <label>
        Players (you + bots)
        <select
          value={playerCount}
          disabled={lockFields}
          onChange={(e) => onPlayerCount(Number(e.target.value))}
        >
          <option value={2}>2 players</option>
          <option value={3}>3 players</option>
          <option value={4}>4 players</option>
          <option value={5}>5 players</option>
        </select>
      </label>
      <button type="button" disabled={lockStart} onClick={onStartSolo}>
        Deal the table
      </button>
      <p>
        Closest to the limit without going over wins the pot. The shortest stack caps every
        raise. Pocket cards stay hidden until showdown.
      </p>
    </div>
  )
}
