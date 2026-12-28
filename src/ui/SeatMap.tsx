import { chairsFromOccupants, type ChairView, type Occupant } from '../core/tableSeating'

function SeatState({ chair }: { chair: ChairView }) {
  if (!chair.joined) return null
  return <span className={`lobby-chair-state${chair.ready ? ' is-ready' : ''}`}>{chair.ready ? 'Ready ✓' : 'In lobby'}</span>
}

function ChairCard({ chair }: { chair: ChairView }) {
  const cls =
    chair.you ? 'is-you'
    : chair.relation === 'partner' ? 'is-partner'
    : chair.relation === 'opponent' ? 'is-opp'
    : 'is-cpu'
  const label = chair.you ? 'You' : chair.relation === 'partner' ? 'Partner' : chair.relation === 'opponent' ? 'Opponent' : 'Computer'
  return (
    <div className={`lobby-chair ${cls} team-${chair.team}`}>
      <span className="lobby-chair-num">Seat {chair.seat + 1}</span>
      <strong>{chair.name}</strong>
      <em>{label}</em>
      <SeatState chair={chair} />
    </div>
  )
}

/** Free-for-all seating: bots by chair index; chairs left out are empty. */
export type FreeForAllSeating = { bots: Record<number, string> }

function FfaChairCard({ chair, bot }: { chair: ChairView; bot?: string }) {
  const human = !chair.computer
  const cls = chair.you ? 'is-you' : human ? 'is-opp' : bot ? 'is-cpu' : 'is-empty'
  const label = chair.you ? 'You' : human ? 'Player' : bot ? 'Computer' : 'Not playing'
  return (
    <div className={`lobby-chair ${cls}`}>
      <span className="lobby-chair-num">Seat {chair.seat + 1}</span>
      <strong>{human ? chair.name : bot || 'Empty'}</strong>
      <em>{label}</em>
      {human ? <SeatState chair={chair} /> : null}
    </div>
  )
}

export function SeatMap({
  occupants,
  youSeat,
  ffa,
  summary,
}: {
  occupants: Occupant[]
  summary?: string
  youSeat: number
  ffa?: FreeForAllSeating
}) {
  const chairs = chairsFromOccupants(occupants, youSeat)
  const card = (i: number) =>
    ffa ? <FfaChairCard chair={chairs[i]!} bot={ffa.bots[i]} /> : <ChairCard chair={chairs[i]!} />
  return (
    <div className="lobby-map-wrap">
      <div className="lobby-map" role="group" aria-label="Table seating">
        <div className="lobby-north">{card(2)}</div>
        <div className="lobby-west">{card(3)}</div>
        <div className="lobby-mid">
          {ffa ? <span>Everyone for themselves</span> : (
            <>
              <span className="team-0">Seats 1 + 3</span>
              <small>vs</small>
              <span className="team-1">Seats 2 + 4</span>
            </>
          )}
        </div>
        <div className="lobby-east">{card(1)}</div>
        <div className="lobby-south">{card(0)}</div>
      </div>
      {summary ? <p className="lb-matchup">{summary}</p> : null}
      {ffa ? null : <p className="lobby-hint">Partners sit across from each other. Change chairs to switch teams.</p>}
    </div>
  )
}
