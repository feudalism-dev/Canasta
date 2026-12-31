import { useEffect, useRef, useState } from 'react'
import type { HouseRules, Variant } from '../core/types'
import {
  familyAdSrc,
  familyHintPresent,
  GAME_FAMILIES,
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
import { DominoSetup } from './DominoSetup'
import type { DominoConfig } from '../core/dominoes/types'
import { dominoInfo } from '../core/dominoes/variants'
import { dominoRoster } from '../core/dominoes/roster'
import type { CodeMasterHouse, CodeMasterVariant } from '../core/codemaster/types'
import { chairsFromOccupants, freeForAllBots, matchupSentence, type Occupant } from '../core/tableSeating'
import { ichiTip } from '../core/ichi/variants'
import { skippoTip } from '../core/skippo/variants'
import { phaseItTip } from '../core/phaseit/variants'
import { yotsyTip } from '../core/yotsy/variants'
import '../styles/lobby.css'
import { HandAndFootHouseFields, HouseRulesPreview } from './HouseFields'
import { BetaVariantNotice } from './BetaVariantNotice'
import { variantOptions } from '../core/variants'
import { VariantChoices } from './VariantChoices'
import { RummyVariantSelect } from './RummyVariantSelect'
import { TrickVariantSelect } from './TrickVariantSelect'
import { IchiVariantSelect } from './IchiVariantSelect'
import { SkippoVariantSelect } from './SkippoVariantSelect'
import { PhaseItVariantSelect } from './PhaseItVariantSelect'
import { YotsyVariantSelect } from './YotsyVariantSelect'
import { RowShamBoVariantSelect } from './RowShamBoVariantSelect'
import { SeatMap } from './SeatMap'
import { canStartMatch, peerForRoster, pendingJoinNames } from './lobbyStart'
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
import { canRetryLink, onHostLost, PeerLinkError } from '../net/peerLink'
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

const LEFT_ROOM_KEY = 'cn_left_room'

function leftRoom(): string {
  try {
    return sessionStorage.getItem(LEFT_ROOM_KEY) || ''
  } catch {
    return ''
  }
}

function rememberLeftRoom(code: string) {
  try {
    sessionStorage.setItem(LEFT_ROOM_KEY, code)
  } catch {
    /* private mode / CEF */
  }
}

function forgetLeftRoom() {
  try {
    sessionStorage.removeItem(LEFT_ROOM_KEY)
  } catch {
    /* private mode / CEF */
  }
}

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
  domino: {
    config: DominoConfig
    bots: number
    players: number
    onPlayers: (n: number) => void
    onChange: (config: DominoConfig, bots: number) => void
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
  /** Drop the local match connection before parking HUD for browser match. */
  onDetachPeer?: () => void
  /** True when this client already has match state from the host. */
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
  domino,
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
  const autoJoined = useRef('')
  const pollErr = useRef('')
  const [joining, setJoining] = useState(false)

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
  const isDominoTable = family === 'dominoes'
  const isCanastaTable = family === 'canasta'

  const enterTable = async (name: string) => {
    if (!boot.slCap) throw new Error('Waiting for table HTTP-IN URL')
    const st = await tableEnter(boot.slCap, boot.uid, boot.seat, name)
    setTable(st)
    if (!st.ok) throw new Error(st.error || 'Enter failed')
    setEntered(true)
    setStatus(seatedBrowser ? 'Browser connected to your seat.' : 'You’re seated.')
  }

  const refresh = async () => {
    if (!boot.slCap) return
    try {
      const st = await tableStatus(boot.slCap, boot.uid, boot.seat)
      setTable(st)
      if (!st.ok) {
        pollErr.current = st.error || 'Table error'
        setErr(pollErr.current)
      } else if (pollErr.current) {
        const stale = pollErr.current
        pollErr.current = ''
        setErr((cur) => (cur === stale ? '' : cur))
      }
    } catch (e) {
      pollErr.current = e instanceof Error ? e.message : 'Cannot reach table'
      setErr(pollErr.current)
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

  // Seated browser: claim minted token then connect to the host as guest.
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
  const iJoined =
    !!me?.joined ||
    Boolean(
      peerForRoster(
        { seat: boot.seat, uid: boot.uid, name: displayName, joined: false },
        peerSeats || [],
      ),
    )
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
  const peerLobby = peerSeats || []
  const myPeer =
    peerForRoster(
      { seat: youSeat, uid: boot.uid, name: displayName, joined: iJoined },
      peerLobby,
    ) || peerLobby.find((s) => (s.avatarUid || '').toLowerCase() === boot.uid.toLowerCase())
  const iAmReady = !!myPeer?.ready
  const allPeersReady = peerLobby.length >= 2 && peerLobby.every((s) => s.ready)
  const notReadyNames = peerLobby.filter((s) => !s.ready).map((s) => s.name)
  const occupants: Occupant[] = (table?.roster || [])
    .filter((r) => r.seat >= 0)
    .map((r) => {
      const peer = peerForRoster(r, peerLobby)
      return {
        seat: r.seat,
        name: r.name,
        uid: r.uid,
        joined: r.joined || Boolean(peer),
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
  const greedySeats = isDominoTable
    ? hitstayMp
      ? dominoRoster(hitstaySeated, domino.bots)
      : dominoRoster(hitstaySeated.slice(0, 1), domino.players - 1)
    : !isGreedyTable
      ? []
      : hitstayMp
        ? greedyRoster(hitstaySeated, greedy.bots)
        : greedyRoster(hitstaySeated.slice(0, 1), greedy.players - 1)
  const greedyNames = greedySeats.map((r) => (r.isBot ? `${r.name} (bot)` : r.name))
  const hitstayFfa = isHitstayTable
    ? { bots: Object.fromEntries(hitstayRoster.filter((r) => r.isBot).map((r) => [r.seatIndex, r.displayName])) }
    : isGreedyTable || isDominoTable
      ? { bots: Object.fromEntries(greedySeats.filter((r) => r.isBot).map((r) => [r.seat, r.name])) }
      : undefined
  const hitstayNames = hitstayRoster.map((r) => (r.isBot ? `${r.displayName} (bot)` : r.displayName))
  const ffaCount =
    isRummyTable ? (rummyVariant === 'gin' || rummyVariant === 'oklahoma' ? 2 : rummyPlayerCount)
    : isTrickTable && (trickVariant === 'hearts' || trickVariant === 'ohhell') ? trickPlayerCount
    : isIchiTable ? ichiPlayerCount
    : isSkippoTable && skippoVariant !== 'partners' ? skippoPlayerCount
    : isPhaseitTable ? phaseitPlayerCount
    : isYotsyTable ? yotsyPlayerCount
    : isRowshamboTable ? rowshamboPlayerCount
    : isBattlefleetTable && battlefleetMode === 'ffa' ? battlefleetPlayerCount
    : isWarfrontTable && warfrontAlign === 'ffa' ? warfrontPlayerCount
    : isCodemasterTable ? codemasterPlayerCount
    : 0
  const ffaBots = ffaCount
    ? freeForAllBots(seating, hitstayMp && !isCodemasterTable ? Math.max(2, ffaCount) : ffaCount)
    : null
  const ffa = hitstayFfa ?? (ffaBots ? { bots: ffaBots } : undefined)
  const ffaHumans = seating.filter((o) => o.seat >= 0 && o.seat < 4).length
  const ffaTotal = ffaHumans + Object.keys(ffaBots ?? {}).length
  const matchup = isGreedyTable || isDominoTable
    ? `Free-for-all with ${greedyNames.length} players: ${greedyNames.join(', ')}.`
    : isHitstayTable
    ? `Free-for-all with ${hitstayNames.length} players: ${hitstayNames.join(', ')}.`
    : ffaBots
    ? ffaTotal === 1
      ? 'Just you at the table.'
      : ffaTotal === ffaHumans
        ? `Free-for-all with ${ffaTotal} players.`
        : `Free-for-all with ${ffaTotal} players: ${ffaHumans} human${ffaHumans === 1 ? '' : 's'} and ${ffaTotal - ffaHumans} computer${ffaTotal - ffaHumans === 1 ? '' : 's'}.`
    : matchupSentence(chairsFromOccupants(seating, youSeat), youSeat)

  const twoToFour = [2, 3, 4]
  const ginOnly = rummyVariant === 'gin' || rummyVariant === 'oklahoma'
  const seatCount = isRummyTable
    ? { value: ginOnly ? 2 : rummyPlayerCount, options: ginOnly ? [2] : twoToFour, locked: ginOnly, onChange: onRummyPlayerCount }
    : isTrickTable && (trickVariant === 'hearts' || trickVariant === 'ohhell')
      ? { value: trickPlayerCount, options: twoToFour, locked: false, onChange: onTrickPlayerCount }
      : isIchiTable
        ? { value: ichiPlayerCount, options: twoToFour, locked: false, onChange: onIchiPlayerCount }
        : isSkippoTable
          ? {
              value: skippoVariant === 'partners' ? 4 : skippoPlayerCount,
              options: skippoVariant === 'partners' ? [4] : twoToFour,
              locked: skippoVariant === 'partners',
              onChange: onSkippoPlayerCount,
            }
          : isPhaseitTable
            ? { value: phaseitPlayerCount, options: twoToFour, locked: false, onChange: onPhaseitPlayerCount }
            : isYotsyTable
              ? { value: yotsyPlayerCount, options: [1, 2, 3, 4], locked: false, onChange: onYotsyPlayerCount }
              : isRowshamboTable
                ? { value: rowshamboPlayerCount, options: twoToFour, locked: false, onChange: onRowshamboPlayerCount }
                : null

  const rulesNote = isRummyTable
    ? rummyVariant === 'gin'
      ? 'Always 2 players. Knock with 10 or less deadwood. Highest score wins at 100.'
      : rummyVariant === 'oklahoma'
        ? 'Always 2 players. The upcard sets the knock limit. Highest score wins at 150.'
        : rummyVariant === 'rummy500'
          ? 'Meld to 500. Tap any discard card to take it and everything above it.'
          : rummyVariant === 'kalooki'
            ? 'Two decks with jokers over 9 hands. The lowest score wins.'
            : 'Everyone plays for themselves.'
    : isTrickTable
      ? trickVariant === 'hearts'
        ? 'Avoid hearts and the queen of spades. The lowest score wins.'
        : trickVariant === 'ohhell'
          ? 'Bid the exact number of tricks you will take.'
          : trickVariant === 'rooster'
            ? 'Two teams of partners. Use the nest and trump to reach 300.'
            : trickVariant === 'spades'
              ? 'Two teams of partners. Bid your tricks or Nil, and watch your bags on the way to 500.'
              : trickVariant === 'euchre'
                ? 'Two teams of partners with a short deck. First team to 10 wins.'
                : 'Pick a game to play.'
      : isIchiTable
        ? ichiTip(ichiVariant)
        : isSkippoTable
          ? skippoTip(skippoVariant)
          : isPhaseitTable
            ? phaseItTip(phaseitVariant)
            : isYotsyTable
              ? yotsyTip(yotsyVariant)
              : isRowshamboTable
                ? `First to ${rowshamboPlayTo}. ${rowShamBoTip(rowshamboVariant)}`
                : ''

  const blurb = !familyKnown
    ? 'Connecting to this table…'
    : isRummyTable ? 'Build sets and runs to empty your hand.'
    : isTrickTable ? 'Win the tricks you need, or dodge the ones you don’t.'
    : isIchiTable ? 'Match colors and symbols and empty your hand first.'
    : isSkippoTable ? 'Build from 1 to 12 and empty your stock pile.'
    : isPhaseitTable ? 'Race through the phases one hand at a time.'
    : isYotsyTable ? 'Roll five dice and fill your scorecard.'
    : isRowshamboTable ? 'Pick your move and see who comes out on top.'
    : isBattlefleetTable ? 'Command your fleet in a naval battle.'
    : isWarfrontTable ? 'Capture ground and lead your army to victory.'
    : isCodemasterTable ? 'Crack the secret code in as few guesses as you can.'
    : isHitstayTable ? 'Bet chips and get closest to the limit.'
    : isGreedyTable ? 'Push your luck with six dice.'
    : isDominoTable ? `${dominoInfo(domino.config.variant).label}. ${dominoInfo(domino.config.variant).blurb}`
    : 'Build books, make canastas and go out as a team.'

  const modeLabel =
    mode === 'idle' ? 'Open table'
    : mode === 'lobby' ? 'Multiplayer lobby'
    : mode === 'match' ? 'Match in progress'
    : mode === 'solo' ? 'Solo game in progress'
    : 'Table busy'

  const startNote = canResumeMatch
    ? 'You have a paused game here for about 60 seconds. Resume it, or abandon it to start over.'
    : isCodemasterTable
      ? canCreate
        ? 'Code Master is solo only for now. Other players need to leave the table before you can start.'
        : 'Code Master is solo only for now.'
      : canCreate
        ? 'Host a lobby and the other players at this table join it automatically.'
        : canSolo
          ? 'Computers fill the empty seats. When another player sits down, you can create a multiplayer match.'
          : tableBusy && !showMpLobby
            ? 'A new game can start once this table is free.'
            : ''

  const hostName =
    (table?.roster || []).find((r) => r.uid.toLowerCase() === (table?.hostUid || '').toLowerCase())?.name ||
    peerLobby.find((p) => p.isHost)?.name ||
    'The host'
  const isGuest = showMpLobby && !iAmHost && !isPeerHost
  const roomCode = table?.roomCode || ''
  const wasLeft = Boolean(roomCode) && leftRoom() === roomCode
  const pendingJoin = pendingJoinNames(table?.roster || [], peerLobby)
  const startReady = canStartMatch({
    busy,
    peers: peerLobby,
    roster: table?.roster || [],
  })
  const waitingOn = peerLobby.filter((p) => !p.ready && p !== myPeer).map((p) => p.name)
  const lobbyNote = pendingJoin.length
    ? `Waiting for ${pendingJoin.join(', ')} to join.`
    : waitingOn.length
      ? `Waiting for ${waitingOn.join(', ')} to get ready.`
      : iAmReady && isGuest
        ? `Waiting for ${hostName} to start the match.`
        : allPeersReady && iAmHost
          ? 'Everyone is ready.'
          : ''

  const joinLobby = async (auto: boolean) => {
    setBusy(true)
    setJoining(true)
    setErr('')
    forgetLeftRoom()
    autoJoined.current = roomCode
    try {
      const st = await tableJoin(boot.slCap, boot.uid, youSeat)
      if (!st.ok) throw new Error(st.error || 'Join failed')
      setTable(st)
      const code = st.roomCode || roomCode
      try {
        // The host may still be opening the room right after creating it.
        for (let attempt = 0; ; attempt++) {
          try {
            await onJoinedMp(code, st)
            break
          } catch (peerErr) {
            if (!auto || attempt >= 2 || !canRetryLink(peerErr)) throw peerErr
            await new Promise((r) => window.setTimeout(r, 1500))
          }
        }
        setStatus(`Joined ${hostName}’s lobby.`)
      } catch (peerErr) {
        const why = peerErr instanceof Error ? peerErr.message : 'Couldn’t connect to the host.'
        setErr(peerErr instanceof PeerLinkError ? why : `${why} Try reconnecting or Play match in browser.`)
        setStatus('')
      }
    } catch (e) {
      if (auto) autoJoined.current = ''
      setErr(e instanceof Error ? e.message : 'Join failed')
    } finally {
      setJoining(false)
      setBusy(false)
    }
  }

  const canAutoJoin =
    canJoin && Boolean(roomCode) && familyKnown && !busy && !peerLive && !canResumeMatch && !wasLeft && !isCodemasterTable
  const joinRef = useRef(joinLobby)
  joinRef.current = joinLobby
  useEffect(() => {
    if (!canAutoJoin || autoJoined.current === roomCode) return
    const id = window.setTimeout(() => {
      autoJoined.current = roomCode
      void joinRef.current(true)
    }, 800)
    return () => window.clearTimeout(id)
  }, [canAutoJoin, roomCode])

  const lostLobby =
    !seatedBrowser && entered && mode === 'lobby' && iJoined && !iAmHost && Boolean(roomCode) && familyKnown && !peerLive
  const rejoinRef = useRef(onRejoinPeer)
  rejoinRef.current = onRejoinPeer
  useEffect(() => {
    if (!lostLobby || busy || autoJoined.current === roomCode) return
    const id = window.setTimeout(() => {
      autoJoined.current = roomCode
      setBusy(true)
      setJoining(true)
      const rejoin = async () => {
        // A host whose HUD just reloaded needs a few seconds to open the room again.
        for (let attempt = 0; ; attempt++) {
          try {
            await rejoinRef.current?.(roomCode.toUpperCase())
            return
          } catch (e) {
            if (attempt >= 2 || !canRetryLink(e)) throw e
            await new Promise((r) => window.setTimeout(r, 1500))
          }
        }
      }
      setErr('')
      void rejoin()
        .catch((e: unknown) => setErr(e instanceof Error ? e.message : 'Reconnect failed'))
        .finally(() => {
          setJoining(false)
          setBusy(false)
        })
    }, 800)
    return () => window.clearTimeout(id)
  }, [lostLobby, busy, roomCode, setBusy])

  const hostLostRef = useRef<() => void>(() => {})
  hostLostRef.current = () => {
    if (peerHasState || isPeerHost || seatedBrowser) return
    autoJoined.current = ''
    onDetachPeer?.()
  }
  useEffect(() => onHostLost(() => hostLostRef.current()), [])

  // The host's room lives in this page, so a HUD reload has to open it again before anyone can join.
  const lostRoom =
    !seatedBrowser && entered && mode === 'lobby' && iAmHost && Boolean(roomCode) && familyKnown && !peerLive
  const [reopenTries, setReopenTries] = useState(0)
  const reopening = lostRoom && reopenTries < 4
  const reopenRef = useRef<() => Promise<void>>(async () => {})
  reopenRef.current = async () => {
    if (table) await onCreatedMp(roomCode, table)
  }
  useEffect(() => {
    if (!reopening || busy) return
    const id = window.setTimeout(() => {
      setBusy(true)
      void reopenRef
        .current()
        .then(() => {
          setErr('')
          setReopenTries(0)
          setStatus('Your lobby is open again.')
        })
        .catch((e: unknown) => {
          setErr(e instanceof Error ? e.message : 'Couldn’t reopen the lobby.')
          setReopenTries((n) => n + 1)
        })
        .finally(() => setBusy(false))
    }, 1000 + reopenTries * 3000)
    return () => window.clearTimeout(id)
  }, [reopening, busy, reopenTries, setBusy, setStatus])

  const closedLobby =
    !seatedBrowser && entered && Boolean(table?.ok) && mode === 'idle' && !roomCode && Boolean(peerRoomCode) && !peerHasState
  const leaveRef = useRef(onLeaveLobby)
  leaveRef.current = onLeaveLobby
  useEffect(() => {
    if (!closedLobby || busy) return
    // Give a freshly created room a moment before treating the table as idle.
    const id = window.setTimeout(() => {
      void Promise.resolve(leaveRef.current?.())
      setStatus('The lobby was closed.')
    }, 3500)
    return () => window.clearTimeout(id)
  }, [closedLobby, busy, setStatus])

  const connecting =
    joining ||
    (!busy && (canAutoJoin || lostLobby) && autoJoined.current !== roomCode) ||
    (busy && !peerLive && iJoined)

  if (!entered) {
    return (
      <div className="lb-root">
        <section className="lb-panel lb-wait">
          <p className="brand-kicker">Seat {boot.seat >= 0 ? boot.seat + 1 : '?'}</p>
          <h1>Taking your seat</h1>
          <p>Connecting to the table…</p>
          {err ? <p className="error" role="alert">{err}</p> : null}
          <button
            type="button"
            className="btn secondary"
            disabled={busy || !boot.slCap}
            onClick={() => {
              enterLock.current = false
              void enterTable(displayName).catch((e) => setErr(e instanceof Error ? e.message : 'Enter failed'))
            }}
          >
            Try again
          </button>
        </section>
      </div>
    )
  }

  if (hubPicking) {
    const ownedList = GAME_FAMILIES.filter((g) => ownedFamilies.has(g))
    return (
      <div className="lb-root">
        <header className="lb-head">
          <div className="lb-title">
            <p className="brand-kicker">
              Seat {youSeat + 1}
              {seatedBrowser ? ' · Browser' : ''}
            </p>
            <h1>Choose a game</h1>
            <p>{ownedList.length ? 'Pick a game for this table.' : 'No games are registered on this table yet.'}</p>
          </div>
        </header>
        {err ? (
          <div className="lb-alert error" role="alert">
            <span>{err}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setErr('')}>
              ×
            </button>
          </div>
        ) : null}
        <GamePicker
          owned={ownedFamilies}
          busy={busy}
          onLockedPick={(fam) => {
            setErr(`${familyLabel(fam)} isn’t registered on this table yet. The table owner can register it, then sit down again to refresh.`)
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
    )
  }

  return (
    <div className="lb-root">
      <header className="lb-head">
        {familyKnown ? <img className="lb-art" src={familyAdSrc(family)} alt="" draggable={false} /> : null}
        <div className="lb-title">
          <p className="brand-kicker">
            Seat {youSeat + 1} · {modeLabel}
            {seatedBrowser ? ' · Browser' : ''}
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
                                      : isDominoTable
                                        ? 'Dominoes & More'
                                      : 'Hand & Foot / Canasta'}
          </h1>
          <p>{blurb}</p>
        </div>
        <div className="lb-head-actions">
          {isCanastaTable && onHowToPlay ? (
            <button type="button" className="btn ghost" onClick={onHowToPlay}>
              How to Play
            </button>
          ) : null}
          {isHub && mode === 'idle' ? (
            <button
              type="button"
              className="btn ghost"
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
              ← All games
            </button>
          ) : null}
        </div>
      </header>

      {err ? (
        <div className="lb-alert error" role="alert">
          <span>{err}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setErr('')}>
            ×
          </button>
        </div>
      ) : null}

      <div className="lb-grid">
        <section className="lb-panel lb-setup" aria-labelledby="lb-setup-title">
          <h2 id="lb-setup-title">{isGuest ? `${hostName}’s game` : 'Game setup'}</h2>
          {isGuest && !peerLive ? (
            <p className="lb-note">
              {connecting
                ? `Joining ${hostName}’s lobby…`
                : canJoin
                  ? `Join ${hostName}’s lobby to see the rules they picked.`
                  : 'Reconnect to see the rules for this match.'}
            </p>
          ) : (
          <div className={isGuest ? 'lb-rules is-summary' : 'lb-rules'}>
          {isGuest && mode === 'lobby' ? (
            <p className="lb-note">
              {hostName} is hosting and chooses the rules.{iAmReady ? '' : ' Tap I’m ready when you’re set to play.'}
            </p>
          ) : canCreate && !isCodemasterTable ? (
            <p className="lb-note">Whoever hosts sets the rules for everyone at the table.</p>
          ) : null}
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
          ) : isDominoTable ? (
            <DominoSetup
              config={domino.config}
              onConfig={(c) => domino.onChange(c, domino.bots)}
              playerCount={domino.players}
              onPlayerCount={domino.onPlayers}
              multiplayer={
                hitstayMp
                  ? { humans: hitstayHumans, bots: domino.bots, onBots: (n) => domino.onChange(domino.config, n) }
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
            />
          ) : (
            <VariantChoices
              value={variant}
              options={variantOptions()}
              disabled={!canEditRules}
              onChange={(next) => {
                onVariant(next)
                if (isHouseRulesHandAndFoot(next) && table?.house) {
                  const decoded = decodeHouseCompact(table.house)
                  if (decoded) onHouse(decoded)
                }
              }}
            />
          )}
          {!canEditRules && !(isGuest && mode === 'lobby') ? (
            <p className="muted">
              {mode === 'match'
                ? 'Rules stay locked while a match is running.'
                : mode === 'solo'
                  ? 'Free the table to change these settings.'
                  : mode === 'lobby'
                    ? 'The host chooses the rules for this match.'
                    : 'These settings are locked right now.'}
            </p>
          ) : null}
          {isCanastaTable && isBetaVariant(variant) ? <BetaVariantNotice compact /> : null}
          {isCanastaTable && isSambaFamily(variant) ? <HouseRulesPreview house={house} variant={variant} /> : null}
          {!seatedBrowser && isCanastaTable && !hitstayMp ? (
            <label className="check">
              <input type="checkbox" checked={partnership} onChange={(e) => onPartnership(e.target.checked)} />
              Play with a computer partner (4 players)
            </label>
          ) : null}
          {!seatedBrowser && seatCount ? (
            <div className="lb-field" role="group" aria-labelledby="lb-players">
              <span id="lb-players">Players</span>
              <div className="lb-choices">
                {seatCount.options.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={seatCount.value === n}
                    disabled={!canEditRules || seatCount.locked}
                    onClick={() => seatCount.onChange(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {rulesNote ? <p className="lb-note">{rulesNote}</p> : null}
          {isCanastaTable && isHouseRulesHandAndFoot(variant) ? (
            <>
              {showMpLobby && !rulesLocked ? (
                <p className="muted">
                  {canEditRules
                    ? 'You can change house rules until the match starts. Any change resets everyone to not ready.'
                    : 'Tap Ready to accept these house rules. The host can start once everyone is ready.'}
                </p>
              ) : null}
              {isGuest ? null : (
                <HandAndFootHouseFields
                  house={house}
                  editable={canEditRules}
                  onChange={onHouse}
                />
              )}
              <HouseRulesPreview house={house} variant={variant} />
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
                  Save as this table’s default
                </button>
              ) : null}
              {canEditRules &&
              !(table?.ownerUid && table.ownerUid.toLowerCase() === boot.uid.toLowerCase()) ? (
                <p className="muted">These changes apply to this match. Only the table owner can save them as the default.</p>
              ) : null}
            </>
          ) : null}
          </div>
          )}
          <div className="lb-you">
            <label>
              Your name
              <input value={displayName} onChange={(e) => onNameChange(e.target.value)} />
            </label>
            {!seatedBrowser && isCanastaTable ? (
              <label className="check">
                <input type="checkbox" checked={coachTips} onChange={(e) => onCoachTips?.(e.target.checked)} />
                Show coach tips while I play
              </label>
            ) : null}
          </div>
        </section>

        <div className="lb-side">
          <section className="lb-panel lb-table" aria-labelledby="lb-table-title">
            <h2 id="lb-table-title">At the table</h2>
            <SeatMap occupants={seating} youSeat={youSeat} ffa={ffa} summary={matchup} />
          </section>

          <section className="lb-panel lb-start" aria-labelledby="lb-start-title">
            <h2 id="lb-start-title">
              {showMpLobby ? (iAmHost ? 'Your lobby' : `${hostName}’s lobby`) : 'Start playing'}
            </h2>
            {!seatedBrowser && startNote ? <p className="lb-note">{startNote}</p> : null}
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
                          setStatus('The table is free.')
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
                        ? 'An earlier solo game is still holding this table. Free the table to play again.'
                        : 'Someone else is playing solo here. Wait for them to finish, or free the table if they have left.'
                      : 'This table is busy. Free it before starting a new game.'}
                  </p>
                ) : null}
                {!showMpLobby && !canCreate && !canFreeTable ? (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!canSolo || busy || canResumeMatch}
                    onClick={() => void onStartSolo()}
                  >
                    Play Solo vs Computer
                  </button>
                ) : null}
              </>
            ) : (
              <p className="lb-note">You’re playing in your browser. Stay seated in Second Life while the host plays on their HUD.</p>
            )}
            {canCreate && !isCodemasterTable ? (
              <ol className="lb-steps" aria-label="How to start a multiplayer match">
                <li>Choose the game and rules.</li>
                <li>Host a lobby for the table.</li>
                <li>Everyone taps I’m ready.</li>
                <li>The host starts the match.</li>
              </ol>
            ) : null}
            {canCreate && !isCodemasterTable ? (
              <button
                type="button"
                className="btn primary"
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
                    !rowShamBoVariantOptions().some((o) => o.value === rowshamboVariant && o.ready))
                }
                onClick={async () => {
                  setBusy(true)
                  setErr('')
                  try {
                    const st = await tableCreate(boot.slCap, boot.uid, youSeat)
                    if (!st.ok || !st.roomCode) throw new Error(st.error || 'Create failed')
                    setTable(st)
                    await onCreatedMp(st.roomCode, st)
                    setStatus('Lobby open.')
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : 'Create failed')
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Host Multiplayer
              </button>
            ) : null}
            {canJoin && roomCode && !connecting ? (
              <button type="button" className="btn primary" disabled={busy} onClick={() => void joinLobby(false)}>
                {`${wasLeft ? 'Rejoin' : 'Join'} ${hostName}’s lobby`}
              </button>
            ) : null}
            {showMpLobby ? (
              <>

                {peerLobby.length ? (
                  <ul className="lb-ready">
                    {peerLobby.map((s) => (
                      <li key={s.id} className={s.ready ? 'is-ready' : ''}>
                        <span>
                          {s.name}
                          {s.isHost ? <em>Host</em> : null}
                          {s === myPeer && s.name.trim().toLowerCase() !== 'you' ? <em className="is-you">You</em> : null}
                        </span>
                        <b>{s.ready ? 'Ready ✓' : 'Not ready'}</b>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {peerLive && !rulesLocked && lobbyNote ? <p className="muted">{lobbyNote}</p> : null}
                {connecting ? (
                  <p className="lb-note" role="status">Connecting to the lobby…</p>
                ) : null}
                {reopening && !busy ? (
                  <p className="lb-note" role="status">Reopening your lobby…</p>
                ) : null}
                {!peerLive && iJoined && !connecting && !busy && !reopening && !matchWithoutState ? (
                  <p className="error">
                    {iAmHost
                      ? 'This lobby lost its connection. Close the lobby and host a new one.'
                      : seatedBrowser
                      ? 'You’re not connected to the host yet. Reload this page or ask the host to recreate the match.'
                      : 'You’re not connected to the host yet.'}
                  </p>
                ) : null}
                {matchWithoutState ? (
                  <p className="error">
                    The match has started, but it hasn’t reached you yet.
                  </p>
                ) : null}
                {matchWithoutState || (lostLobby && !connecting && !busy) ? (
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
                    {matchWithoutState ? 'Reconnect to match' : 'Reconnect to lobby'}
                  </button>
                ) : null}
                {canJoin || !peerLive || mode === 'match' ? null : (
                <button
                  type="button"
                  className={iAmReady ? 'btn secondary' : 'btn primary'}
                  aria-pressed={iAmReady}
                  onClick={() => {
                    if (!peerLive) {
                      setErr(
                        seatedBrowser
                          ? 'You’re not connected to the host yet.'
                          : 'You’re not connected to the host. Use Play match in browser to get ready.',
                      )
                      return
                    }
                    onPeerReadyToggle?.(!iAmReady)
                  }}
                >
                  {iAmReady ? 'Not ready' : 'I’m ready'}
                </button>
                )}
                {isPeerHost && iAmHost ? (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!startReady}
                    onClick={async () => {
                      if (!allPeersReady) {
                        setErr(
                          `Everyone needs to be ready first. Still waiting on ${notReadyNames.join(', ')}.`,
                        )
                        return
                      }
                      if (pendingJoin.length) {
                        setErr(`${pendingJoin.join(', ')} still needs to join the lobby.`)
                        return
                      }
                      setBusy(true)
                      setErr('')
                      try {
                        let latest = table || undefined
                        if (boot.slCap) {
                          const started = await tableStart(boot.slCap, boot.uid, youSeat)
                          if (!started.ok) throw new Error(started.error || 'Could not start the match')
                          latest = started
                          setTable(started)
                        }
                        await onHostStartMp(latest)
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : 'Could not start the match')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    Start Match
                  </button>
                ) : null}
                {canMintBrowser && !connecting ? (
                  <button
                    type="button"
                    className={peerLive ? 'btn ghost' : 'btn primary'}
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
                          setStatus('Opening your browser…')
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
                {canJoin || connecting ? null : (
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      setBusy(true)
                      setErr('')
                      rememberLeftRoom(roomCode)
                      try {
                        await onLeaveLobby?.()
                        if (boot.slCap) {
                          await tableLeave(boot.slCap, boot.uid, youSeat)
                          const enteredAgain = await tableEnter(boot.slCap, boot.uid, youSeat, displayName)
                          setTable(enteredAgain)
                          setStatus(
                            enteredAgain.mode === 'lobby'
                              ? 'You left the lobby.'
                              : 'The lobby is closed.',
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
                  {iAmHost ? 'Close lobby' : 'Leave lobby'}
                </button>
                )}
              </>
            ) : null}

            {status ? <p className="lb-status" role="status">{status}</p> : null}
          </section>
        </div>
      </div>
    </div>
  )
}
