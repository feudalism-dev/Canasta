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
    <div className="hs-setup" style={{ display: 'grid', gap: '0.6rem', maxWidth: 400 }}>
      <label>
        Players (you + bots){' '}
        <select
          value={playerCount}
          disabled={lockFields}
          onChange={(e) => onPlayerCount(Number(e.target.value))}
        >
          <option value={2}>2</option>
          <option value={3}>3</option>
          <option value={4}>4</option>
          <option value={5}>5</option>
        </select>
      </label>
      <button type="button" disabled={lockStart} onClick={onStartSolo}>
        Start solo vs bots
      </button>
      <p style={{ fontSize: '0.8rem', opacity: 0.75, margin: 0 }}>
        Ante, roll a 5–12 limit, reveal one card, bet, then hit or stay. Closest to the
        limit without going over wins the pot. Shortest stack caps every raise. Use{' '}
        <strong>Quit to Menu</strong> anytime.
      </p>
    </div>
  )
}
