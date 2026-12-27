import { chairsFromOccupants, SEAT_HINT, type ChairView, type Occupant } from '../core/tableSeating'

function relationClass(chair: ChairView): string {
  if (chair.you) return 'is-you'
  if (chair.relation === 'partner') return 'is-partner'
  if (chair.relation === 'opponent') return 'is-opp'
  return 'is-cpu'
}

function relationLabel(chair: ChairView): string {
  if (chair.you) return 'You'
  if (chair.relation === 'partner') return 'Partner'
  if (chair.relation === 'opponent') return 'Opponent'
  return 'Computer'
}

function ChairCard({ chair }: { chair: ChairView }) {
  const team = chair.team === 0 ? '1+3' : '2+4'
  return (
    <div className={`lobby-chair ${relationClass(chair)}`}>
      <span className="spec-seat-num">
        P{chair.seat + 1} · Team {team}
      </span>
      <strong>{chair.name}</strong>
      <em>{relationLabel(chair)}</em>
      {chair.joined ? <span className="tiny">{chair.ready ? 'Joined · Ready' : 'Joined'}</span> : null}
    </div>
  )
}

/** Free-for-all seating: bots by chair index; chairs left out are empty. */
export type FreeForAllSeating = { bots: Record<number, string> }

function FfaChairCard({ chair, bot }: { chair: ChairView; bot?: string }) {
  const human = !chair.computer
  const cls = chair.you ? 'is-you' : human ? 'is-opp' : 'is-cpu'
  const label = chair.you ? 'You' : human ? 'Opponent' : bot ? 'Computer' : 'Not playing'
  return (
    <div className={`lobby-chair ${cls}`}>
      <span className="spec-seat-num">Seat {chair.seat + 1}</span>
      <strong>{human ? chair.name : bot || 'Empty'}</strong>
      <em>{label}</em>
      {chair.joined ? <span className="tiny">{chair.ready ? 'Joined · Ready' : 'Joined'}</span> : null}
    </div>
  )
}

export function SeatMap({
  occupants,
  youSeat,
  ffa,
}: {
  occupants: Occupant[]
  youSeat: number
  ffa?: FreeForAllSeating
}) {
  const chairs = chairsFromOccupants(occupants, youSeat)
  const you = chairs[youSeat]
  const line = you ? `${you.name} is Player ${youSeat + 1}` : 'Sit a chair to pick your player number.'
  const card = (i: number) =>
    ffa ? <FfaChairCard chair={chairs[i]!} bot={ffa.bots[i]} /> : <ChairCard chair={chairs[i]!} />
  return (
    <div className="lobby-map-wrap">
      <div className="lobby-map" aria-label="Table seating">
        <div className="lobby-north">{card(2)}</div>
        <div className="lobby-west">{card(3)}</div>
        <div className="lobby-mid">
          <span>{ffa ? 'Free-for-all' : '1+3 vs 2+4'}</span>
        </div>
        <div className="lobby-east">{card(1)}</div>
        <div className="lobby-south">{card(0)}</div>
      </div>
      {ffa ? null : (
        <p className="muted tiny">{line}. {SEAT_HINT}</p>
      )}
    </div>
  )
}
