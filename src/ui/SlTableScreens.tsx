import { useEffect, useRef, useState } from 'react'
import type { HouseRules, Variant } from '../core/types'
import {
  familyHintPresent,
  familyLabel,
  parseEntitlements,
  resolveTableFamily,
  type GameFamily,
} from '../core/family'
import { GamePicker } from './GamePicker'
import type { RummyVariant } from '../core/rummy/types'
import type { TrickVariant } from '../core/trick/types'
import type { IchiVariant } from '../core/ichi/types'
import type { SkippoVariant } from '../core/skippo/types'
import type { PhaseItVariant } from '../core/phaseit/types'
import type { YotsyVariant } from '../core/yotsy/types'
import type { RowShamBoVariant } from '../core/rowshambo/types'
import { rowShamBoTip, rowShamBoVariantOptions } from '../core/rowshambo/variants'
import type { BattleFleetDifficulty, BattleFleetMode } from '../core/battlefleet/types'
import type { WarfrontAlign, WarfrontDifficulty, WarfrontTheater } from '../core/warfront/types'
import { BattleFleetSetup } from './BattleFleetSetup'
import { WarfrontSetup } from './WarfrontSetup'
import { CodeMasterSetup } from './CodeMasterSetup'
import { HitStaySetup } from './HitStaySetup'
import { GreedySetup } from './GreedySetup'
import type { GreedyConfig } from '../core/greedy/engine'
import { greedyRoster } from '../core/greedy/roster'
import type { CodeMasterHouse, CodeMasterVariant } from '../core/codemaster/types'
import { chairsFromOccupants, matchupSentence, type Occupant } from '../core/tableSeating'
import { HandAndFootHouseFields, HouseRulesPreview } from './HouseFields'
import { BetaVariantNotice } from './BetaVariantNotice'
import { VariantSelect } from './VariantSelect'
import { RummyVariantSelect } from './RummyVariantSelect'
import { TrickVariantSelect } from './TrickVariantSelect'
import { IchiVariantSelect } from './IchiVariantSelect'
import { SkippoVariantSelect } from './SkippoVariantSelect'
import { PhaseItVariantSelect } from './PhaseItVariantSelect'
import { YotsyVariantSelect } from './YotsyVariantSelect'
import { RowShamBoVariantSelect } from './RowShamBoVariantSelect'
import { SeatMap } from './SeatMap'
import { hitStayMpRoster, hitStaySoloRoster } from '../core/hitstay/roster'
import type { SlBootstrap } from '../sl/bootstrap'
import { openMatchInBrowser } from '../sl/sessionUrl'
import {
  decodeHouseCompact,
  encodeHouseCompact,
  isBetaVariant,
  isHouseRulesHandAndFoot,
  isSambaFamily,
  normalizeHouse,
} from '../core/houseRules'
import { clearMatchResume } from '../net/matchResume'
import {
  tableClaimBrowser,
  tableCreate,
  tableEnter,
  tableJoin,
  tableLeave,
  tableMintBrowser,
  tableSaveHouse,
  tableStart,
  tableStatus,
  tableEndGame,
  tableSetFamily,
  type TableStatus,
} from '../sl/tableApi'

type Props = {
  boot: SlBootstrap
  displayName: string
  onNameChange: (name: string) => void
  busy: boolean
  setBusy: (v: boolean) => void
  status: string
  setStatus: (s: string) => void
  variant: Variant
  onVariant: (v: Variant) => void
  rummyVariant: RummyVariant
  onRummyVariant: (v: RummyVariant) => void
  /** Total seats for Rummy solo/MP (2–4). Empty chairs become bots. */
  rummyPlayerCount: number
  onRummyPlayerCount: (n: number) => void
  trickVariant: TrickVariant
  onTrickVariant: (v: TrickVariant) => void
  /** Total seats for Hearts solo/MP (2–4). Empty chairs become bots. */
  trickPlayerCount: number
  onTrickPlayerCount: (n: number) => void
  ichiVariant: IchiVariant
  onIchiVariant: (v: IchiVariant) => void
  ichiPlayerCount: number
  onIchiPlayerCount: (n: number) => void
  skippoVariant: SkippoVariant
  onSkippoVariant: (v: SkippoVariant) => void
  skippoPlayerCount: number
  onSkippoPlayerCount: (n: number) => void
  phaseitVariant: PhaseItVariant
  onPhaseitVariant: (v: PhaseItVariant) => void
  phaseitPlayerCount: number
  onPhaseitPlayerCount: (n: number) => void
  yotsyVariant: YotsyVariant
  onYotsyVariant: (v: YotsyVariant) => void
  yotsyPlayerCount: number
  onYotsyPlayerCount: (n: number) => void
  rowshamboVariant: RowShamBoVariant
  onRowshamboVariant: (v: RowShamBoVariant) => void
  rowshamboPlayerCount: number
  onRowshamboPlayerCount: (n: number) => void
  rowshamboPlayTo: number
  onRowshamboPlayTo: (n: number) => void
  battlefleetMode: BattleFleetMode
  onBattlefleetMode: (m: BattleFleetMode) => void
  battlefleetPlayerCount: number
  onBattlefleetPlayerCount: (n: number) => void
  battlefleetDifficulty: BattleFleetDifficulty
  onBattlefleetDifficulty: (d: BattleFleetDifficulty) => void
  warfrontTheater: WarfrontTheater
  onWarfrontTheater: (t: WarfrontTheater) => void
  warfrontAlign: WarfrontAlign
  onWarfrontAlign: (a: WarfrontAlign) => void
  warfrontPlayerCount: number
  onWarfrontPlayerCount: (n: number) => void
  warfrontDifficulty: WarfrontDifficulty
  onWarfrontDifficulty: (d: WarfrontDifficulty) => void
  codemasterVariant: CodeMasterVariant
  onCodemasterVariant: (v: CodeMasterVariant) => void
  codemasterPlayerCount: number
  onCodemasterPlayerCount: (n: number) => void
  codemasterHouse: CodeMasterHouse
  onCodemasterHouse: (h: CodeMasterHouse) => void
  hitstayPlayerCount: number
  onHitstayPlayerCount: (n: number) => void
  hitstayExtraBot: boolean
  onHitstayExtraBot: (on: boolean) => void
  hitstayBots: number
  onHitstayBots: (n: number) => void
  greedy: {
    config: GreedyConfig
    bots: number
    players: number
    onPlayers: (n: number) => void
    onChange: (config: GreedyConfig, bots: number) => void
  }
  onFamily: (family: GameFamily) => void
  partnership: boolean
  onPartnership: (v: boolean) => void
  house: HouseRules
  onHouse: (house: HouseRules) => void
  onStartSolo: () => void | Promise<void>
  onResumeMatch?: () => void | Promise<void>
  canResumeMatch?: boolean
  onCreatedMp: (roomCode: string, tableStatus: TableStatus) => void | Promise<void>
  onJoinedMp: (roomCode: string, tableStatus: TableStatus) => void | Promise<void>
  onHostStartMp: (tableStatus?: TableStatus) => void | Promise<void>
  onLeaveLobby?: () => void | Promise<void>
  /** Drop local PeerJS before parking HUD for browser match. */
  onDetachPeer?: () => void
  /** True when this client already has match state from PeerJS. */
  peerHasState?: boolean
  onRejoinPeer?: (roomCode: string) => void | Promise<void>
  peerRoomCode?: string
  peerSeats?: { id: string; name: string; ready: boolean; isHost: boolean; avatarUid?: string; seat?: number }[]
  isPeerHost?: boolean
  onPeerReadyToggle?: (ready: boolean) => void
  onHowToPlay?: () => void
  coachTips?: boolean
  onCoachTips?: (on: boolean) => void
}

export function SlTableScreens({
  boot,
  displayName,
  onNameChange,
  busy,
  setBusy,
  status,
  setStatus,
  variant,
  onVariant,
  rummyVariant,
  onRummyVariant,
  rummyPlayerCount,
  onRummyPlayerCount,
  trickVariant,
  onTrickVariant,
  trickPlayerCount,
  onTrickPlayerCount,
  ichiVariant,
  onIchiVariant,
  ichiPlayerCount,
  onIchiPlayerCount,
  skippoVariant,
  onSkippoVariant,
  skippoPlayerCount,
  onSkippoPlayerCount,
  phaseitVariant,
  onPhaseitVariant,
  phaseitPlayerCount,
  onPhaseitPlayerCount,
  yotsyVariant,
  onYotsyVariant,
  yotsyPlayerCount,
  onYotsyPlayerCount,
  rowshamboVariant,
  onRowshamboVariant,
  rowshamboPlayerCount,
  onRowshamboPlayerCount,
  rowshamboPlayTo,
  onRowshamboPlayTo,
  battlefleetMode,
  onBattlefleetMode,
  battlefleetPlayerCount,
  onBattlefleetPlayerCount,
  battlefleetDifficulty,
  onBattlefleetDifficulty,
  warfrontTheater,
  onWarfrontTheater,
  warfrontAlign,
  onWarfrontAlign,
  warfrontPlayerCount,
  onWarfrontPlayerCount,
  warfrontDifficulty,
  onWarfrontDifficulty,
  codemasterVariant,
  onCodemasterVariant,
  codemasterPlayerCount,
  onCodemasterPlayerCount,
  codemasterHouse,
  onCodemasterHouse,
  hitstayPlayerCount,
  onHitstayPlayerCount,
  hitstayExtraBot,
  onHitstayExtraBot,
  hitstayBots,
  onHitstayBots,
  greedy,
  onFamily,
  partnership,
  onPartnership,
  house,
  onHouse,
  onStartSolo,
  onResumeMatch,
  canResumeMatch = false,
  onCreatedMp,
  onJoinedMp,
  onHostStartMp,
  onLeaveLobby,
  onDetachPeer,
  peerHasState = false,
  onRejoinPeer,
  peerRoomCode,
  peerSeats,
  isPeerHost,
  onPeerReadyToggle,
  onHowToPlay,
  coachTips = false,
  onCoachTips,
}: Props) {
  const seatedBrowser = boot.client === 'browser' && !!boot.token
  const [entered, setEntered] = useState(false)
  const [table, setTable] = useState<TableStatus | null>(null)
  const [err, setErr] = useState('')
  const [mintBusy, setMintBusy] = useState(false)
  const enterLock = useRef(false)
  const browserClaimLock = useRef(false)
  const loadedHouseRef = useRef('')

  useEffect(() => {
    if (!isHouseRulesHandAndFoot(variant)) return
    const raw = table?.house || ''
    if (!raw || raw === loadedHouseRef.current) return
    const decoded = decodeHouseCompact(raw)
    if (!decoded) return
    loadedHouseRef.current = raw
    onHouse(decoded)
  }, [variant, table?.house, onHouse])

  const isHub = Boolean(table?.hub)
  const hubFamilyRaw = String(table?.family || '')
    .trim()
    .toLowerCase()
  const hubPicking = isHub && !hubFamilyRaw
  const ownedFamilies = parseEntitlements(table?.entitlements)

  useEffect(() => {
    // Hub: table.family is source of truth (empty = picker). Do not invent canasta.
    if (table?.hub) {
      if (hubFamilyRaw) onFamily(resolveTableFamily(table.family))
      return
    }
    // Never push the canasta default while status has not answered yet — that flashes
    // Hand & Foot on Rummy tables (shared HUD MoAP historically omitted ?family=).
    if (!familyHintPresent(table?.family, boot.family)) return
    onFamily(resolveTableFamily(table?.family, boot.family))
  }, [table?.hub, table?.family, hubFamilyRaw, boot.family, onFamily])

  const familyKnown = isHub ? Boolean(hubFamilyRaw) : familyHintPresent(table?.family, boot.family)
  const family = resolveTableFamily(table?.family, boot.family)
  const isRummyTable = family === 'rummy'
  const isTrickTable = family === 'trick'
  const isIchiTable = family === 'ichi'
  const isSkippoTable = family === 'skippo'
  const isPhaseitTable = family === 'phaseit'
  const isYotsyTable = family === 'yotsy'
  const isRowshamboTable = family === 'rowshambo'
  const isBattlefleetTable = family === 'battlefleet'
  const isWarfrontTable = family === 'warfront'
  const isCodemasterTable = family === 'codemaster'
  const isHitstayTable = family === 'hitstay'
  const isGreedyTable = family === 'greedy'
  const isCanastaTable = family === 'canasta'

  const enterTable = async (name: string) => {
    if (!boot.slCap) throw new Error('Waiting for table HTTP-IN URL')
    const st = await tableEnter(boot.slCap, boot.uid, boot.seat, name)
    setTable(st)
    if (!st.ok) throw new Error(st.error || 'Enter failed')
    setEntered(true)
    setStatus(seatedBrowser ? 'Browser match — linked to your table seat.' : 'Seated — this HUD drives the table.')
  }

  const refresh = async () => {
    if (!boot.slCap) return
    try {
      const st = await tableStatus(boot.slCap, boot.uid, boot.seat)
      setTable(st)
      setErr(st.ok ? '' : st.error || 'Table error')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Cannot reach table')
    }
  }

  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => void refresh(), 3000)
    return () => window.clearInterval(id)
  }, [boot.slCap, boot.uid, boot.seat, entered])

  useEffect(() => {
    if (entered || !boot.slCap || enterLock.current) return
    enterLock.current = true
    let cancelled = false
    void (async () => {
      setBusy(true)
      try {
        await enterTable(displayName)
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : 'Enter failed')
          enterLock.current = false
        }
      } finally {
        // Always clear — unmount during family switch used to leave busy stuck,
        // which disabled the next family's setup controls.
        setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [boot.slCap, boot.uid, boot.seat])

  // Seated browser: claim minted token then attach PeerJS as guest.
  useEffect(() => {
    if (!seatedBrowser || !entered || !boot.slCap || !boot.token || !boot.room) return
    if (browserClaimLock.current) return
    browserClaimLock.current = true
    let cancelled = false
    void (async () => {
      setBusy(true)
      try {
        const st = await tableClaimBrowser(boot.slCap, boot.uid, boot.seat, boot.token)
        if (!st.ok) throw new Error(st.error || 'Browser claim failed')
        if (cancelled) return
        setTable(st)
        const room = (st.roomCode || boot.room || '').toUpperCase()
        await onJoinedMp(room, st)
        setStatus(`Browser match · room ${room}`)
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : 'Browser claim failed')
          browserClaimLock.current = false
        }
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [seatedBrowser, entered, boot.slCap, boot.uid, boot.seat, boot.token, boot.room])

  const mode = table?.mode || 'idle'
  const activeCount = table?.activeCount ?? 0
  const me = table?.roster?.find((r) => r.uid.toLowerCase() === boot.uid.toLowerCase())
  const iAmHost = (table?.hostUid || '').toLowerCase() === boot.uid.toLowerCase()
  const iAmSolo = (table?.soloUid || '').toLowerCase() === boot.uid.toLowerCase()
  const iJoined = !!me?.joined
  const tableBusy = mode !== 'idle'
  const canSolo = !seatedBrowser && entered && !tableBusy && activeCount <= 1
  const canCreate = !seatedBrowser && entered && !tableBusy && activeCount >= 2
  const canJoin = !seatedBrowser && entered && mode === 'lobby' && !iJoined
  const canMintBrowser =
    !seatedBrowser && entered && iJoined && !iAmHost && (mode === 'lobby' || mode === 'match')
  const peerLive = Boolean(peerRoomCode) || Boolean(peerSeats && peerSeats.length)
  const matchWithoutState = mode === 'match' && iJoined && !peerHasState
  const showMpLobby = mode === 'lobby' || mode === 'match' || !!peerRoomCode || !!boot.room
  /** Host may tweak game + house rules until the match has actually started. */
  const rulesLocked = peerHasState || mode === 'match'
  const canEditRules =
    !rulesLocked && (Boolean(isPeerHost) || iAmHost || (mode === 'idle' && !table?.roomCode))
  /** Soft Menu leave / HUD restart leaves the table in solo with no lobby UI — need an explicit unlock. */
  const canFreeTable =
    !seatedBrowser &&
    entered &&
    (mode === 'solo' || mode === 'resetting' || (mode === 'match' && !peerLive && (iAmHost || iJoined)))
  const youSeat = me?.seat ?? (boot.seat >= 0 ? boot.seat : 0)
  const myPeer = (peerSeats || []).find((s) => (s.avatarUid || '').toLowerCase() === boot.uid.toLowerCase())
  const iAmReady = !!myPeer?.ready
  const peerLobby = peerSeats || []
  const allPeersReady = peerLobby.length > 0 && peerLobby.every((s) => s.ready)
  const notReadyNames = peerLobby.filter((s) => !s.ready).map((s) => s.name)
  const occupants: Occupant[] = (table?.roster || [])
    .filter((r) => r.seat >= 0)
    .map((r) => {
      const peer = (peerSeats || []).find((s) => (s.avatarUid || '').toLowerCase() === r.uid.toLowerCase())
      return {
        seat: r.seat,
        name: r.name,
        uid: r.uid,
        joined: r.joined,
        ready: peer?.ready,
      }
    })
  const seating =
    occupants.length > 0
      ? occupants
      : [{ seat: youSeat, name: displayName || 'You', uid: boot.uid, joined: iJoined }]
  const hitstaySeated = seating.map((o) => ({ ...o, joined: true }))
  const hitstayHumans = hitstaySeated.filter((o) => o.seat >= 0 && o.seat < 4).length
  const hitstayMp = showMpLobby || activeCount >= 2 || hitstayHumans >= 2
  const hitstayRoster = !isHitstayTable
    ? []
    : hitstayMp
      ? hitStayMpRoster(hitstaySeated, hitstayBots)
      : hitStaySoloRoster(hitstaySeated, hitstayPlayerCount, hitstayExtraBot)
  const greedySeats = !isGreedyTable
    ? []
    : hitstayMp
      ? greedyRoster(hitstaySeated, greedy.bots)
      : greedyRoster(hitstaySeated.slice(0, 1), greedy.players - 1)
  const greedyNames = greedySeats.map((r) => (r.isBot ? `${r.name} (bot)` : r.name))
  const hitstayFfa = isHitstayTable
    ? { bots: Object.fromEntries(hitstayRoster.filter((r) => r.isBot).map((r) => [r.seatIndex, r.displayName])) }
    : isGreedyTable
      ? { bots: Object.fromEntries(greedySeats.filter((r) => r.isBot).map((r) => [r.seat, r.name])) }
      : undefined
  const hitstayNames = hitstayRoster.map((r) => (r.isBot ? `${r.displayName} (bot)` : r.displayName))
  const matchup = isGreedyTable
    ? `Free-for-all with ${greedyNames.length} players: ${greedyNames.join(', ')}.`
    : isHitstayTable
    ? `Free-for-all with ${hitstayNames.length} players: ${hitstayNames.join(', ')}.`
    : matchupSentence(chairsFromOccupants(seating, youSeat), youSeat)

  if (!entered) {
    return (
      <div className="shell-menu">
        <div className="menu-card">
          <p className="brand-kicker">Table · Seat {boot.seat >= 0 ? boot.seat + 1 : '?'}</p>
          <h1>Table</h1>
          <p>Waiting for the table handshake…</p>
          {err ? <p className="error">{err}</p> : null}
          <button
            type="button"
            className="btn primary"
            disabled={busy || !boot.slCap}
            onClick={() => {
              enterLock.current = false
              void enterTable(displayName).catch((e) => setErr(e instanceof Error ? e.message : 'Enter failed'))
            }}
          >
            Retry enter
          </button>
        </div>
      </div>
    )
  }

  if (hubPicking) {
    return (
      <div className="shell-menu">
        <div className="menu-card game-picker-shell">
          <p className="brand-kicker">
            Seat {youSeat + 1} · Game selection
            {seatedBrowser ? ' · browser' : ''}
          </p>
          <h1>Choose a game</h1>
          <p className="muted">
            Tap a game you own. Gray cards are not registered for this table owner yet.
          </p>
          {err ? <p className="error">{err}</p> : null}
          <GamePicker
            owned={ownedFamilies}
            busy={busy}
            onLockedPick={(fam) => {
              setErr(
                `${familyLabel(fam)} is not registered for this table owner yet. ` +
                  `Wear a Register box with GRANT_FAMILY set to "${fam}", complete registration, ` +
                  `then use Refresh entitlements (or re-sit).`,
              )
            }}
            onPick={(fam) => {
              void (async () => {
                setBusy(true)
                setErr('')
                try {
                  const st = await tableSetFamily(boot.slCap, boot.uid, youSeat, fam)
                  if (!st.ok) throw new Error(st.error || 'Could not select game')
                  // Optimistic family: set_family responds with status that can lag LSD
                  // by a tick, which used to flash Hand & Foot for Battle Fleet.
                  setTable({ ...st, hub: true, family: fam })
                  onFamily(fam)
                  setStatus(`Selected ${familyLabel(fam)}`)
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Could not select game')
                } finally {
                  setBusy(false)
                }
              })()
            }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="shell-menu">
      <div className="menu-card">
        <p className="brand-kicker">
          Seat {youSeat + 1} · {mode}
          {seatedBrowser ? ' · browser' : ''}
        </p>
        <h1>
          {!familyKnown
            ? 'Table lobby'
            : isRummyTable
              ? 'Rummy'
              : isTrickTable
                ? 'Rooster'
                : isIchiTable
                  ? 'Ichi'
                  : isSkippoTable
                    ? 'Skippo'
                    : isPhaseitTable
                      ? 'Phase It'
                      : isYotsyTable
                        ? 'Yotsy'
                        : isRowshamboTable
                          ? 'Row! Sham! Bo!'
                          : isBattlefleetTable
                            ? 'Battle Fleet'
                            : isWarfrontTable
                              ? 'Warfront'
                              : isCodemasterTable
                                ? 'Code Master'
                                : isHitstayTable
                                  ? 'Hit, Stay'
                                  : isGreedyTable
                                    ? 'Greedy'
                                    : 'Hand & Foot / Canasta'}
        </h1>
        {isHub && mode === 'idle' ? (
          <button
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true)
                setErr('')
                try {
                  const st = await tableSetFamily(boot.slCap, boot.uid, youSeat, null)
                  if (!st.ok) throw new Error(st.error || 'Could not open game selection')
                  setTable({ ...st, hub: true, family: '' })
                  setStatus('Choose a game')
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Could not open game selection')
                } finally {
                  setBusy(false)
                }
              })()
            }}
          >
            All games
          </button>
        ) : null}
        {!familyKnown ? (
          <p className="muted">Connecting to this table…</p>
        ) : isHub ? (
          <p className="muted">Lobby for this parlor game. Use All games when idle to switch.</p>
        ) : isRummyTable ? (
          <p className="muted">This table is locked to the Rummy family (creator SKU).</p>
        ) : isTrickTable ? (
          <p className="muted">This table is locked to the Rooster family (Rooster, Hearts, Spades…).</p>
        ) : isIchiTable ? (
          <p className="muted">This table is locked to the Ichi family (creator SKU).</p>
        ) : isSkippoTable ? (
          <p className="muted">This table is locked to the Skippo family (creator SKU).</p>
        ) : isPhaseitTable ? (
          <p className="muted">This table is locked to the Phase It family (creator SKU).</p>
        ) : isYotsyTable ? (
          <p className="muted">This table is locked to the Yotsy family (creator SKU).</p>
        ) : isRowshamboTable ? (
          <p className="muted">This table is locked to the Row! Sham! Bo! family (creator SKU).</p>
        ) : isBattlefleetTable ? (
          <p className="muted">Battle Fleet — naval strategy. Use All games when idle to switch.</p>
        ) : isWarfrontTable ? (
          <p className="muted">Warfront — theater command. Use All games when idle to switch.</p>
        ) : isCodemasterTable ? (
          <p className="muted">Code Master — crack the code. Use All games when idle to switch.</p>
        ) : isHitstayTable ? (
          <p className="muted">Hit, Stay — closest to the limit. Use All games when idle to switch.</p>
        ) : isGreedyTable ? (
          <p className="muted">Greedy — push your luck with six dice.</p>
        ) : null}
        <label>
          Name
          <input value={displayName} onChange={(e) => onNameChange(e.target.value)} />
        </label>
        {isRummyTable ? (
          <RummyVariantSelect value={rummyVariant} disabled={!canEditRules} onChange={onRummyVariant} />
        ) : isTrickTable ? (
          <TrickVariantSelect value={trickVariant} disabled={!canEditRules} onChange={onTrickVariant} />
        ) : isIchiTable ? (
          <IchiVariantSelect value={ichiVariant} disabled={!canEditRules} onChange={onIchiVariant} />
        ) : isSkippoTable ? (
          <SkippoVariantSelect value={skippoVariant} disabled={!canEditRules} onChange={onSkippoVariant} />
        ) : isPhaseitTable ? (
          <PhaseItVariantSelect value={phaseitVariant} disabled={!canEditRules} onChange={onPhaseitVariant} />
        ) : isYotsyTable ? (
          <YotsyVariantSelect value={yotsyVariant} disabled={!canEditRules} onChange={onYotsyVariant} />
        ) : isRowshamboTable ? (
          <RowShamBoVariantSelect
            value={rowshamboVariant}
            playTo={rowshamboPlayTo}
            disabled={!canEditRules}
            onChange={onRowshamboVariant}
            onPlayTo={onRowshamboPlayTo}
          />
        ) : isBattlefleetTable ? (
          <BattleFleetSetup
            playerCount={battlefleetPlayerCount}
            onPlayerCount={onBattlefleetPlayerCount}
            mode={battlefleetMode}
            onMode={onBattlefleetMode}
            difficulty={battlefleetDifficulty}
            onDifficulty={onBattlefleetDifficulty}
            disabled={!canEditRules || seatedBrowser}
            busy={busy}
            onStartSolo={() => void onStartSolo()}
          />
        ) : isWarfrontTable ? (
          <WarfrontSetup
            playerCount={warfrontPlayerCount}
            onPlayerCount={onWarfrontPlayerCount}
            theater={warfrontTheater}
            onTheater={onWarfrontTheater}
            align={warfrontAlign}
            onAlign={onWarfrontAlign}
            difficulty={warfrontDifficulty}
            onDifficulty={onWarfrontDifficulty}
            disabled={!canEditRules || seatedBrowser}
            busy={busy}
            onStartSolo={() => void onStartSolo()}
          />
        ) : isCodemasterTable ? (
          <CodeMasterSetup
            playerCount={codemasterPlayerCount}
            onPlayerCount={onCodemasterPlayerCount}
            variant={codemasterVariant}
            onVariant={onCodemasterVariant}
            house={codemasterHouse}
            onHouse={onCodemasterHouse}
            disabled={!canEditRules || seatedBrowser}
            busy={busy}
            onStartSolo={() => void onStartSolo()}
          />
        ) : isGreedyTable ? (
          <GreedySetup
            config={greedy.config}
            onConfig={(c) => greedy.onChange(c, greedy.bots)}
            playerCount={greedy.players}
            onPlayerCount={greedy.onPlayers}
            multiplayer={
              hitstayMp
                ? { humans: hitstayHumans, bots: greedy.bots, onBots: (n) => greedy.onChange(greedy.config, n) }
                : undefined
            }
            disabled={!canEditRules || seatedBrowser}
          />
        ) : isHitstayTable ? (
          <HitStaySetup
            playerCount={hitstayPlayerCount}
            onPlayerCount={onHitstayPlayerCount}
            extraBot={hitstayExtraBot}
            onExtraBot={onHitstayExtraBot}
            multiplayer={hitstayMp ? { humans: hitstayHumans, bots: hitstayBots, onBots: onHitstayBots } : undefined}
            disabled={!canEditRules || seatedBrowser}
            busy={busy}
            onStartSolo={canSolo ? () => void onStartSolo() : undefined}
          />
        ) : (
          <label>
            Game
            <VariantSelect value={variant} disabled={!canEditRules} onChange={(next) => {
                onVariant(next)
                if (isHouseRulesHandAndFoot(next) && table?.house) {
                  const decoded = decodeHouseCompact(table.house)
                  if (decoded) onHouse(decoded)
                }
              }}
            />
          </label>
        )}
        {!canEditRules ? (
          <p className="muted">
            {mode === 'match'
              ? 'Game choice is locked while a match is running.'
              : mode === 'solo'
                ? 'Table is still locked from a previous solo game — Free table below, then change game.'
                : mode === 'lobby'
                  ? 'Only the lobby host can change the game until the match starts.'
                  : 'Game choice is locked for this table state.'}
          </p>
        ) : null}
        {isCanastaTable && isBetaVariant(variant) ? <BetaVariantNotice compact /> : null}
        {isCanastaTable && isSambaFamily(variant) ? <HouseRulesPreview house={house} variant={variant} /> : null}
        {!seatedBrowser && isCanastaTable ? (
          <>
            <label className="check">
              <input type="checkbox" checked={partnership} onChange={(e) => onPartnership(e.target.checked)} />
              Solo with AI partner (4 hands)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={coachTips}
                onChange={(e) => onCoachTips?.(e.target.checked)}
              />
              Coach — tips on how to play
            </label>
          </>
        ) : null}
        {!seatedBrowser && isRummyTable ? (
          <>
            <label>
              Players at the table (you + bots in empty seats)
              <select
                value={rummyVariant === 'gin' || rummyVariant === 'oklahoma' ? 2 : rummyPlayerCount}
                disabled={!canEditRules || rummyVariant === 'gin' || rummyVariant === 'oklahoma'}
                onChange={(e) => onRummyPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2 — you + 1 bot</option>
                {rummyVariant !== 'gin' && rummyVariant !== 'oklahoma' ? (
                  <>
                    <option value={3}>3 — you + 2 bots</option>
                    <option value={4}>4 — you + 3 bots</option>
                  </>
                ) : null}
              </select>
            </label>
            <p className="muted">
              {rummyVariant === 'gin'
                ? 'Gin Rummy is always 2 players. Knock with ≤10 deadwood; first to 100 (highest) wins.'
                : rummyVariant === 'oklahoma'
                  ? 'Oklahoma Gin is always 2 players. Knock limit comes from the upcard; play to 150 (highest).'
                  : rummyVariant === 'rummy500'
                    ? 'Rummy 500: meld scoring to 500 (highest). Tap any discard card to take it and everything above.'
                    : rummyVariant === 'kalooki'
                      ? 'Kalooki (open): 2 decks + jokers, 9 hands — lowest score wins. Free-for-all.'
                      : 'Standard Rummy is free-for-all (no partners). Multiplayer: empty chairs are bots; humans Join their seat.'}
            </p>
          </>
        ) : null}
        {!seatedBrowser && isTrickTable ? (
          <>
            {trickVariant === 'hearts' || trickVariant === 'ohhell' ? (
              <label>
                Players at the table (humans + bots in empty seats)
                <select
                  value={trickPlayerCount}
                  disabled={!canEditRules}
                  onChange={(e) => onTrickPlayerCount(Number(e.target.value))}
                >
                  <option value={2}>2 — 1v1 bot (solo) or 2 humans</option>
                  <option value={3}>3 — 1v2 bots, or 2 humans + 1 bot</option>
                  <option value={4}>4 — 1v3 / 2v2 / 3v1 bots, or 4 humans</option>
                </select>
              </label>
            ) : null}
            <p className="muted">
              {trickVariant === 'hearts'
                ? `Hearts (${trickPlayerCount} seats): empty chairs become bots.`
                : trickVariant === 'ohhell'
                  ? `Oh Hell (${trickPlayerCount} seats): bid exact tricks; empty chairs are bots.`
                  : trickVariant === 'rooster'
                    ? 'Rooster is always 4 — partners across. Nest, trump, to 300.'
                    : trickVariant === 'spades'
                      ? 'Spades is always 4 — partners across. Bid tricks / Nil / bags, to 500.'
                      : trickVariant === 'euchre'
                        ? 'Euchre is always 4 — partners across. Short deck, to 10.'
                        : 'Pick a ready trick game to play.'}
            </p>
          </>
        ) : null}
        {!seatedBrowser && isIchiTable ? (
          <>
            <label>
              Players at the table (humans + bots in empty seats)
              <select
                value={ichiPlayerCount}
                disabled={!canEditRules}
                onChange={(e) => onIchiPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2 — 1v1 bot (solo) or 2 humans</option>
                <option value={3}>3 — 1v2 bots, or 2 humans + 1 bot</option>
                <option value={4}>4 — 1v3 / 2v2 / 3v1 bots, or 4 humans</option>
              </select>
            </label>
            <p className="muted">
              {ichiPlayerCount} seats · Ichi color cards (no suits). Empty chairs become bots.
              Pick a ready variant above — Classic / Flip to 500; Eights / Twin Piles / Switch to 200;
              Palace first to 3 hand wins.
            </p>
          </>
        ) : null}
        {!seatedBrowser && isSkippoTable ? (
          <>
            <label>
              Players at the table (humans + bots in empty seats)
              <select
                value={skippoVariant === 'partners' ? 4 : skippoPlayerCount}
                disabled={!canEditRules || skippoVariant === 'partners'}
                onChange={(e) => onSkippoPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2 — 1v1 bot (solo) or 2 humans</option>
                <option value={3}>3 — 1v2 bots, or 2 humans + 1 bot</option>
                <option value={4}>4 — 1v3 / 2v2 / 3v1 bots, or 4 humans</option>
              </select>
            </label>
            <p className="muted">
              {skippoVariant === 'partners'
                ? 'Partners is always 4 — sit across from your teammate. Empty chairs become bots.'
                : skippoVariant === 'short'
                  ? `${skippoPlayerCount} seats · stock 20 · match to 300. Empty chairs become bots.`
                  : skippoVariant === 'jumpin'
                    ? `${skippoPlayerCount} seats · jump in with exact ranks off-turn. Empty chairs become bots.`
                    : `${skippoPlayerCount} seats · stock 30 · match to 500. Empty chairs become bots.`}
            </p>
          </>
        ) : null}
        {!seatedBrowser && isPhaseitTable ? (
          <>
            <label className="field">
              <span>Players</span>
              <select
                value={phaseitPlayerCount}
                disabled={!canEditRules}
                onChange={(e) => onPhaseitPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
              </select>
            </label>
            <p className="muted">
              {phaseitPlayerCount} seats · race through 10 phases. Empty chairs become bots.
            </p>
          </>
        ) : null}
{!seatedBrowser && isYotsyTable ? (
          <>
            <label className="field">
              <span>Players</span>
              <select
                value={yotsyPlayerCount}
                disabled={!canEditRules}
                onChange={(e) => onYotsyPlayerCount(Number(e.target.value))}
              >
                <option value={1}>1 — practice</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
              </select>
            </label>
            <p className="muted">
              {yotsyPlayerCount} seats · five dice ·{' '}
              {yotsyVariant === 'kismet'
                ? '15 boxes (Kismet)'
                : yotsyVariant === 'yacht'
                  ? '12 boxes (Yacht)'
                  : yotsyVariant === 'generala'
                    ? '11 boxes (Generala)'
                    : '13 boxes'}
              . Empty chairs become bots.
            </p>
          </>
        ) : null}
        {!seatedBrowser && isRowshamboTable ? (
          <>
            <label className="field">
              <span>Players</span>
              <select
                value={rowshamboPlayerCount}
                disabled={!canEditRules}
                onChange={(e) => onRowshamboPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
              </select>
            </label>
            <p className="muted">
              {rowshamboPlayerCount} seats · first to {rowshamboPlayTo}. {rowShamBoTip(rowshamboVariant)}{' '}
              Empty chairs become bots.
            </p>
          </>
        ) : null}
        {isCanastaTable && isHouseRulesHandAndFoot(variant) ? (
          <>
            {showMpLobby && !rulesLocked ? (
              <p className="muted">
                {canEditRules
                  ? 'Change house rules until Start. Any change clears Ready — everyone must Ready again to accept the current pack.'
                  : 'Ready means you accept the house rules below. Use Not ready while debating; the host can Start when everyone is Ready.'}
              </p>
            ) : null}
            <HouseRulesPreview house={house} variant={variant} />
            <HandAndFootHouseFields
              house={house}
              editable={canEditRules}
              onChange={onHouse}
            />
            {canEditRules && table?.ownerUid && table.ownerUid.toLowerCase() === boot.uid.toLowerCase() ? (
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true)
                    try {
                      const st = await tableSaveHouse(
                        boot.slCap,
                        boot.uid,
                        youSeat,
                        encodeHouseCompact(normalizeHouse(house)),
                      )
                      if (!st.ok) throw new Error(st.error || 'Save failed')
                      setTable(st)
                      loadedHouseRef.current = encodeHouseCompact(normalizeHouse(house))
                      setStatus('House rules saved on this table.')
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Save failed')
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                Save house rules to table
              </button>
            ) : null}
            {canEditRules &&
            !(table?.ownerUid && table.ownerUid.toLowerCase() === boot.uid.toLowerCase()) ? (
              <p className="muted">Tweaks apply to this match. Only the table owner can Save as the table default.</p>
            ) : null}
          </>
        ) : null}
        <SeatMap occupants={seating} youSeat={youSeat} ffa={hitstayFfa} />
        <p className="muted">{matchup}</p>
        {!seatedBrowser ? (
          <>
            {canResumeMatch && onResumeMatch ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void onResumeMatch()}
              >
                Resume paused game
              </button>
            ) : null}
            {canFreeTable || canResumeMatch ? (
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true)
                    setErr('')
                    try {
                      clearMatchResume()
                      if (boot.slCap) {
                        const st = await tableEndGame(boot.slCap, boot.uid, youSeat)
                        setTable(st)
                        if (!st.ok) throw new Error(st.error || 'Could not free table')
                      }
                      setStatus('Table freed — pick a game and Play Solo.')
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Could not free table')
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                {canResumeMatch ? 'Abandon paused game' : 'Free table'}
              </button>
            ) : null}
            {canFreeTable && !canResumeMatch ? (
              <p className="error">
                {mode === 'solo'
                  ? iAmSolo
                    ? 'This table is locked in solo from an earlier game (Menu / HUD restart). Free table to play again.'
                    : 'Another seat holds the solo lock. Free table if you are that player, or wait for them to finish.'
                  : `Table mode is “${mode}” — free it before starting a new solo game.`}
              </p>
            ) : null}
            <button
              type="button"
              className="btn primary"
              disabled={!canSolo || busy || canResumeMatch}
              onClick={() => void onStartSolo()}
            >
              Play Solo vs Computer
            </button>
            <p className="muted">
              {canResumeMatch
                ? 'A game is paused for this seat (about 60 seconds). Resume it, or Abandon to start fresh.'
                : !canSolo && tableBusy
                  ? `Solo stays off while the table is “${mode}”.`
                  : isTrickTable ||
                      isIchiTable ||
                      isSkippoTable ||
                      isPhaseitTable ||
                      isYotsyTable ||
                      isRowshamboTable
                    ? 'Solo fills empty seats with bots. Multiplayer: Create with 2+ humans, pick seat count, Start fills the rest with bots.'
                    : isBattlefleetTable
                      ? 'Solo fills empty seats with bots. Multiplayer: Create room, Ready up, host Starts — empty chairs become bots. Teams use opposite seats as partners.'
                    : isWarfrontTable
                      ? 'Solo fills empty seats with bots. Capture depots/ports for PP & VP. Multiplayer: Create room — empty chairs become bots. 2v2 uses opposite seats as partners.'
                    : isCodemasterTable
                      ? 'Solo races the secret code (bots fill extra seats). Multiplayer peer lobby comes next — for now use Solo vs Computer at the table.'
                    : isGreedyTable
                      ? 'Solo plays against bots. Multiplayer: Create with 2+ humans, add bots up to 4 players, Ready up, and the host starts.'
                    : isHitstayTable
                      ? 'Solo plays against bots. Multiplayer: Create with 2+ humans, add up to 3 bots, Ready up, and the host starts.'
                    : isRummyTable
                      ? 'Solo and multiplayer use your player count — empty chairs are computers.'
                      : 'Multiplayer is always four hands. Seating picks teams — empty chairs are computers.'}
            </p>
          </>
        ) : (
          <p className="muted">You joined from a minted link. Stay seated in Second Life. Host plays on the HUD.</p>
        )}
        {canCreate ? (
          <button
            type="button"
            className="btn secondary"
            disabled={
              busy ||
              (isTrickTable &&
                !['hearts', 'rooster', 'spades', 'euchre', 'ohhell'].includes(trickVariant)) ||
              (isIchiTable &&
                !['classic', 'eights', 'dos', 'switch', 'palace', 'flip'].includes(ichiVariant)) ||
              (isSkippoTable &&
                !['classic', 'short', 'partners', 'jumpin'].includes(skippoVariant)) ||
              (isPhaseitTable && !['classic', 'masters', 'sprint'].includes(phaseitVariant)) ||
              (isYotsyTable &&
                !['classic', 'kismet', 'yacht', 'generala'].includes(yotsyVariant)) ||
              (isRowshamboTable &&
                !rowShamBoVariantOptions().some((o) => o.value === rowshamboVariant && o.ready)) ||
              isCodemasterTable
            }
            onClick={async () => {
              setBusy(true)
              try {
                const st = await tableCreate(boot.slCap, boot.uid, youSeat)
                if (!st.ok || !st.roomCode) throw new Error(st.error || 'Create failed')
                await onCreatedMp(st.roomCode, st)
                setStatus(`Room ${st.roomCode}`)
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Create failed')
              } finally {
                setBusy(false)
              }
            }}
          >
            Create Multiplayer
          </button>
        ) : null}
        {canCreate && isCodemasterTable ? (
          <p className="muted">Multiplayer rooms for Code Master are not wired yet — use Solo vs Computer.</p>
        ) : null}
        {canJoin && table?.roomCode ? (
          <button
            type="button"
            className="btn secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const st = await tableJoin(boot.slCap, boot.uid, youSeat)
                if (!st.ok) throw new Error(st.error || 'Join failed')
                setTable(st)
                try {
                  await onJoinedMp(st.roomCode || table.roomCode || '', st)
                } catch (peerErr) {
                  setErr(
                    `${peerErr instanceof Error ? peerErr.message : 'Peer link failed'} — use Play match in browser.`,
                  )
                  setStatus(`Joined room ${st.roomCode || table.roomCode} (HUD peer failed)`)
                  return
                }
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Join failed')
              } finally {
                setBusy(false)
              }
            }}
          >
            Join {table.roomCode} as Player {youSeat + 1}
          </button>
        ) : null}
        {showMpLobby ? (
          <>
            <p>
              Room <strong>{peerRoomCode || table?.roomCode || boot.room}</strong>
            </p>
            <ul>
              {(peerSeats || []).map((s) => (
                <li key={s.id}>
                  {s.isHost ? '[Host] ' : ''}
                  {s.name}
                  {s.ready ? ' — Ready ✓' : ' — Not ready'}
                </li>
              ))}
            </ul>
            {peerLive && !allPeersReady && !rulesLocked ? (
              <p className="muted">
                Waiting on Ready (rules acceptance): {notReadyNames.join(', ') || 'someone'}
              </p>
            ) : null}
            {!peerLive && iJoined ? (
              <p className="error">
                {seatedBrowser
                  ? 'Peer link not connected — Ready cannot sync. Fix WebRTC or ask the host to wait.'
                  : 'Peer link not connected on this HUD. Use Play match in browser below.'}
              </p>
            ) : null}
            {matchWithoutState ? (
              <p className="error">
                Match already started, but this page never received the game. Reconnect to the host peer.
              </p>
            ) : null}
            {matchWithoutState ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    const room = (peerRoomCode || table?.roomCode || boot.room || '').toUpperCase()
                    if (!room) {
                      setErr('No room code to reconnect')
                      return
                    }
                    setBusy(true)
                    setErr('')
                    try {
                      await onRejoinPeer?.(room)
                      setStatus(`Reconnected · room ${room}`)
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Reconnect failed')
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                Reconnect to match
              </button>
            ) : null}
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                if (!peerLive) {
                  setErr(
                    seatedBrowser
                      ? 'No peer link — Ready needs WebRTC to accept the house rules.'
                      : 'No peer link — use Play match in browser to Ready up.',
                  )
                  return
                }
                onPeerReadyToggle?.(!iAmReady)
              }}
            >
              {iAmReady ? 'Not ready' : 'Ready — accept these rules'}
            </button>
            {canMintBrowser ? (
              <button
                type="button"
                className="btn primary"
                disabled={mintBusy}
                onClick={() => {
                  void (async () => {
                    setMintBusy(true)
                    setErr('')
                    try {
                      onDetachPeer?.()
                      const st = await tableMintBrowser(boot.slCap, boot.uid, youSeat)
                      if (!st.ok || !st.token) throw new Error(st.error || 'Mint failed')
                      const room = (st.roomCode || table?.roomCode || '').toUpperCase()
                      if (!room) throw new Error('No room code')
                      setStatus('Opening browser match… HUD will park.')
                      await openMatchInBrowser(boot, room, st.token, family)
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Mint failed')
                    } finally {
                      setMintBusy(false)
                    }
                  })()
                }}
              >
                Play match in browser
              </button>
            ) : null}
            {isPeerHost && iAmHost ? (
              <button
                type="button"
                className="btn primary"
                disabled={!allPeersReady || busy}
                onClick={async () => {
                  if (!allPeersReady) {
                    setErr(
                      `Everyone must Ready first (accepts current house rules). Still waiting: ${notReadyNames.join(', ')}`,
                    )
                    return
                  }
                  const sitting = (table?.roster || []).filter((r) => r.seat >= 0)
                  const notJoined = sitting.filter((r) => !r.joined)
                  if (notJoined.length) {
                    setErr(
                      `${notJoined.map((r) => r.name).join(', ')} must Join before Start.${isHitstayTable || isGreedyTable ? '' : ' Switch seats first if the teams are wrong.'}`,
                    )
                    return
                  }
                  let latest = table || undefined
                  if (boot.slCap) {
                    latest = await tableStatus(boot.slCap, boot.uid, youSeat)
                    setTable(latest)
                    await tableStart(boot.slCap, boot.uid, youSeat)
                  }
                  await onHostStartMp(latest)
                }}
              >
                Start Match
              </button>
            ) : null}
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => {
                void (async () => {
                  setBusy(true)
                  setErr('')
                  try {
                    await onLeaveLobby?.()
                    if (boot.slCap) {
                      await tableLeave(boot.slCap, boot.uid, youSeat)
                      const enteredAgain = await tableEnter(boot.slCap, boot.uid, youSeat, displayName)
                      setTable(enteredAgain)
                      setStatus(
                        enteredAgain.mode === 'lobby'
                          ? 'Left the room — Join again when ready.'
                          : 'Left the lobby.',
                      )
                    }
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : 'Leave failed')
                  } finally {
                    setBusy(false)
                  }
                })()
              }}
            >
              Leave lobby
            </button>
          </>
        ) : null}
        {isCanastaTable && onHowToPlay ? (
          <button type="button" className="btn ghost" onClick={onHowToPlay}>
            How to Play
          </button>
        ) : null}
        {isRummyTable ? (
          <p className="muted">Rummy how-to comes with the full board polish.</p>
        ) : null}
        {isTrickTable ? (
          <p className="muted">See Docs/RULES_HEARTS.md — Furware scores and the table-top MoAP update while you play.</p>
        ) : null}
        {isIchiTable ? (
          <p className="muted">See Docs/RULES_ICHI.md — Furware scores and the table-top MoAP update while you play.</p>
        ) : null}
        {isSkippoTable ? (
          <p className="muted">See Docs/RULES_SKIPPO.md — Furware scores and the table-top MoAP update while you play.</p>
        ) : null}
        {isPhaseitTable ? (
          <p className="muted">See Docs/RULES_PHASEIT.md — Furware scores and the table-top MoAP update while you play.</p>
        ) : null}
{isYotsyTable ? (
          <p className="muted">See Docs/RULES_YOTSY.md — Furware scores and the table-top MoAP update while you play.</p>
        ) : null}
        {status ? <p className="muted">{status}</p> : null}
        {err ? <p className="error">{err}</p> : null}
      </div>
    </div>
  )
}
