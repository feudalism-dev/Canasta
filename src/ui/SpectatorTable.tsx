import { useEffect, useMemo, useRef, useState } from 'react'
import { familyHintPresent, familyLabel, normalizeFamily, type GameFamily } from '../core/family'
import { idlePublicBoard } from '../core/publicBoard'
import { readTable } from '../core/table/observer'
import { tableGetBoard, tableStatus, type TableRosterEntry } from '../sl/tableApi'
import { ObserverBoard, ObserverWaiting } from './ObserverBoard'
import { TableFlyLayer } from './TableFlyLayer'

type Props = {
  slCap: string
  /** From MoAP URL (`family=rummy`), until the table reports its own. */
  familyHint?: string
}

/** How long a finished match stays up after the players leave it. */
const RESULT_MS = 60_000
const NO_CANASTA = idlePublicBoard()

type Table = { mode: string; family: string; roster: TableRosterEntry[] }

export function SpectatorTable({ slCap, familyHint = '' }: Props) {
  const [table, setTable] = useState<Table | null>(null)
  const [raw, setRaw] = useState('')
  const [linkOk, setLinkOk] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)
  const screen = useMemo(() => readTable(raw), [raw])

  useEffect(() => {
    // Set directly: applyUiScale would save this over the player's own HUD size.
    document.documentElement.style.setProperty('--ui-scale', '0.78')
  }, [])

  useEffect(() => {
    if (!slCap) return
    let alive = true
    let inflight = false
    let shown = ''
    let endedAt = 0
    const show = (next: string) => {
      shown = next
      setRaw(next)
    }
    const tick = async () => {
      if (inflight) return
      inflight = true
      try {
        const st = await tableStatus(slCap, 'spec', 0)
        if (!alive) return
        setLinkOk(true)
        const mode = st.mode || 'idle'
        setTable({ mode, family: st.family ?? familyHint, roster: st.roster ?? [] })
        if (mode === 'solo' || mode === 'match') {
          endedAt = 0
          const board = st.board?.trim() || (await tableGetBoard(slCap)).board?.trim() || ''
          if (alive) show(board)
        } else if (mode === 'lobby') {
          show('')
        } else if (shown) {
          endedAt ||= Date.now()
          if (!readTable(shown)?.over || Date.now() - endedAt > RESULT_MS) show('')
        }
      } catch {
        if (alive) setLinkOk(false)
      } finally {
        inflight = false
      }
    }
    void tick()
    const id = window.setInterval(() => void tick(), 1000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [slCap, familyHint])

  const hinted = table ? table.family : familyHint
  const family: GameFamily | null = screen?.family ?? (familyHintPresent(hinted) ? normalizeFamily(hinted) : null)

  return (
    <div className="spectator-root is-observer" ref={rootRef}>
      {/* Stays mounted so cards can fly from one Canasta board to the next. */}
      <TableFlyLayer board={screen?.canasta ?? NO_CANASTA} rootRef={rootRef} />
      {!slCap || !linkOk ? <p className="ob-link">Reconnecting to the table…</p> : null}
      {screen ? (
        <ObserverBoard view={screen.view} canasta={screen.canasta} family={screen.family} />
      ) : (
        <Waiting table={table} family={family} />
      )}
    </div>
  )
}

function Waiting({ table, family }: { table: Table | null; family: GameFamily | null }) {
  const name = family ? familyLabel(family) : ''
  if (table?.mode === 'lobby') {
    const joined = table.roster.filter((r) => r.joined).length
    return (
      <ObserverWaiting
        family={family}
        title={`${name || 'Game'} is about to start`}
        note={`${joined} joined. Sit down to play.`}
        roster={table.roster}
      />
    )
  }
  if (table?.mode === 'solo' || table?.mode === 'match') {
    return <ObserverWaiting family={family} title={name || 'Starting'} note="Setting up the table" />
  }
  if (family) return <ObserverWaiting family={family} title={name} note="Sit down to play" />
  return <ObserverWaiting family={null} title="Choose a game" note="Sit down and pick one from your screen" />
}
