import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import './styles/parlor.css'
import { AppChrome } from './ui/AppChrome'
import { readCoachTips, writeCoachTips } from './ui/coachPref'
import { readOppBooks, readOurBooks, writeOppBooks, writeOurBooks } from './ui/oppTrayPref'
import { GameBoard } from './ui/GameBoard'
import { HowToPlay } from './ui/HowToPlay'
import { HandAndFootHouseFields, HouseRulesPreview } from './ui/HouseFields'
import { BetaVariantNotice } from './ui/BetaVariantNotice'
import { VariantSelect } from './ui/VariantSelect'
import { RummyBoard } from './ui/RummyBoard'
import { TrickBoard } from './ui/TrickBoard'
import { IchiBoard } from './ui/IchiBoard'
import { SkippoBoard } from './ui/SkippoBoard'
import { PhaseItBoard } from './ui/PhaseItBoard'
import { YotsyBoard } from './ui/YotsyBoard'
import { RowShamBoBoard } from './ui/RowShamBoBoard'
import { BattleFleetBoard } from './ui/BattleFleetBoard'
import { BattleFleetSetup } from './ui/BattleFleetSetup'
import { WarfrontBoard } from './ui/WarfrontBoard'
import { WarfrontSetup } from './ui/WarfrontSetup'
import { CodeMasterBoard } from './ui/CodeMasterBoard'
import { CodeMasterSetup } from './ui/CodeMasterSetup'
import { HitStayBoard } from './ui/HitStayBoard'
import { HitStaySetup } from './ui/HitStaySetup'
import { GreedyBoard } from './ui/GreedyBoard'
import { GreedySetup } from './ui/GreedySetup'
import { DEFAULT_GREEDY, type GreedyConfig } from './core/greedy/engine'
import {
  createGreedyHost,
  joinGreedyRoom,
  startGreedySolo,
  type GreedyController,
  type GreedyPeerSession,
} from './net/greedySession'
import { DominoBoard } from './ui/DominoBoard'
import { DominoSetup } from './ui/DominoSetup'
import type { DominoConfig } from './core/dominoes/types'
import { DEFAULT_DOMINO } from './core/dominoes/variants'
import {
  createDominoHost,
  joinDominoRoom,
  startDominoSolo,
  type DominoController,
  type DominoPeerSession,
} from './net/dominoSession'
import { SlTableScreens } from './ui/SlTableScreens'
import {
  battleFleetFacts,
  canastaFacts,
  codeMasterFacts,
  dominoFacts,
  greedyFacts,
  hitStayFacts,
  ichiFacts,
  liveMatch,
  matchReporter,
  phaseItFacts,
  rowShamBoFacts,
  rummyFacts,
  skippoFacts,
  trickFacts,
  warfrontFacts,
  yotsyFacts,
} from './sl/matchResult'
import { ParkedHud } from './ui/ParkedHud'
import { Scoreboard } from './ui/Scoreboard'
import { SpectatorTable } from './ui/SpectatorTable'
import { resolveTableFamily, type GameFamily } from './core/family'
import type { RummyVariant } from './core/rummy/types'
import type { TrickVariant } from './core/trick/types'
import type { IchiVariant } from './core/ichi/types'
import type { SkippoVariant } from './core/skippo/types'
import type { PhaseItVariant } from './core/phaseit/types'
import type { YotsyVariant } from './core/yotsy/types'
import type { RowShamBoVariant } from './core/rowshambo/types'
import type { BattleFleetDifficulty, BattleFleetMode } from './core/battlefleet/types'
import type { WarfrontAlign, WarfrontDifficulty, WarfrontTheater } from './core/warfront/types'
import type { CodeMasterHouse, CodeMasterVariant } from './core/codemaster/types'
import { DEFAULT_CODEMASTER_HOUSE } from './core/codemaster/variants'
import { ToastManager, useToasts } from './ui/ToastManager'
import { addCardToGroups, addRankToGroups } from './ui/meldSelect'
import { resumeSolo, startSolo, soloSeatCount, type LocalControllers } from './ui/localSession'
import type { AiDifficulty } from './ai/heuristic'
import { planPileTake } from './core/rules'
import { cloneState } from './core/state'
import { DEFAULT_HOUSE, isBetaVariant, isHouseRulesHandAndFoot, isSambaFamily, normalizeHouse } from './core/houseRules'
import type { HouseRules, MatchState, Variant } from './core/types'
import { createPeerHost, joinPeerRoom, type PeerSession } from './net/peerSession'
import { PEER_LEAVE_FLUSH_MS, leftLobbyMessage } from './net/peerLeave'
import {
  createRummyPeerHost,
  joinRummyPeerRoom,
  type RummyPeerSession,
} from './net/rummyPeerSession'
import {
  createTrickPeerHost,
  joinTrickPeerRoom,
  type TrickPeerSession,
} from './net/trickPeerSession'
import {
  createIchiPeerHost,
  joinIchiPeerRoom,
  type IchiPeerSession,
} from './net/ichiPeerSession'
import {
  createSkippoPeerHost,
  joinSkippoPeerRoom,
  type SkippoPeerSession,
} from './net/skippoPeerSession'
import {
  createPhaseItPeerHost,
  joinPhaseItPeerRoom,
  type PhaseItPeerSession,
} from './net/phaseitPeerSession'
import {
  createYotsyPeerHost,
  joinYotsyPeerRoom,
  type YotsyPeerSession,
} from './net/yotsyPeerSession'
import {
  createRowShamBoPeerHost,
  joinRowShamBoPeerRoom,
  type RowShamBoPeerSession,
} from './net/rowshamboPeerSession'
import {
  createBattleFleetPeerHost,
  joinBattleFleetPeerRoom,
  type BattleFleetPeerSession,
} from './net/battlefleetPeerSession'
import {
  createWarfrontPeerHost,
  joinWarfrontPeerRoom,
  type WarfrontPeerSession,
} from './net/warfrontPeerSession'
import { startRummySolo, type RummyLocalSession } from './ui/rummyLocalSession'
import { startTrickSolo, type TrickLocalSession } from './ui/trickLocalSession'
import { startIchiSolo, type IchiLocalSession } from './ui/ichiLocalSession'
import { startSkippoSolo, type SkippoLocalSession } from './ui/skippoLocalSession'
import { startPhaseItSolo, type PhaseItLocalSession } from './ui/phaseitLocalSession'
import { startYotsySolo, type YotsyLocalSession } from './ui/yotsyLocalSession'
import { startRowShamBoSolo, type RowShamBoLocalSession } from './ui/rowshamboLocalSession'
import { startBattleFleetSolo, type BattleFleetLocalSession } from './ui/battlefleetLocalSession'
import { startWarfrontSolo, type WarfrontLocalSession } from './ui/warfrontLocalSession'
import { startCodeMasterSolo, type CodeMasterLocalSession } from './ui/codemasterLocalSession'
import {
  createCodeMasterPeerHost,
  joinCodeMasterPeerRoom,
  type CodeMasterPeerSession,
} from './net/codemasterPeerSession'
import { createHitStayPeerHost, joinHitStayPeerRoom, type HitStayPeerSession } from './net/hitstayPeerSession'
import { startHitStaySolo, type HitStayLocalSession } from './ui/hitstayLocalSession'
import {
  clearMatchResume,
  loadMatchResume,
  MATCH_RESUME_GRACE_MS,
  saveMatchResume,
  secondsLeft,
} from './net/matchResume'
import { isSeatedBrowserSession, isTableHudSession, readSlBootstrap, readWebNameHint } from './sl/bootstrap'
import { emitDisplayPipes, emitPublicBoard } from './sl/displaySync'
import { emitRummyDisplay, resetRummyDisplaySync } from './sl/rummyDisplaySync'
import { emitTrickDisplay, resetTrickDisplaySync } from './sl/trickDisplaySync'
import { syncIchiDisplay, resetIchiDisplaySync } from './sl/ichiDisplaySync'
import { syncSkippoDisplay, resetSkippoDisplaySync } from './sl/skippoDisplaySync'
import { syncPhaseItDisplay, resetPhaseItDisplaySync } from './sl/phaseitDisplaySync'
import { syncYotsyDisplay, resetYotsyDisplaySync } from './sl/yotsyDisplaySync'
import { codeMasterTable, dominoTable, greedyTable, hitStayTable } from './sl/tableSync'
import { syncRowShamBoDisplay, resetRowShamBoDisplaySync } from './sl/rowshamboDisplaySync'
import {
  syncBattleFleetDisplay,
  resetBattleFleetDisplaySync,
} from './sl/battlefleetDisplaySync'
import {
  syncWarfrontDisplay,
  resetWarfrontDisplaySync,
} from './sl/warfrontDisplaySync'
import { tableClaimSolo, tableEndGame } from './sl/tableApi'
import { playYourTurnBell } from './ui/sfx'

type Screen = 'menu' | 'setup' | 'game' | 'help' | 'sl'

export default function App() {
  return (
    <ToastManager>
      <AppInner />
    </ToastManager>
  )
}

function AppInner() {
  const { push } = useToasts()
  const slBoot = useMemo(() => readSlBootstrap(), [])
  const tableHud = isTableHudSession(slBoot)
  const seatedBrowser = isSeatedBrowserSession(slBoot)
  const urlPlay = (() => {
    try {
      return new URL(window.location.href).searchParams.get('play') || ''
    } catch {
      return ''
    }
  })()
  const urlPlayRummy = urlPlay === 'rummy'
  const urlPlayHearts = urlPlay === 'hearts' || urlPlay === 'trick'
  const urlPlayIchi = urlPlay === 'ichi'
  const urlPlaySkippo = urlPlay === 'skippo'
  const urlPlayPhaseIt = urlPlay === 'phaseit'
  const urlPlayYotsy = urlPlay === 'yotsy'
  const urlPlayRowshambo = urlPlay === 'rowshambo'
  const urlPlayBattleFleet = urlPlay === 'battlefleet'
  const urlPlayWarfront = urlPlay === 'warfront'
  const urlPlayCodeMaster = urlPlay === 'codemaster'
  const urlPlayHitStay = urlPlay === 'hitstay'
  const urlPlayGreedy = urlPlay === 'greedy'
  const urlPlayDomino = urlPlay === 'dominoes'
  const [screen, setScreen] = useState<Screen>(
    tableHud || seatedBrowser
      ? 'sl'
      : urlPlayRummy ||
          urlPlayHearts ||
          urlPlayIchi ||
          urlPlaySkippo ||
          urlPlayPhaseIt ||
          urlPlayYotsy ||
          urlPlayRowshambo ||
          urlPlayBattleFleet ||
          urlPlayWarfront ||
          urlPlayCodeMaster ||
          urlPlayHitStay ||
          urlPlayGreedy ||
          urlPlayDomino
        ? 'game'
        : 'menu',
  )
  const [name, setName] = useState(slBoot?.name || readWebNameHint() || 'You')
  const [variant, setVariant] = useState<Variant>('canasta')
  const [family, setFamily] = useState<GameFamily>(() => {
    try {
      const params = new URL(window.location.href).searchParams
      const play = params.get('play')
      if (play === 'battlefleet') return 'battlefleet'
      if (play === 'warfront') return 'warfront'
      if (play === 'codemaster') return 'codemaster'
      if (play === 'hitstay') return 'hitstay'
      if (play === 'greedy') return 'greedy'
      if (play === 'dominoes') return 'dominoes'
      if (play === 'rowshambo') return 'rowshambo'
      if (play === 'yotsy') return 'yotsy'
      if (play === 'phaseit') return 'phaseit'
      if (play === 'skippo') return 'skippo'
      if (play === 'ichi') return 'ichi'
      if (play === 'rummy') return 'rummy'
      if (play === 'hearts' || play === 'trick') return 'trick'
      return resolveTableFamily(params.get('family'), slBoot?.family)
    } catch {
      return resolveTableFamily(slBoot?.family)
    }
  })
  const [rummyVariant, setRummyVariant] = useState<RummyVariant>('standard')
  const [rummyPlayerCount, setRummyPlayerCount] = useState(2)
  const [rummyPlay, setRummyPlay] = useState(urlPlayRummy)
  const [rummyLocal, setRummyLocal] = useState<RummyLocalSession | null>(null)
  const [rummyPeer, setRummyPeer] = useState<RummyPeerSession | null>(null)
  const [trickVariant, setTrickVariant] = useState<TrickVariant>('rooster')
  const [trickPlayerCount, setTrickPlayerCount] = useState(4)
  const [trickPlay, setTrickPlay] = useState(urlPlayHearts)
  const [trickLocal, setTrickLocal] = useState<TrickLocalSession | null>(null)
  const [trickPeer, setTrickPeer] = useState<TrickPeerSession | null>(null)
  const [ichiVariant, setIchiVariant] = useState<IchiVariant>('classic')
  const [ichiPlayerCount, setIchiPlayerCount] = useState(4)
  const [ichiPlay, setIchiPlay] = useState(urlPlayIchi)
  const [ichiLocal, setIchiLocal] = useState<IchiLocalSession | null>(null)
  const [ichiPeer, setIchiPeer] = useState<IchiPeerSession | null>(null)
  const [skippoVariant, setSkippoVariant] = useState<SkippoVariant>('classic')
  const [skippoPlayerCount, setSkippoPlayerCount] = useState(4)
  const [skippoPlay, setSkippoPlay] = useState(urlPlaySkippo)
  const [skippoLocal, setSkippoLocal] = useState<SkippoLocalSession | null>(null)
  const [skippoPeer, setSkippoPeer] = useState<SkippoPeerSession | null>(null)
  const [phaseitVariant, setPhaseitVariant] = useState<PhaseItVariant>('classic')
  const [phaseitPlayerCount, setPhaseitPlayerCount] = useState(4)
  const [phaseitPlay, setPhaseitPlay] = useState(urlPlayPhaseIt)
  const [phaseitLocal, setPhaseitLocal] = useState<PhaseItLocalSession | null>(null)
  const [phaseitPeer, setPhaseitPeer] = useState<PhaseItPeerSession | null>(null)
  const [yotsyVariant, setYotsyVariant] = useState<YotsyVariant>('classic')
  const [yotsyPlayerCount, setYotsyPlayerCount] = useState(2)
  const [yotsyPlay, setYotsyPlay] = useState(urlPlayYotsy)
  const [yotsyLocal, setYotsyLocal] = useState<YotsyLocalSession | null>(null)
  const [yotsyPeer, setYotsyPeer] = useState<YotsyPeerSession | null>(null)
  const [rowshamboVariant, setRowshamboVariant] = useState<RowShamBoVariant>('classic')
  const [rowshamboPlayerCount, setRowshamboPlayerCount] = useState(2)
  const [rowshamboPlayTo, setRowshamboPlayTo] = useState(100)
  const [rowshamboPlay, setRowshamboPlay] = useState(urlPlayRowshambo)
  const [rowshamboLocal, setRowshamboLocal] = useState<RowShamBoLocalSession | null>(null)
  const [rowshamboPeer, setRowshamboPeer] = useState<RowShamBoPeerSession | null>(null)
  const [battlefleetMode, setBattlefleetMode] = useState<BattleFleetMode>('ffa')
  const [battlefleetPlayerCount, setBattlefleetPlayerCount] = useState(2)
  const [battlefleetDifficulty, setBattlefleetDifficulty] =
    useState<BattleFleetDifficulty>('normal')
  const [battlefleetPlay, setBattlefleetPlay] = useState(urlPlayBattleFleet)
  const [battlefleetLocal, setBattlefleetLocal] = useState<BattleFleetLocalSession | null>(null)
  const [battlefleetPeer, setBattlefleetPeer] = useState<BattleFleetPeerSession | null>(null)
  const [battlefleetError, setBattlefleetError] = useState<string | null>(null)
  const [warfrontTheater, setWarfrontTheater] = useState<WarfrontTheater>('land')
  const [warfrontAlign, setWarfrontAlign] = useState<WarfrontAlign>('ffa')
  const [warfrontPlayerCount, setWarfrontPlayerCount] = useState(2)
  const [warfrontDifficulty, setWarfrontDifficulty] =
    useState<WarfrontDifficulty>('normal')
  const [warfrontPlay, setWarfrontPlay] = useState(urlPlayWarfront)
  const [warfrontLocal, setWarfrontLocal] = useState<WarfrontLocalSession | null>(null)
  const [warfrontPeer, setWarfrontPeer] = useState<WarfrontPeerSession | null>(null)
  const [warfrontError, setWarfrontError] = useState<string | null>(null)
  const [codemasterVariant, setCodemasterVariant] = useState<CodeMasterVariant>('classic')
  const [codemasterPlayerCount, setCodemasterPlayerCount] = useState(1)
  const [codemasterHouse, setCodemasterHouse] =
    useState<CodeMasterHouse>({ ...DEFAULT_CODEMASTER_HOUSE })
  const [codemasterPlay, setCodemasterPlay] = useState(urlPlayCodeMaster)
  const [codemasterLocal, setCodemasterLocal] = useState<CodeMasterLocalSession | null>(null)
  const [codemasterPeer, setCodemasterPeer] = useState<CodeMasterPeerSession | null>(null)
  const [codemasterError, setCodemasterError] = useState<string | null>(null)
  const [hitstayPlayerCount, setHitstayPlayerCount] = useState(2)
  const [hitstayExtraBot, setHitstayExtraBot] = useState(false)
  const [hitstayBots, setHitstayBots] = useState(0)
  const [hitstayPlay, setHitstayPlay] = useState(urlPlayHitStay)
  const [hitstayLocal, setHitstayLocal] = useState<HitStayLocalSession | null>(null)
  const [hitstayPeer, setHitstayPeer] = useState<HitStayPeerSession | null>(null)
  const [hitstayError, setHitstayError] = useState<string | null>(null)
  const [greedyConfig, setGreedyConfig] = useState<GreedyConfig>(DEFAULT_GREEDY)
  const [greedyPlayers, setGreedyPlayers] = useState(2)
  const [greedyBots, setGreedyBots] = useState(0)
  const [greedyPlay, setGreedyPlay] = useState(urlPlayGreedy)
  const [greedyLocal, setGreedyLocal] = useState<GreedyController | null>(null)
  const [greedyPeer, setGreedyPeer] = useState<GreedyPeerSession | null>(null)
  const [dominoConfig, setDominoConfig] = useState<DominoConfig>(DEFAULT_DOMINO)
  const [dominoPlayers, setDominoPlayers] = useState(2)
  const [dominoBots, setDominoBots] = useState(0)
  const [dominoPlay, setDominoPlay] = useState(urlPlayDomino)
  const [dominoLocal, setDominoLocal] = useState<DominoController | null>(null)
  const [dominoPeer, setDominoPeer] = useState<DominoPeerSession | null>(null)
  const [partnership, setPartnership] = useState(true)
  const [difficulty, setDifficulty] = useState<AiDifficulty>('normal')
  const [house, setHouse] = useState<HouseRules>({ ...DEFAULT_HOUSE })
  const [coachTips, setCoachTips] = useState(readCoachTips)
  const [showOppBooks, setShowOppBooks] = useState(readOppBooks)
  const [showOurBooks, setShowOurBooks] = useState(readOurBooks)
  const [local, setLocal] = useState<LocalControllers | null>(null)
  const [peer, setPeer] = useState<PeerSession | null>(null)
  const [tick, setTick] = useState(0)
  const [meldGroups, setMeldGroups] = useState<string[][]>([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const lastToast = useRef('')
  const slMatchKind = useRef<'none' | 'solo' | 'mp'>('none')
  const prevMatchRef = useRef<MatchState | null>(null)
  const lastMoveRef = useRef<{ move: Parameters<LocalControllers['submit']>[0]; index: number } | null>(null)

  useEffect(() => {
    if (!peer) return
    return peer.onChange(() => setTick((t) => t + 1))
  }, [peer])

  useEffect(() => {
    if (!peer || peer.isHost) return
    setVariant(peer.variant)
    setHouse(normalizeHouse(peer.house))
  }, [peer, tick])

  useEffect(() => {
    if (!local) return
    return local.onChange(() => setTick((t) => t + 1))
  }, [local])

  const state = local?.state ?? peer?.state ?? null
  const localIndex = local?.localIndex ?? peer?.localIndex ?? 0
  const aiThinking = local?.aiThinking ?? peer?.aiThinking ?? false
  const disconnectWait = peer?.disconnectWait ?? null
  const [waitNow, setWaitNow] = useState(() => Date.now())
  const wasMyTurnRef = useRef(false)

  useEffect(() => {
    if (!disconnectWait) return
    const id = window.setInterval(() => setWaitNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [disconnectWait?.until, disconnectWait?.name])

  useEffect(() => {
    if (!state || screen !== 'game') {
      wasMyTurnRef.current = false
      return
    }
    const mine =
      state.currentPlayer === localIndex &&
      (state.phase === 'awaitingDraw' || state.phase === 'awaitingPlay')
    if (mine && !wasMyTurnRef.current) {
      // Slight delay so the chime isn't buried under deal/discard cues.
      window.setTimeout(() => playYourTurnBell(), 120)
    }
    wasMyTurnRef.current = mine
  }, [state?.currentPlayer, state?.phase, state?.turnNumber, localIndex, screen, tick])

  const persistActiveMatch = () => {
    if (!state || state.phase === 'matchEnd') return
    if (!slBoot) return
    const until = Date.now() + MATCH_RESUME_GRACE_MS
    if (peer) {
      saveMatchResume({
        until,
        kind: 'mp',
        roomCode: peer.roomCode,
        tableId: slBoot.tableId,
        uid: slBoot.uid,
        seat: slBoot.seat,
        isHost: peer.isHost,
        state: cloneState(state),
        variant: peer.variant,
        house: normalizeHouse(peer.house),
        difficulty,
        localIndex: peer.localIndex,
        playerName: name,
      })
      return
    }
    if (local) {
      saveMatchResume({
        until,
        kind: 'solo',
        roomCode: '',
        tableId: slBoot.tableId,
        uid: slBoot.uid,
        seat: slBoot.seat,
        isHost: true,
        state: cloneState(state),
        variant,
        house,
        difficulty,
        localIndex: local.localIndex,
        playerName: name,
      })
    }
  }

  const persistRef = useRef(persistActiveMatch)
  persistRef.current = persistActiveMatch
  useEffect(() => {
    const onHide = () => persistRef.current()
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])

  const wrap = (node: ReactNode) => {
    const rummyUi = family === 'rummy' || rummyPlay || Boolean(rummyLocal) || Boolean(rummyPeer)
    const trickUi = family === 'trick' || trickPlay || Boolean(trickLocal) || Boolean(trickPeer)
    const ichiUi = family === 'ichi' || ichiPlay || Boolean(ichiLocal) || Boolean(ichiPeer)
    const skippoUi = family === 'skippo' || skippoPlay || Boolean(skippoLocal) || Boolean(skippoPeer)
    const phaseitUi = family === 'phaseit' || phaseitPlay || Boolean(phaseitLocal) || Boolean(phaseitPeer)
    const yotsyUi = family === 'yotsy' || yotsyPlay || Boolean(yotsyLocal) || Boolean(yotsyPeer)
    const rowshamboUi =
      family === 'rowshambo' || rowshamboPlay || Boolean(rowshamboLocal) || Boolean(rowshamboPeer)
    const battlefleetUi =
      family === 'battlefleet' ||
      battlefleetPlay ||
      Boolean(battlefleetLocal) ||
      Boolean(battlefleetPeer)
    const warfrontUi =
      family === 'warfront' ||
      warfrontPlay ||
      Boolean(warfrontLocal) ||
      Boolean(warfrontPeer)
    const codemasterUi =
      family === 'codemaster' || codemasterPlay || Boolean(codemasterLocal) || Boolean(codemasterPeer)
    const hitstayUi = family === 'hitstay' || hitstayPlay || Boolean(hitstayLocal) || Boolean(hitstayPeer)
    const hideCanastaChrome =
      rummyUi ||
      trickUi ||
      ichiUi ||
      skippoUi ||
      phaseitUi ||
      yotsyUi ||
      rowshamboUi ||
      battlefleetUi ||
      warfrontUi ||
      codemasterUi ||
      hitstayUi ||
      family === 'greedy' ||
      greedyPlay ||
      Boolean(greedyLocal) ||
      Boolean(greedyPeer) ||
      family === 'dominoes' ||
      dominoPlay ||
      Boolean(dominoLocal) ||
      Boolean(dominoPeer)
    return (
      <div className="app-frame" style={{ '--felt': '#0c1f18' } as CSSProperties}>
        <AppChrome
          slBoot={tableHud || seatedBrowser || slBoot?.parked ? slBoot : null}
          family={family}
          parked={Boolean(slBoot?.parked)}
          roomCode={
            greedyPeer?.roomCode ||
            dominoPeer?.roomCode ||
            hitstayPeer?.roomCode ||
            battlefleetPeer?.roomCode ||
          warfrontPeer?.roomCode ||
            warfrontPeer?.roomCode ||
            rowshamboPeer?.roomCode ||
            yotsyPeer?.roomCode ||
            phaseitPeer?.roomCode ||
            skippoPeer?.roomCode ||
            ichiPeer?.roomCode ||
            trickPeer?.roomCode ||
            rummyPeer?.roomCode ||
            peer?.roomCode ||
            slBoot?.room
          }
          showOppBooks={showOppBooks}
          onShowOppBooks={
            hideCanastaChrome
              ? undefined
              : (on) => {
                  writeOppBooks(on)
                  setShowOppBooks(on)
                }
          }
          showOurBooks={showOurBooks}
          onShowOurBooks={
            hideCanastaChrome
              ? undefined
              : (on) => {
                  writeOurBooks(on)
                  setShowOurBooks(on)
                }
          }
          coachTips={!hideCanastaChrome && Boolean(local) && screen === 'game' ? coachTips : undefined}
          onCoachTips={
            !hideCanastaChrome && local && screen === 'game'
              ? (on) => {
                  writeCoachTips(on)
                  setCoachTips(on)
                }
              : undefined
          }
          onMenu={
            screen === 'game' &&
            (state ||
              rummyPlay ||
              rummyLocal ||
              rummyPeer?.state ||
              trickPlay ||
              trickLocal ||
              trickPeer?.state ||
              ichiPlay ||
              ichiLocal ||
              ichiPeer?.state ||
              skippoPlay ||
              skippoLocal ||
              skippoPeer?.state ||
              phaseitPlay ||
              phaseitLocal ||
              phaseitPeer?.state ||
              yotsyPlay ||
              yotsyLocal ||
              yotsyPeer?.state ||
              rowshamboPlay ||
              rowshamboLocal ||
              rowshamboPeer?.state ||
              battlefleetPlay ||
              battlefleetLocal ||
              battlefleetPeer?.state ||
              warfrontPlay ||
              warfrontLocal ||
              warfrontPeer?.state ||
              codemasterPlay ||
              codemasterLocal ||
              codemasterPeer?.state ||
              hitstayPlay ||
              hitstayLocal ||
              hitstayPeer?.state ||
              greedyPlay ||
              greedyLocal ||
              greedyPeer?.state ||
              dominoPlay ||
              dominoLocal ||
              dominoPeer?.state)
              ? () => void leaveToMenu(true)
              : undefined
          }
          onStatus={(msg) => {
            setStatus(msg)
            push(msg)
          }}
        />
        <div className="app-scale">{node}</div>
      </div>
    )
  }

  useEffect(() => {
    if (
      (peer?.state ||
        rummyPeer?.state ||
        rummyLocal ||
        trickLocal ||
        trickPeer?.state ||
        ichiLocal ||
        ichiPeer?.state ||
        skippoLocal ||
        skippoPeer?.state ||
        phaseitLocal ||
        phaseitPeer?.state ||
        yotsyLocal ||
        yotsyPeer?.state ||
        rowshamboLocal ||
        rowshamboPeer?.state ||
        battlefleetLocal ||
        battlefleetPeer?.state ||
        warfrontLocal ||
        warfrontPeer?.state ||
        codemasterLocal ||
        codemasterPeer?.state ||
        hitstayLocal ||
        hitstayPeer?.state ||
        greedyLocal ||
        greedyPeer?.state ||
        dominoLocal ||
        dominoPeer?.state) &&
      screen === 'sl'
    )
      setScreen('game')
  }, [
    peer?.state,
    rummyPeer?.state,
    rummyLocal,
    trickLocal,
    trickPeer?.state,
    ichiLocal,
    ichiPeer?.state,
    skippoLocal,
    skippoPeer?.state,
    phaseitLocal,
    phaseitPeer?.state,
    yotsyLocal,
    yotsyPeer?.state,
    rowshamboLocal,
    rowshamboPeer?.state,
    battlefleetLocal,
    battlefleetPeer?.state,
    screen,
    warfrontLocal,
    warfrontPeer?.state,
    codemasterLocal,
    codemasterPeer,
    hitstayLocal,
    hitstayPeer?.state,
    greedyLocal,
    greedyPeer?.state,
    dominoLocal,
    dominoPeer?.state,
    tick,
  ])

  useEffect(() => {
    if (!rummyPeer) return
    return rummyPeer.onChange(() => setTick((t) => t + 1))
  }, [rummyPeer])

  useEffect(() => {
    if (!rummyPeer || rummyPeer.isHost || rummyPeer.seats.length === 0) return
    setRummyVariant(rummyPeer.variant)
    setRummyPlayerCount(rummyPeer.playerCount)
  }, [rummyPeer, tick])

  useEffect(() => {
    if (!rummyLocal) return
    return rummyLocal.onChange(() => setTick((t) => t + 1))
  }, [rummyLocal])

  useEffect(() => {
    if (!trickLocal) return
    return trickLocal.onChange(() => setTick((t) => t + 1))
  }, [trickLocal])

  useEffect(() => {
    if (!trickPeer) return
    return trickPeer.onChange(() => setTick((t) => t + 1))
  }, [trickPeer])

  useEffect(() => {
    if (!trickPeer || trickPeer.isHost) return
    setTrickVariant(trickPeer.variant)
    setTrickPlayerCount(trickPeer.playerCount)
  }, [trickPeer, tick])

  useEffect(() => {
    if (!ichiLocal) return
    return ichiLocal.onChange(() => setTick((t) => t + 1))
  }, [ichiLocal])

  useEffect(() => {
    if (!ichiPeer) return
    return ichiPeer.onChange(() => setTick((t) => t + 1))
  }, [ichiPeer])

  useEffect(() => {
    if (!ichiPeer || ichiPeer.isHost) return
    setIchiVariant(ichiPeer.variant)
    setIchiPlayerCount(ichiPeer.playerCount)
  }, [ichiPeer, tick])

  useEffect(() => {
    if (!skippoLocal) return
    return skippoLocal.onChange(() => setTick((t) => t + 1))
  }, [skippoLocal])

  useEffect(() => {
    if (!skippoPeer) return
    return skippoPeer.onChange(() => setTick((t) => t + 1))
  }, [skippoPeer])

  useEffect(() => {
    if (!skippoPeer || skippoPeer.isHost) return
    setSkippoVariant(skippoPeer.variant)
    setSkippoPlayerCount(skippoPeer.playerCount)
  }, [skippoPeer, tick])

  useEffect(() => {
    if (!phaseitLocal) return
    return phaseitLocal.onChange(() => setTick((t) => t + 1))
  }, [phaseitLocal])

  useEffect(() => {
    if (!phaseitPeer) return
    return phaseitPeer.onChange(() => setTick((t) => t + 1))
  }, [phaseitPeer])

  useEffect(() => {
    if (!phaseitPeer || phaseitPeer.isHost) return
    setPhaseitVariant(phaseitPeer.variant)
    setPhaseitPlayerCount(phaseitPeer.playerCount)
  }, [phaseitPeer, tick])

  useEffect(() => {
    if (!yotsyLocal) return
    return yotsyLocal.onChange(() => setTick((t) => t + 1))
  }, [yotsyLocal])

  useEffect(() => {
    if (!yotsyPeer) return
    return yotsyPeer.onChange(() => setTick((t) => t + 1))
  }, [yotsyPeer])

  useEffect(() => {
    if (!yotsyPeer || yotsyPeer.isHost) return
    setYotsyVariant(yotsyPeer.variant)
    setYotsyPlayerCount(yotsyPeer.playerCount)
  }, [yotsyPeer, tick])

  useEffect(() => {
    if (!rowshamboLocal) return
    return rowshamboLocal.onChange(() => setTick((t) => t + 1))
  }, [rowshamboLocal])

  useEffect(() => {
    if (!battlefleetLocal) return
    return battlefleetLocal.onChange(() => setTick((t) => t + 1))
  }, [battlefleetLocal])

  useEffect(() => {
    if (!warfrontLocal) return
    return warfrontLocal.onChange(() => setTick((t) => t + 1))
  }, [warfrontLocal])

  useEffect(() => {
    if (!codemasterLocal) return
    return codemasterLocal.onChange(() => setTick((t) => t + 1))
  }, [codemasterLocal])

  useEffect(() => {
    if (!codemasterPeer) return
    return codemasterPeer.onChange(() => setTick((t) => t + 1))
  }, [codemasterPeer])

  useEffect(() => {
    if (!greedyLocal) return
    return greedyLocal.onChange(() => setTick((t) => t + 1))
  }, [greedyLocal])

  useEffect(() => {
    if (!greedyPeer) return
    const off = greedyPeer.onChange(() => setTick((t) => t + 1))
    // The host's lobby can arrive before this subscription exists.
    setTick((t) => t + 1)
    return off
  }, [greedyPeer])

  useEffect(() => {
    if (!dominoLocal) return
    return dominoLocal.onChange(() => setTick((t) => t + 1))
  }, [dominoLocal])

  useEffect(() => {
    if (!dominoPeer) return
    const off = dominoPeer.onChange(() => setTick((t) => t + 1))
    // The host's lobby can arrive before this subscription exists.
    setTick((t) => t + 1)
    return off
  }, [dominoPeer])

  useEffect(() => {
    if (!hitstayLocal) return
    return hitstayLocal.onChange(() => setTick((t) => t + 1))
  }, [hitstayLocal])

  useEffect(() => {
    if (!hitstayPeer) return
    return hitstayPeer.onChange(() => setTick((t) => t + 1))
  }, [hitstayPeer])

  useEffect(() => {
    if (!hitstayPeer || hitstayPeer.isHost || hitstayPeer.seats.length === 0) return
    setHitstayBots(hitstayPeer.botCount)
  }, [hitstayPeer, tick])

  useEffect(() => {
    if (!rowshamboPeer) return
    return rowshamboPeer.onChange(() => setTick((t) => t + 1))
  }, [rowshamboPeer])

  useEffect(() => {
    if (!battlefleetPeer) return
    return battlefleetPeer.onChange(() => setTick((t) => t + 1))
  }, [battlefleetPeer])

  useEffect(() => {
    if (!warfrontPeer) return
    return warfrontPeer.onChange(() => setTick((t) => t + 1))
  }, [warfrontPeer])

  useEffect(() => {
    if (!rowshamboPeer || rowshamboPeer.isHost) return
    setRowshamboVariant(rowshamboPeer.variant)
    setRowshamboPlayerCount(rowshamboPeer.playerCount)
    setRowshamboPlayTo(rowshamboPeer.playTo)
  }, [rowshamboPeer, tick])

  useEffect(() => {
    if (!codemasterPeer || codemasterPeer.isHost) return
    setCodemasterVariant(codemasterPeer.variant)
    setCodemasterHouse(codemasterPeer.house)
  }, [codemasterPeer, tick])

  useEffect(() => {
    if (!battlefleetPeer || battlefleetPeer.isHost) return
    setBattlefleetMode(battlefleetPeer.mode)
    setBattlefleetPlayerCount(battlefleetPeer.playerCount)
    setBattlefleetDifficulty(battlefleetPeer.difficulty)
  }, [battlefleetPeer, tick])

  useEffect(() => {
    if (!warfrontPeer || warfrontPeer.isHost) return
    setWarfrontTheater(warfrontPeer.theater)
    setWarfrontAlign(warfrontPeer.align)
    setWarfrontPlayerCount(warfrontPeer.playerCount)
    setWarfrontDifficulty(warfrontPeer.difficulty)
  }, [warfrontPeer, tick])

  useEffect(() => {
    if (!state?.lastMessage) return
    setStatus(state.lastMessage)
    if (state.lastMessage !== lastToast.current) {
      lastToast.current = state.lastMessage
      push(state.lastMessage)
    }
  }, [state?.lastMessage, tick, push])

  useEffect(() => {
    if (!state || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(local) || peer?.isHost === true
    if (!isEmitter) {
      prevMatchRef.current = cloneState(state)
      return
    }
    void emitPublicBoard(state, slBoot.slCap, slBoot.uid, slBoot.seat)
    if (lastMoveRef.current) {
      void emitDisplayPipes(
        prevMatchRef.current,
        state,
        lastMoveRef.current.move,
        lastMoveRef.current.index,
        slBoot.slCap,
        slBoot.uid,
        slBoot.seat,
      )
    }
    prevMatchRef.current = cloneState(state)
  }, [tick, state, local, peer, slBoot, tableHud])

  useEffect(() => {
    const rummyState = rummyLocal?.state ?? rummyPeer?.state
    if (!rummyState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(rummyLocal) || rummyPeer?.isHost === true
    if (!isEmitter) return
    emitRummyDisplay(rummyState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, rummyLocal, rummyPeer, slBoot, tableHud])

  useEffect(() => {
    const trickState = trickLocal?.state ?? trickPeer?.state
    if (!trickState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(trickLocal) || trickPeer?.isHost === true
    if (!isEmitter) return
    emitTrickDisplay(trickState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, trickLocal, trickPeer, slBoot, tableHud])

  useEffect(() => {
    const ichiState = ichiLocal?.state ?? ichiPeer?.state
    if (!ichiState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(ichiLocal) || ichiPeer?.isHost === true
    if (!isEmitter) return
    syncIchiDisplay(ichiState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, ichiLocal, ichiPeer, slBoot, tableHud])

  useEffect(() => {
    const skippoState = skippoLocal?.state ?? skippoPeer?.state
    if (!skippoState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(skippoLocal) || skippoPeer?.isHost === true
    if (!isEmitter) return
    syncSkippoDisplay(skippoState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, skippoLocal, skippoPeer, slBoot, tableHud])

  useEffect(() => {
    const phaseitState = phaseitLocal?.state ?? phaseitPeer?.state
    if (!phaseitState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(phaseitLocal) || phaseitPeer?.isHost === true
    if (!isEmitter) return
    syncPhaseItDisplay(phaseitState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, phaseitLocal, phaseitPeer, slBoot, tableHud])

  useEffect(() => {
    const yotsyState = yotsyLocal?.state ?? yotsyPeer?.state
    if (!yotsyState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(yotsyLocal) || yotsyPeer?.isHost === true
    if (!isEmitter) return
    syncYotsyDisplay(yotsyState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, yotsyLocal, yotsyPeer, slBoot, tableHud])

  useEffect(() => {
    const s = greedyLocal?.state ?? greedyPeer?.state
    if (!s || !tableHud || !slBoot?.slCap || (!greedyLocal && !greedyPeer?.isHost)) return
    greedyTable.sync(s, slBoot, greedyLocal?.localId)
  }, [tick, greedyLocal, greedyPeer, slBoot, tableHud])
  useEffect(() => () => greedyTable.reset(), [greedyLocal, greedyPeer])

  useEffect(() => {
    const s = dominoLocal?.state ?? dominoPeer?.state
    if (!s || !tableHud || !slBoot?.slCap || (!dominoLocal && !dominoPeer?.isHost)) return
    dominoTable.sync(s, slBoot, dominoLocal?.localId)
  }, [tick, dominoLocal, dominoPeer, slBoot, tableHud])
  useEffect(() => () => dominoTable.reset(), [dominoLocal, dominoPeer])

  useEffect(() => {
    const s = hitstayLocal?.state ?? hitstayPeer?.state
    if (!s || !tableHud || !slBoot?.slCap || (!hitstayLocal && !hitstayPeer?.isHost)) return
    hitStayTable.sync(s, slBoot, hitstayLocal?.localUuid)
  }, [tick, hitstayLocal, hitstayPeer, slBoot, tableHud])
  useEffect(() => () => hitStayTable.reset(), [hitstayLocal, hitstayPeer])

  useEffect(() => {
    const local = codemasterLocal
    const peer = codemasterPeer
    const s = local?.state ?? peer?.state
    if (!s || !tableHud || !slBoot?.slCap || (!local && !peer?.isHost)) return
    const localId = local
      ? s.players[local.localIndex]?.id
      : s.players[peer?.localIndex ?? 0]?.id
    codeMasterTable.sync(s, slBoot, localId)
  }, [tick, codemasterLocal, codemasterPeer, slBoot, tableHud])
  useEffect(() => () => codeMasterTable.reset(), [codemasterLocal, codemasterPeer])

  useEffect(() => {
    const rowshamboState = rowshamboLocal?.state ?? rowshamboPeer?.state
    if (!rowshamboState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(rowshamboLocal) || rowshamboPeer?.isHost === true
    if (!isEmitter) return
    syncRowShamBoDisplay(rowshamboState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, rowshamboLocal, rowshamboPeer, slBoot, tableHud])

  useEffect(() => {
    const bfState = battlefleetLocal?.state ?? battlefleetPeer?.state
    if (!bfState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(battlefleetLocal) || battlefleetPeer?.isHost === true
    if (!isEmitter) return
    syncBattleFleetDisplay(bfState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, battlefleetLocal, battlefleetPeer, slBoot, tableHud])

  useEffect(() => {
    const wfState = warfrontLocal?.state ?? warfrontPeer?.state
    if (!wfState || !tableHud || !slBoot?.slCap) return
    const isEmitter = Boolean(warfrontLocal) || warfrontPeer?.isHost === true
    if (!isEmitter) return
    syncWarfrontDisplay(wfState, slBoot.slCap, slBoot.uid, slBoot.seat)
  }, [tick, warfrontLocal, warfrontPeer, slBoot, tableHud])

  useEffect(() => {
    if (!tableHud || !slBoot?.slCap) return
    const match =
      liveMatch(local, peer, canastaFacts) ??
      liveMatch(rummyLocal, rummyPeer, rummyFacts) ??
      liveMatch(trickLocal, trickPeer, trickFacts) ??
      liveMatch(ichiLocal, ichiPeer, ichiFacts) ??
      liveMatch(skippoLocal, skippoPeer, skippoFacts) ??
      liveMatch(phaseitLocal, phaseitPeer, phaseItFacts) ??
      liveMatch(yotsyLocal, yotsyPeer, yotsyFacts) ??
      liveMatch(rowshamboLocal, rowshamboPeer, rowShamBoFacts) ??
      liveMatch(battlefleetLocal, battlefleetPeer, battleFleetFacts) ??
      liveMatch(warfrontLocal, warfrontPeer, warfrontFacts) ??
      liveMatch(codemasterLocal, codemasterPeer, codeMasterFacts) ??
      liveMatch(hitstayLocal, hitstayPeer, hitStayFacts) ??
      liveMatch(greedyLocal, greedyPeer, greedyFacts) ??
      liveMatch(dominoLocal, dominoPeer, dominoFacts)
    if (match) matchReporter.observe(match, slBoot)
  }, [
    tick,
    slBoot,
    tableHud,
    local,
    peer,
    rummyLocal,
    rummyPeer,
    trickLocal,
    trickPeer,
    ichiLocal,
    ichiPeer,
    skippoLocal,
    skippoPeer,
    phaseitLocal,
    phaseitPeer,
    yotsyLocal,
    yotsyPeer,
    rowshamboLocal,
    rowshamboPeer,
    battlefleetLocal,
    battlefleetPeer,
    warfrontLocal,
    warfrontPeer,
    codemasterLocal,
    codemasterPeer,
    hitstayLocal,
    hitstayPeer,
    greedyLocal,
    greedyPeer,
    dominoLocal,
    dominoPeer,
  ])
  useEffect(() => () => matchReporter.reset(), [
    local,
    peer,
    rummyLocal,
    rummyPeer,
    trickLocal,
    trickPeer,
    ichiLocal,
    ichiPeer,
    skippoLocal,
    skippoPeer,
    phaseitLocal,
    phaseitPeer,
    yotsyLocal,
    yotsyPeer,
    rowshamboLocal,
    rowshamboPeer,
    battlefleetLocal,
    battlefleetPeer,
    warfrontLocal,
    warfrontPeer,
    codemasterLocal,
    codemasterPeer,
    hitstayLocal,
    hitstayPeer,
    greedyLocal,
    greedyPeer,
    dominoLocal,
    dominoPeer,
  ])

  const submit = (move: Parameters<LocalControllers['submit']>[0]) => {
    lastMoveRef.current = { move, index: localIndex }
    if (local) {
      const res = local.submit(move)
      if (!res.ok) {
        push(res.error)
        setStatus(res.error)
        setTick((t) => t + 1)
        return
      }
    } else if (peer) {
      const res = peer.submit(move)
      if (!res.ok) {
        push(res.error)
        setStatus(res.error)
        setTick((t) => t + 1)
        return
      }
    }
    setMeldGroups([])
    setTick((t) => t + 1)
  }

  const startLocal = async (familyOverride?: GameFamily) => {
    const fam = familyOverride ?? family
    local?.destroy()
    peer?.destroy()
    rummyLocal?.destroy()
    rummyPeer?.destroy()
    trickLocal?.destroy()
    trickPeer?.destroy()
    ichiLocal?.destroy()
    ichiPeer?.destroy()
    skippoLocal?.destroy()
    skippoPeer?.destroy()
    phaseitLocal?.destroy()
    phaseitPeer?.destroy()
    yotsyLocal?.destroy()
    yotsyPeer?.destroy()
    rowshamboLocal?.destroy()
    rowshamboPeer?.destroy()
    warfrontLocal?.destroy()
    warfrontPeer?.destroy()
    battlefleetLocal?.destroy()
    battlefleetPeer?.destroy()
    codemasterLocal?.destroy()
    codemasterPeer?.destroy()
    setCodemasterPeer(null)
    hitstayLocal?.destroy()
    hitstayPeer?.destroy()
    setHitstayPeer(null)
    greedyLocal?.destroy()
    greedyPeer?.destroy()
    setGreedyLocal(null)
    setGreedyPeer(null)
    setGreedyPlay(false)
    dominoLocal?.destroy()
    dominoPeer?.destroy()
    setDominoLocal(null)
    setDominoPeer(null)
    setDominoPlay(false)
    setCodemasterLocal(null)
    setCodemasterPlay(false)
    setHitstayLocal(null)
    setHitstayPlay(false)
    if (fam === 'hitstay' || fam === 'greedy' || fam === 'dominoes') {
      const n = Math.max(2, Math.min(4, fam === 'greedy' ? greedyPlayers : fam === 'dominoes' ? dominoPlayers : hitstayPlayerCount))
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, n)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRowshamboPeer(null)
      setRowshamboLocal(null)
      setBattlefleetPeer(null)
      setBattlefleetLocal(null)
      setWarfrontPeer(null)
      setWarfrontLocal(null)
      setCodemasterLocal(null)
      setHitstayError(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      setBattlefleetPlay(false)
      setWarfrontPlay(false)
      setCodemasterPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      if (fam === 'greedy') {
        setGreedyLocal(startGreedySolo(name, n, greedyConfig))
        setGreedyPlay(true)
        push(`Greedy — ${n} players.`)
        return
      }
      if (fam === 'dominoes') {
        setDominoLocal(startDominoSolo(name, n, dominoConfig))
        setDominoPlay(true)
        push(`Dominoes & More — ${n} players.`)
        return
      }
      const ctrl = startHitStaySolo(name, n, hitstayExtraBot)
      setHitstayLocal(ctrl)
      setHitstayPlay(true)
      push(`Hit, Stay — ${ctrl.state.players.length} players.`)
      return
    }
    if (fam === 'codemaster') {
      const n = codemasterPlayerCount
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, Math.max(1, n))
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const ctrl = startCodeMasterSolo(name, n, codemasterVariant, codemasterHouse)
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRowshamboPeer(null)
      setRowshamboLocal(null)
      setBattlefleetPeer(null)
      setBattlefleetLocal(null)
      setWarfrontPeer(null)
      setWarfrontLocal(null)
      setCodemasterLocal(ctrl)
      setCodemasterError(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      setBattlefleetPlay(false)
      setWarfrontPlay(false)
      setCodemasterPlay(true)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Code Master · ${codemasterVariant} — ${n} player${n === 1 ? '' : 's'}.`,
      )
      return
    }
    if (fam === 'warfront') {
      const n = warfrontAlign === 'teams' ? 4 : warfrontPlayerCount
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, n)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startWarfrontSolo(
        name,
        n,
        warfrontTheater,
        warfrontAlign,
        warfrontDifficulty,
        humanSeat,
      )
      resetWarfrontDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRowshamboPeer(null)
      setRowshamboLocal(null)
      setBattlefleetPeer(null)
      setBattlefleetLocal(null)
      setWarfrontPeer(null)
      setWarfrontLocal(ctrl)
      setWarfrontError(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      setBattlefleetPlay(false)
      setWarfrontPlay(true)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        warfrontAlign === 'teams'
          ? `Warfront teams — you + 3 bots (${warfrontDifficulty}).`
          : `Warfront solo — ${n} players · ${warfrontTheater} · ${warfrontDifficulty}.`,
      )
      return
    }
    if (fam === 'battlefleet') {
      const n = battlefleetMode === 'teams' ? 4 : battlefleetPlayerCount
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, n)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startBattleFleetSolo(
        name,
        n,
        battlefleetMode,
        battlefleetDifficulty,
        humanSeat,
      )
      resetBattleFleetDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRowshamboPeer(null)
      setRowshamboLocal(null)
      setBattlefleetPeer(null)
      setWarfrontLocal(null)
      setWarfrontPeer(null)
      setWarfrontPlay(false)
      setBattlefleetLocal(ctrl)
      setBattlefleetError(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      setBattlefleetPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        battlefleetMode === 'teams'
          ? `Battle Fleet teams — you + 3 bots (${battlefleetDifficulty}).`
          : `Battle Fleet solo — ${n} players (you + ${n - 1} bot${n > 2 ? 's' : ''}) · ${battlefleetDifficulty}.`,
      )
      return
    }
    if (family === 'rowshambo') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, rowshamboPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startRowShamBoSolo(
        name,
        rowshamboPlayerCount,
        rowshamboVariant,
        rowshamboPlayTo,
        humanSeat,
      )
      resetRowShamBoDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRowshamboPeer(null)
      setRowshamboLocal(ctrl)
      setBattlefleetLocal(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      setBattlefleetPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Row! Sham! Bo! solo — ${rowshamboPlayerCount} player${rowshamboPlayerCount > 1 ? 's' : ''} (you + ${Math.max(0, rowshamboPlayerCount - 1)} bot${rowshamboPlayerCount > 2 ? 's' : ''}) · first to ${rowshamboPlayTo}.`,
      )
      return
    }
    if (family === 'yotsy') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, yotsyPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startYotsySolo(name, yotsyPlayerCount, yotsyVariant, humanSeat)
      resetYotsyDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setYotsyPeer(null)
      setYotsyLocal(ctrl)
      setRowshamboPeer(null)
      setRowshamboLocal(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      setRowshamboPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Yotsy solo — ${yotsyPlayerCount} player${yotsyPlayerCount > 1 ? 's' : ''} (you + ${Math.max(0, yotsyPlayerCount - 1)} bot${yotsyPlayerCount > 2 ? 's' : ''}).`,
      )
      return
    }
    if (family === 'phaseit') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, phaseitPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startPhaseItSolo(name, phaseitPlayerCount, phaseitVariant, humanSeat)
      resetPhaseItDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(ctrl)
      setYotsyPeer(null)
      setYotsyLocal(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Phase It solo — ${phaseitPlayerCount} players (you + ${phaseitPlayerCount - 1} bot${phaseitPlayerCount > 2 ? 's' : ''}).`,
      )
      return
    }
    if (family === 'skippo') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, skippoPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startSkippoSolo(name, skippoPlayerCount, skippoVariant, humanSeat)
      resetSkippoDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(ctrl)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Skippo solo — ${skippoPlayerCount} players (you + ${skippoPlayerCount - 1} bot${skippoPlayerCount > 2 ? 's' : ''}).`,
      )
      return
    }
    if (family === 'ichi') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, ichiPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startIchiSolo(name, ichiPlayerCount, ichiVariant, humanSeat)
      resetIchiDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setSkippoPeer(null)
      setSkippoLocal(null)
      setPhaseitPeer(null)
      setPhaseitLocal(null)
      setIchiPeer(null)
      setIchiLocal(ctrl)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(
        `Ichi solo — ${ichiPlayerCount} players (you + ${ichiPlayerCount - 1} bot${ichiPlayerCount > 2 ? 's' : ''}).`,
      )
      return
    }
    if (family === 'rummy') {
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, rummyPlayerCount)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startRummySolo(name, rummyPlayerCount, rummyVariant, humanSeat)
      resetRummyDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setTrickPeer(null)
      setTrickLocal(null)
      setIchiPeer(null)
      setIchiLocal(null)
      setRummyLocal(ctrl)
      setRummyPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      push(`Rummy solo — ${rummyPlayerCount} players (you + ${rummyPlayerCount - 1} bot${rummyPlayerCount > 2 ? 's' : ''}).`)
      return
    }
    if (family === 'trick') {
      const ready = ['hearts', 'rooster', 'spades', 'euchre', 'ohhell']
      if (!ready.includes(trickVariant)) {
        push('That trick game is coming soon.')
        return
      }
      const seats =
        trickVariant === 'hearts' || trickVariant === 'ohhell' ? trickPlayerCount : 4
      if (tableHud && slBoot?.slCap) {
        try {
          await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, seats)
        } catch (e) {
          push(e instanceof Error ? e.message : 'Could not claim table')
        }
      }
      const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
      const ctrl = startTrickSolo(name, seats, trickVariant, humanSeat)
      resetTrickDisplaySync()
      setLocal(null)
      setPeer(null)
      setRummyPeer(null)
      setRummyLocal(null)
      setTrickPeer(null)
      setTrickLocal(ctrl)
      setIchiLocal(null)
      setIchiPeer(null)
      setRummyPlay(false)
      setTrickPlay(false)
      setIchiPlay(false)
      setSkippoPlay(false)
      setPhaseitPlay(false)
      setYotsyPlay(false)
      slMatchKind.current = tableHud ? 'solo' : 'none'
      setScreen('game')
      const labels: Record<string, string> = {
        hearts: `Hearts solo — ${seats} players (you + ${seats - 1} bot${seats > 2 ? 's' : ''}).`,
        rooster: 'Rooster solo — you + 3 bots, partners across (1+3 vs 2+4).',
        spades: 'Spades solo — you + 3 bots, partners across (1+3 vs 2+4).',
        euchre: 'Euchre solo — you + 3 bots, partners across (1+3 vs 2+4).',
        ohhell: `Oh Hell solo — ${seats} players (you + ${seats - 1} bot${seats > 2 ? 's' : ''}).`,
      }
      push(labels[trickVariant] ?? 'Trick solo started.')
      return
    }
    const humanSeat = tableHud && slBoot && slBoot.seat >= 0 ? slBoot.seat : 0
    const playerCount = soloSeatCount(partnership, humanSeat)
    if (tableHud && slBoot?.slCap) {
      try {
        await tableClaimSolo(slBoot.slCap, slBoot.uid, slBoot.seat, playerCount)
      } catch (e) {
        push(e instanceof Error ? e.message : 'Could not claim table')
      }
    }
    const ctrl = startSolo(name, variant, partnership, difficulty, house, humanSeat)
    prevMatchRef.current = null
    setLocal(ctrl)
    setPeer(null)
    setRummyLocal(null)
    setRummyPeer(null)
    setTrickLocal(null)
    setTrickPeer(null)
    setIchiLocal(null)
    setIchiPeer(null)
    setRummyPlay(false)
    setTrickPlay(false)
    setIchiPlay(false)
    setSkippoPlay(false)
    slMatchKind.current = tableHud ? 'solo' : 'none'
    setScreen('game')
    push(ctrl.state.lastMessage)
  }

  const leaveMp = (session: { leave?: () => void; destroy: () => void } | null) => {
    if (!session) return
    if (session.leave) session.leave()
    else session.destroy()
  }

  const leaveToMenu = async (forceEnd = false) => {
    const midMatch = Boolean(state && state.phase !== 'matchEnd' && state.phase !== 'roundEnd')
    if (midMatch && !forceEnd) {
      persistActiveMatch()
      peer?.destroy()
      local?.destroy()
      setPeer(null)
      setLocal(null)
      // Soft leave: keep table lock / grace so same seat can resume.
      slMatchKind.current = slMatchKind.current === 'none' ? 'none' : slMatchKind.current
      setScreen(tableHud ? 'sl' : 'menu')
      push('Game paused — rejoin within 60 seconds to resume, or Quit from the wait screen.')
      return
    }
    clearMatchResume()
    leaveMp(peer)
    local?.destroy()
    leaveMp(rummyPeer)
    rummyLocal?.destroy()
    trickLocal?.destroy()
    leaveMp(trickPeer)
    ichiLocal?.destroy()
    leaveMp(ichiPeer)
    skippoLocal?.destroy()
    leaveMp(skippoPeer)
    phaseitLocal?.destroy()
    leaveMp(phaseitPeer)
    yotsyLocal?.destroy()
    leaveMp(yotsyPeer)
    rowshamboLocal?.destroy()
    leaveMp(rowshamboPeer)
    warfrontLocal?.destroy()
    leaveMp(warfrontPeer)
    battlefleetLocal?.destroy()
    leaveMp(battlefleetPeer)
    codemasterLocal?.destroy()
    leaveMp(codemasterPeer)
    setCodemasterPeer(null)
    hitstayLocal?.destroy()
    leaveMp(hitstayPeer)
    setHitstayPeer(null)
    greedyLocal?.destroy()
    leaveMp(greedyPeer)
    setGreedyLocal(null)
    setGreedyPeer(null)
    setGreedyPlay(false)
    dominoLocal?.destroy()
    leaveMp(dominoPeer)
    setDominoLocal(null)
    setDominoPeer(null)
    setDominoPlay(false)
    setPeer(null)
    setLocal(null)
    setRummyPeer(null)
    setRummyLocal(null)
    setTrickLocal(null)
    setTrickPeer(null)
    setIchiLocal(null)
    setIchiPeer(null)
    setSkippoLocal(null)
    setSkippoPeer(null)
    setPhaseitLocal(null)
    setPhaseitPeer(null)
    setYotsyLocal(null)
    setYotsyPeer(null)
    setRowshamboLocal(null)
    setRowshamboPeer(null)
    setBattlefleetLocal(null)
    setBattlefleetPeer(null)
    setBattlefleetPlay(false)
    setWarfrontLocal(null)
    setWarfrontPeer(null)
    setWarfrontPlay(false)
    setCodemasterLocal(null)
    setCodemasterPlay(false)
    setHitstayLocal(null)
    setHitstayPlay(false)
    setRummyPlay(false)
    setTrickPlay(false)
    setIchiPlay(false)
    setSkippoPlay(false)
    setPhaseitPlay(false)
    setRowshamboPlay(false)
    if (tableHud && slBoot?.slCap && slMatchKind.current !== 'none') {
      try {
        await tableEndGame(slBoot.slCap, slBoot.uid, slBoot.seat)
      } catch {
        /* ignore */
      }
    }
    slMatchKind.current = 'none'
    setScreen(tableHud ? 'sl' : 'menu')
    if (
      peer ||
      rummyPeer ||
      trickPeer ||
      ichiPeer ||
      skippoPeer ||
      phaseitPeer ||
      yotsyPeer ||
      rowshamboPeer ||
      battlefleetPeer ||
      warfrontPeer ||
      hitstayPeer ||
      codemasterPeer ||
      greedyPeer ||
      dominoPeer
    ) {
      await new Promise((resolve) => window.setTimeout(resolve, PEER_LEAVE_FLUSH_MS))
    }
  }

  const abandonedBy =
    peer?.abandonedBy ||
    rummyPeer?.abandonedBy ||
    trickPeer?.abandonedBy ||
    ichiPeer?.abandonedBy ||
    skippoPeer?.abandonedBy ||
    phaseitPeer?.abandonedBy ||
    yotsyPeer?.abandonedBy ||
    rowshamboPeer?.abandonedBy ||
    battlefleetPeer?.abandonedBy ||
    warfrontPeer?.abandonedBy ||
    hitstayPeer?.abandonedBy ||
    codemasterPeer?.abandonedBy ||
    greedyPeer?.abandonedBy ||
    dominoPeer?.abandonedBy ||
    null
  const leaveToMenuRef = useRef(leaveToMenu)
  leaveToMenuRef.current = leaveToMenu
  const closingForLeave = useRef(false)
  useEffect(() => {
    if (!abandonedBy) {
      closingForLeave.current = false
      return
    }
    if (closingForLeave.current) return
    closingForLeave.current = true
    push(leftLobbyMessage(abandonedBy))
    void leaveToMenuRef.current(true)
  }, [abandonedBy, push, tick])

  const tryResumeSavedMatch = async () => {
    if (!slBoot) return false
    const snap = loadMatchResume({ uid: slBoot.uid, seat: slBoot.seat, tableId: slBoot.tableId })
    if (!snap) return false
    peer?.destroy()
    local?.destroy()
    if (snap.kind === 'solo') {
      const ctrl = resumeSolo(snap.state, snap.localIndex, snap.difficulty || difficulty)
      setLocal(ctrl)
      setPeer(null)
      setVariant(snap.variant)
      setHouse(normalizeHouse(snap.house))
      slMatchKind.current = 'solo'
      setScreen('game')
      clearMatchResume()
      push('Resumed your solo game.')
      return true
    }
    if (snap.isHost) {
      const session = await createPeerHost(snap.playerName || name, {
        roomCode: snap.roomCode,
        avatarUid: slBoot.uid,
        seat: slBoot.seat,
        variant: snap.variant,
        house: normalizeHouse(snap.house),
        difficulty: snap.difficulty || difficulty,
        resumeState: snap.state,
      })
      setPeer(session)
      setLocal(null)
      setVariant(snap.variant)
      setHouse(normalizeHouse(snap.house))
      slMatchKind.current = 'mp'
      setScreen('game')
      clearMatchResume()
      push('Resumed as host — waiting for others to reconnect.')
      return true
    }
    const session = await joinPeerRoom(snap.roomCode, snap.playerName || name, {
      avatarUid: slBoot.uid,
      seat: slBoot.seat,
    })
    setPeer(session)
    setLocal(null)
    slMatchKind.current = 'mp'
    setScreen('game')
    clearMatchResume()
    push('Rejoined the room.')
    return true
  }

  if (slBoot?.view === 'table') {
    return <SpectatorTable slCap={slBoot.slCap} familyHint={slBoot.family} />
  }

  if (slBoot?.view === 'scores') {
    return <Scoreboard slCap={slBoot.slCap} />
  }

  if (slBoot?.parked) return wrap(<ParkedHud boot={slBoot} />)

  if (slBoot?.action === 'browser' && slBoot.client !== 'browser') {
    return wrap(
      <div className="shell-menu">
        <div className="menu-card">
          <p className="brand-kicker">Second Life</p>
          <h2>Opening your browser</h2>
          <p>Confirm the Second Life dialog. This HUD will park so you do not run two clients.</p>
        </div>
      </div>,
    )
  }

  if (
    screen === 'sl' &&
    (tableHud || seatedBrowser) &&
    slBoot &&
    !state &&
    !rummyLocal &&
    !rummyPeer?.state &&
    !trickLocal &&
    !trickPeer?.state &&
    !ichiLocal &&
    !ichiPeer?.state &&
    !skippoLocal &&
    !skippoPeer?.state &&
    !phaseitLocal &&
    !phaseitPeer?.state &&
    !yotsyLocal &&
    !yotsyPeer?.state &&
    !rowshamboLocal &&
    !rowshamboPeer?.state &&
    !battlefleetLocal &&
    !battlefleetPeer?.state &&
    !warfrontLocal &&
    !warfrontPeer?.state &&
    !codemasterPeer?.state &&
    !hitstayPeer?.state &&
    !greedyPeer?.state &&
    !dominoPeer?.state
  ) {
    return wrap(
      <SlTableScreens
        boot={slBoot}
        displayName={name}
        onNameChange={setName}
        busy={busy}
        setBusy={setBusy}
        status={status}
        setStatus={setStatus}
        variant={variant}
        onVariant={(v) => {
          setVariant(v)
          peer?.setVariant(v)
        }}
        rummyVariant={rummyVariant}
        onRummyVariant={(v) => {
          setRummyVariant(v)
          if (v === 'gin' || v === 'oklahoma') setRummyPlayerCount(2)
          rummyPeer?.setVariant(v)
        }}
        rummyPlayerCount={rummyVariant === 'gin' || rummyVariant === 'oklahoma' ? 2 : rummyPlayerCount}
        onRummyPlayerCount={(n) => {
          const next = rummyVariant === 'gin' || rummyVariant === 'oklahoma' ? 2 : n
          setRummyPlayerCount(next)
          rummyPeer?.setPlayerCount(next)
        }}
        trickVariant={trickVariant}
        onTrickVariant={(v) => {
          setTrickVariant(v)
          if (v !== 'hearts' && v !== 'ohhell') {
            setTrickPlayerCount(4)
            trickPeer?.setPlayerCount(4)
          }
          trickPeer?.setVariant(v)
        }}
        trickPlayerCount={
          trickVariant === 'hearts' || trickVariant === 'ohhell' ? trickPlayerCount : 4
        }
        onTrickPlayerCount={(n) => {
          const next = trickVariant === 'hearts' || trickVariant === 'ohhell' ? n : 4
          setTrickPlayerCount(next)
          trickPeer?.setPlayerCount(next)
        }}
        onFamily={setFamily}
        partnership={partnership}
        onPartnership={setPartnership}
        onStartSolo={startLocal}
        onResumeMatch={() => void tryResumeSavedMatch()}
        canResumeMatch={Boolean(
          slBoot &&
            family !== 'rummy' &&
            family !== 'trick' &&
            family !== 'ichi' &&
            family !== 'skippo' &&
            family !== 'phaseit' &&
            family !== 'yotsy' &&
            family !== 'rowshambo' &&
            family !== 'battlefleet' &&
            family !== 'warfront' &&
            family !== 'codemaster' &&
            family !== 'hitstay' &&
            family !== 'greedy' &&
            family !== 'dominoes' &&
            loadMatchResume({ uid: slBoot.uid, seat: slBoot.seat, tableId: slBoot.tableId }),
        )}
        ichiVariant={ichiVariant}
        onIchiVariant={(v) => {
          setIchiVariant(v)
          ichiPeer?.setVariant(v)
        }}
        ichiPlayerCount={ichiPlayerCount}
        onIchiPlayerCount={(n) => {
          setIchiPlayerCount(n)
          ichiPeer?.setPlayerCount(n)
        }}
        skippoVariant={skippoVariant}
        onSkippoVariant={(v) => {
          setSkippoVariant(v)
          if (v === 'partners') {
            setSkippoPlayerCount(4)
            skippoPeer?.setPlayerCount(4)
          }
          skippoPeer?.setVariant(v)
        }}
        skippoPlayerCount={skippoVariant === 'partners' ? 4 : skippoPlayerCount}
        onSkippoPlayerCount={(n) => {
          const next = skippoVariant === 'partners' ? 4 : n
          setSkippoPlayerCount(next)
          skippoPeer?.setPlayerCount(next)
        }}
        phaseitVariant={phaseitVariant}
        onPhaseitVariant={(v) => {
          setPhaseitVariant(v)
          phaseitPeer?.setVariant(v)
        }}
        phaseitPlayerCount={phaseitPlayerCount}
        onPhaseitPlayerCount={(n) => {
          setPhaseitPlayerCount(n)
          phaseitPeer?.setPlayerCount(n)
        }}
        yotsyVariant={yotsyVariant}
        onYotsyVariant={(v) => {
          setYotsyVariant(v)
          yotsyPeer?.setVariant(v)
        }}
        yotsyPlayerCount={yotsyPlayerCount}
        onYotsyPlayerCount={(n) => {
          setYotsyPlayerCount(n)
          yotsyPeer?.setPlayerCount(n)
        }}
        rowshamboVariant={rowshamboVariant}
        onRowshamboVariant={(v) => {
          setRowshamboVariant(v)
          rowshamboPeer?.setVariant(v)
        }}
        rowshamboPlayerCount={rowshamboPlayerCount}
        onRowshamboPlayerCount={(n) => {
          setRowshamboPlayerCount(n)
          rowshamboPeer?.setPlayerCount(n)
        }}
        rowshamboPlayTo={rowshamboPlayTo}
        onRowshamboPlayTo={(n) => {
          setRowshamboPlayTo(n)
          rowshamboPeer?.setPlayTo(n)
        }}
        battlefleetMode={battlefleetMode}
        onBattlefleetMode={(m) => {
          setBattlefleetMode(m)
          if (m === 'teams') setBattlefleetPlayerCount(4)
          battlefleetPeer?.setMode(m)
        }}
        battlefleetPlayerCount={battlefleetPlayerCount}
        onBattlefleetPlayerCount={(n) => {
          setBattlefleetPlayerCount(n)
          battlefleetPeer?.setPlayerCount(n)
        }}
        battlefleetDifficulty={battlefleetDifficulty}
        onBattlefleetDifficulty={(d) => {
          setBattlefleetDifficulty(d)
          battlefleetPeer?.setDifficulty(d)
        }}
        warfrontTheater={warfrontTheater}
        onWarfrontTheater={(t) => {
          setWarfrontTheater(t)
          warfrontPeer?.setTheater(t)
        }}
        warfrontAlign={warfrontAlign}
        onWarfrontAlign={(a) => {
          setWarfrontAlign(a)
          if (a === 'teams') setWarfrontPlayerCount(4)
          warfrontPeer?.setAlign(a)
        }}
        warfrontPlayerCount={warfrontPlayerCount}
        onWarfrontPlayerCount={(n) => {
          setWarfrontPlayerCount(n)
          warfrontPeer?.setPlayerCount(n)
        }}
        warfrontDifficulty={warfrontDifficulty}
        onWarfrontDifficulty={(d) => {
          setWarfrontDifficulty(d)
          warfrontPeer?.setDifficulty(d)
        }}
        codemasterVariant={codemasterPeer && !codemasterPeer.isHost ? codemasterPeer.variant : codemasterVariant}
        onCodemasterVariant={(v) => {
          setCodemasterVariant(v)
          codemasterPeer?.setVariant(v)
        }}
        codemasterPlayerCount={codemasterPlayerCount}
        onCodemasterPlayerCount={setCodemasterPlayerCount}
        codemasterHouse={codemasterPeer && !codemasterPeer.isHost ? codemasterPeer.house : codemasterHouse}
        onCodemasterHouse={(h) => {
          setCodemasterHouse(h)
          codemasterPeer?.setHouse(h)
        }}
        hitstayPlayerCount={hitstayPlayerCount}
        onHitstayPlayerCount={setHitstayPlayerCount}
        hitstayExtraBot={hitstayExtraBot}
        onHitstayExtraBot={setHitstayExtraBot}
        hitstayBots={hitstayBots}
        onHitstayBots={(n) => {
          setHitstayBots(n)
          hitstayPeer?.setBotCount(n)
        }}
        greedy={{
          config: greedyPeer && !greedyPeer.isHost ? greedyPeer.config : greedyConfig,
          bots: greedyPeer && !greedyPeer.isHost ? greedyPeer.bots : greedyBots,
          players: greedyPlayers,
          onPlayers: setGreedyPlayers,
          onChange: (config, bots) => {
            setGreedyConfig(config)
            setGreedyBots(bots)
            greedyPeer?.configure(config, bots)
          },
        }}
        domino={{
          config: dominoPeer && !dominoPeer.isHost ? dominoPeer.config : dominoConfig,
          bots: dominoPeer && !dominoPeer.isHost ? dominoPeer.bots : dominoBots,
          players: dominoPlayers,
          onPlayers: setDominoPlayers,
          onChange: (config, bots) => {
            setDominoConfig(config)
            setDominoBots(bots)
            dominoPeer?.configure(config, bots)
          },
        }}
        onCreatedMp={async (roomCode, st) => {
          peer?.destroy()
          local?.destroy()
          rummyPeer?.destroy()
          trickPeer?.destroy()
          ichiPeer?.destroy()
          skippoPeer?.destroy()
          phaseitPeer?.destroy()
          yotsyPeer?.destroy()
          rowshamboPeer?.destroy()
          battlefleetPeer?.destroy()
          codemasterPeer?.destroy()
          setCodemasterPeer(null)
          hitstayPeer?.destroy()
          setHitstayPeer(null)
          greedyPeer?.destroy()
          setGreedyPeer(null)
          dominoPeer?.destroy()
          setDominoPeer(null)
          if (family === 'greedy' || resolveTableFamily(st.family) === 'greedy') {
            const session = await createGreedyHost(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              config: greedyConfig,
              bots: greedyBots,
            })
            setGreedyPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'dominoes' || resolveTableFamily(st.family) === 'dominoes') {
            const session = await createDominoHost(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              config: dominoConfig,
              bots: dominoBots,
            })
            setDominoPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'codemaster' || resolveTableFamily(st.family) === 'codemaster') {
            const session = await createCodeMasterPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: codemasterVariant,
              house: codemasterHouse,
            })
            setCodemasterPeer(session)
            setCodemasterLocal(null)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'hitstay' || resolveTableFamily(st.family) === 'hitstay') {
            const session = await createHitStayPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              botCount: hitstayBots,
            })
            setHitstayPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'warfront') {
            const session = await createWarfrontPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              theater: warfrontTheater,
              align: warfrontAlign,
              playerCount: warfrontAlign === 'teams' ? 4 : warfrontPlayerCount,
              difficulty: warfrontDifficulty,
            })
            resetWarfrontDisplaySync()
            setWarfrontPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setTrickPeer(null)
            setIchiPeer(null)
            setSkippoPeer(null)
            setPhaseitPeer(null)
            setYotsyPeer(null)
            setRowshamboPeer(null)
            setBattlefleetPeer(null)
            setStatus(`Room ${roomCode} — Warfront lobby.`)
            return
          }
          if (family === 'battlefleet') {
            const session = await createBattleFleetPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              mode: battlefleetMode,
              playerCount: battlefleetMode === 'teams' ? 4 : battlefleetPlayerCount,
              difficulty: battlefleetDifficulty,
            })
            resetBattleFleetDisplaySync()
            setBattlefleetPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboPeer(null)
            setRowshamboLocal(null)
            setBattlefleetLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rowshambo') {
            const session = await createRowShamBoPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: rowshamboVariant,
              playerCount: rowshamboPlayerCount,
              playTo: rowshamboPlayTo,
            })
            resetRowShamBoDisplaySync()
            setRowshamboPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'yotsy') {
            const session = await createYotsyPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: yotsyVariant,
              playerCount: yotsyPlayerCount,
            })
            resetYotsyDisplaySync()
            setYotsyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'phaseit') {
            const session = await createPhaseItPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: phaseitVariant,
              playerCount: phaseitPlayerCount,
            })
            resetPhaseItDisplaySync()
            setPhaseitPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'skippo') {
            const session = await createSkippoPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: skippoVariant,
              playerCount: skippoPlayerCount,
            })
            resetSkippoDisplaySync()
            setSkippoPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'ichi') {
            const session = await createIchiPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: ichiVariant,
              playerCount: ichiPlayerCount,
            })
            resetIchiDisplaySync()
            setIchiPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'trick') {
            const readyMp = ['hearts', 'rooster', 'spades', 'euchre', 'ohhell']
            if (!readyMp.includes(trickVariant)) {
              push('That trick game is coming soon.')
              return
            }
            const session = await createTrickPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: trickVariant,
              playerCount:
                trickVariant === 'hearts' || trickVariant === 'ohhell' ? trickPlayerCount : 4,
            })
            resetTrickDisplaySync()
            setTrickPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rummy') {
            const session = await createRummyPeerHost(name, {
              roomCode,
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
              variant: rummyVariant,
              playerCount: rummyPlayerCount,
            })
            setRummyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyLocal(null)
            setTrickPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          const session = await createPeerHost(name, {
            roomCode,
            avatarUid: slBoot.uid,
            seat: slBoot.seat,
            variant,
            house,
            difficulty,
          })
          setPeer(session)
          setLocal(null)
          setRummyPeer(null)
          setRummyLocal(null)
          setTrickPeer(null)
          slMatchKind.current = 'mp'
        }}
        onJoinedMp={async (roomCode, st) => {
          peer?.destroy()
          local?.destroy()
          rummyPeer?.destroy()
          trickPeer?.destroy()
          ichiPeer?.destroy()
          skippoPeer?.destroy()
          phaseitPeer?.destroy()
          yotsyPeer?.destroy()
          rowshamboPeer?.destroy()
          battlefleetPeer?.destroy()
          codemasterPeer?.destroy()
          setCodemasterPeer(null)
          hitstayPeer?.destroy()
          setHitstayPeer(null)
          greedyPeer?.destroy()
          setGreedyPeer(null)
          dominoPeer?.destroy()
          setDominoPeer(null)
          if (family === 'greedy' || resolveTableFamily(st.family) === 'greedy') {
            const session = await joinGreedyRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setGreedyPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'dominoes' || resolveTableFamily(st.family) === 'dominoes') {
            const session = await joinDominoRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setDominoPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'codemaster' || resolveTableFamily(st.family) === 'codemaster') {
            const session = await joinCodeMasterPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setCodemasterPeer(session)
            setCodemasterLocal(null)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'hitstay' || resolveTableFamily(st.family) === 'hitstay') {
            const session = await joinHitStayPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setHitstayPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'warfront') {
            const session = await joinWarfrontPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setWarfrontPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setTrickPeer(null)
            setIchiPeer(null)
            setSkippoPeer(null)
            setPhaseitPeer(null)
            setYotsyPeer(null)
            setRowshamboPeer(null)
            setBattlefleetPeer(null)
            setStatus(`Joined Warfront room ${roomCode}.`)
            return
          }
          if (family === 'battlefleet') {
            const session = await joinBattleFleetPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setBattlefleetPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboPeer(null)
            setRowshamboLocal(null)
            setBattlefleetLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rowshambo') {
            const session = await joinRowShamBoPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setRowshamboPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboLocal(null)
            setBattlefleetPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'yotsy') {
            const session = await joinYotsyPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setYotsyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'phaseit') {
            const session = await joinPhaseItPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setPhaseitPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'skippo') {
            const session = await joinSkippoPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setSkippoPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'ichi') {
            const session = await joinIchiPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setIchiPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'trick') {
            const session = await joinTrickPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setTrickPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickLocal(null)
            setIchiPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rummy') {
            const session = await joinRummyPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setRummyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setIchiPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          const session = await joinPeerRoom(roomCode, name, { avatarUid: slBoot.uid, seat: slBoot.seat })
          setPeer(session)
          setLocal(null)
          setRummyPeer(null)
          setRummyLocal(null)
          setTrickPeer(null)
          setIchiPeer(null)
          slMatchKind.current = 'mp'
        }}
        house={house}
        onHouse={(h) => {
          setHouse(h)
          peer?.setHouse(h)
        }}
        onHostStartMp={(tableStatus) => {
          const occupants = (tableStatus?.roster || [])
            .filter((r) => r.seat >= 0 && (r.joined || r.active))
            .map((r) => ({ seat: r.seat, name: r.name, uid: r.uid, joined: true }))
          if (family === 'greedy') {
            greedyPeer?.startMatch(occupants)
          } else if (family === 'dominoes') {
            dominoPeer?.startMatch(occupants)
          } else if (family === 'codemaster') {
            codemasterPeer?.startMatch(occupants)
          } else if (family === 'hitstay') {
            hitstayPeer?.startMatch(occupants)
          } else if (family === 'warfront') {
            warfrontPeer?.startMatch(occupants)
          } else if (family === 'battlefleet') {
            battlefleetPeer?.startMatch(occupants)
          } else if (family === 'rowshambo') {
            rowshamboPeer?.startMatch(occupants)
          } else if (family === 'yotsy') {
            yotsyPeer?.startMatch(occupants)
          } else if (family === 'phaseit') {
            phaseitPeer?.startMatch(occupants)
          } else if (family === 'skippo') {
            skippoPeer?.startMatch(occupants)
          } else if (family === 'ichi') {
            ichiPeer?.startMatch(occupants)
          } else if (family === 'trick') {
            trickPeer?.startMatch(occupants)
          } else if (family === 'rummy') {
            rummyPeer?.startMatch(occupants)
          } else {
            peer?.startMatch(occupants)
          }
          setTick((t) => t + 1)
        }}
        onLeaveLobby={async () => {
          peer?.destroy()
          rummyPeer?.destroy()
          trickPeer?.destroy()
          ichiPeer?.destroy()
          skippoPeer?.destroy()
          phaseitPeer?.destroy()
          yotsyPeer?.destroy()
          rowshamboPeer?.destroy()
          battlefleetPeer?.destroy()
          warfrontPeer?.destroy()
          setWarfrontPeer(null)
          codemasterPeer?.destroy()
          setCodemasterPeer(null)
          hitstayPeer?.destroy()
          setHitstayPeer(null)
          greedyPeer?.destroy()
          setGreedyPeer(null)
          dominoPeer?.destroy()
          setDominoPeer(null)
          setWarfrontLocal(null)
          setPeer(null)
          setRummyPeer(null)
          setTrickPeer(null)
          setIchiPeer(null)
          setSkippoPeer(null)
          setPhaseitPeer(null)
          setYotsyPeer(null)
          setRowshamboPeer(null)
          setBattlefleetPeer(null)
          slMatchKind.current = 'none'
        }}
        onDetachPeer={() => {
          peer?.destroy()
          rummyPeer?.destroy()
          trickPeer?.destroy()
          ichiPeer?.destroy()
          skippoPeer?.destroy()
          phaseitPeer?.destroy()
          yotsyPeer?.destroy()
          rowshamboPeer?.destroy()
          battlefleetPeer?.destroy()
          warfrontPeer?.destroy()
          setWarfrontPeer(null)
          codemasterPeer?.destroy()
          setCodemasterPeer(null)
          hitstayPeer?.destroy()
          setHitstayPeer(null)
          greedyPeer?.destroy()
          setGreedyPeer(null)
          dominoPeer?.destroy()
          setDominoPeer(null)
          setWarfrontLocal(null)
          setPeer(null)
          setRummyPeer(null)
          setTrickPeer(null)
          setIchiPeer(null)
          setSkippoPeer(null)
          setPhaseitPeer(null)
          setYotsyPeer(null)
          setRowshamboPeer(null)
          setBattlefleetPeer(null)
          slMatchKind.current = 'none'
        }}
        peerHasState={Boolean(
          dominoPeer?.state ||
          greedyPeer?.state ||
          codemasterPeer?.state ||
          hitstayPeer?.state ||
          peer?.state ||
            rummyPeer?.state ||
            trickPeer?.state ||
            ichiPeer?.state ||
            skippoPeer?.state ||
            phaseitPeer?.state ||
            yotsyPeer?.state ||
            rowshamboPeer?.state ||
            battlefleetPeer?.state ||
            warfrontPeer?.state,
        )}
        onRejoinPeer={async (roomCode) => {
          peer?.destroy()
          local?.destroy()
          rummyPeer?.destroy()
          trickPeer?.destroy()
          ichiPeer?.destroy()
          skippoPeer?.destroy()
          phaseitPeer?.destroy()
          yotsyPeer?.destroy()
          rowshamboPeer?.destroy()
          battlefleetPeer?.destroy()
          codemasterPeer?.destroy()
          setCodemasterPeer(null)
          hitstayPeer?.destroy()
          setHitstayPeer(null)
          greedyPeer?.destroy()
          setGreedyPeer(null)
          dominoPeer?.destroy()
          setDominoPeer(null)
          if (family === 'greedy') {
            const session = await joinGreedyRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setGreedyPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'dominoes') {
            const session = await joinDominoRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setDominoPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'codemaster') {
            const session = await joinCodeMasterPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setCodemasterPeer(session)
            setCodemasterLocal(null)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'hitstay') {
            const session = await joinHitStayPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setHitstayPeer(session)
            setPeer(null)
            setLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'warfront') {
            const session = await joinWarfrontPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setWarfrontPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setTrickPeer(null)
            setIchiPeer(null)
            setSkippoPeer(null)
            setPhaseitPeer(null)
            setYotsyPeer(null)
            setRowshamboPeer(null)
            setBattlefleetPeer(null)
            setStatus(`Joined Warfront room ${roomCode}.`)
            return
          }
          if (family === 'battlefleet') {
            const session = await joinBattleFleetPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setBattlefleetPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboPeer(null)
            setRowshamboLocal(null)
            setBattlefleetLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rowshambo') {
            const session = await joinRowShamBoPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setRowshamboPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyPeer(null)
            setYotsyLocal(null)
            setRowshamboLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'yotsy') {
            const session = await joinYotsyPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setYotsyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitPeer(null)
            setPhaseitLocal(null)
            setYotsyLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'phaseit') {
            const session = await joinPhaseItPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setPhaseitPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            setPhaseitLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'skippo') {
            const session = await joinSkippoPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setSkippoPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiPeer(null)
            setIchiLocal(null)
            setSkippoLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'ichi') {
            const session = await joinIchiPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setIchiPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setTrickLocal(null)
            setIchiLocal(null)
            setSkippoPeer(null)
            setSkippoLocal(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'trick') {
            const session = await joinTrickPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setTrickPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyPeer(null)
            setRummyLocal(null)
            setTrickLocal(null)
            setIchiPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          if (family === 'rummy') {
            const session = await joinRummyPeerRoom(roomCode, name, {
              avatarUid: slBoot.uid,
              seat: slBoot.seat,
            })
            setRummyPeer(session)
            setPeer(null)
            setLocal(null)
            setRummyLocal(null)
            setTrickPeer(null)
            setIchiPeer(null)
            slMatchKind.current = 'mp'
            return
          }
          const session = await joinPeerRoom(roomCode, name, { avatarUid: slBoot.uid, seat: slBoot.seat })
          setPeer(session)
          setLocal(null)
          setRummyPeer(null)
          setRummyLocal(null)
          setTrickPeer(null)
          setIchiPeer(null)
          slMatchKind.current = 'mp'
        }}
        peerRoomCode={
          greedyPeer?.roomCode ||
          dominoPeer?.roomCode ||
          codemasterPeer?.roomCode ||
          hitstayPeer?.roomCode ||
          battlefleetPeer?.roomCode ||
          warfrontPeer?.roomCode ||
          rowshamboPeer?.roomCode ||
          yotsyPeer?.roomCode ||
          phaseitPeer?.roomCode ||
          skippoPeer?.roomCode ||
          ichiPeer?.roomCode ||
          trickPeer?.roomCode ||
          rummyPeer?.roomCode ||
          peer?.roomCode
        }
        peerSeats={
          greedyPeer?.seats ||
          dominoPeer?.seats ||
          codemasterPeer?.seats ||
          hitstayPeer?.seats ||
          battlefleetPeer?.seats ||
          warfrontPeer?.seats ||
          rowshamboPeer?.seats ||
          yotsyPeer?.seats ||
          phaseitPeer?.seats ||
          skippoPeer?.seats ||
          ichiPeer?.seats ||
          trickPeer?.seats ||
          rummyPeer?.seats ||
          peer?.seats
        }
        isPeerHost={
          greedyPeer?.isHost ??
          dominoPeer?.isHost ??
          codemasterPeer?.isHost ??
          hitstayPeer?.isHost ??
          battlefleetPeer?.isHost ??
          warfrontPeer?.isHost ??
          rowshamboPeer?.isHost ??
          yotsyPeer?.isHost ??
          phaseitPeer?.isHost ??
          skippoPeer?.isHost ??
          ichiPeer?.isHost ??
          trickPeer?.isHost ??
          rummyPeer?.isHost ??
          peer?.isHost
        }
        onPeerReadyToggle={(ready) => {
          greedyPeer?.setReady(ready)
          dominoPeer?.setReady(ready)
          codemasterPeer?.setReady(ready)
          hitstayPeer?.setReady(ready)
          battlefleetPeer?.setReady(ready)
          warfrontPeer?.setReady(ready)
          rowshamboPeer?.setReady(ready)
          yotsyPeer?.setReady(ready)
          phaseitPeer?.setReady(ready)
          skippoPeer?.setReady(ready)
          ichiPeer?.setReady(ready)
          trickPeer?.setReady(ready)
          rummyPeer?.setReady(ready)
          peer?.setReady(ready)
        }}
        onHowToPlay={() => setScreen('help')}
        coachTips={coachTips}
        onCoachTips={(on) => {
          writeCoachTips(on)
          setCoachTips(on)
        }}
      />,
    )
  }

  const greedyCtrl = greedyPeer?.state ? greedyPeer : greedyLocal
  if (greedyCtrl?.state) {
    return wrap(<GreedyBoard ctrl={greedyCtrl} onExit={() => void leaveToMenu(true)} />)
  }
  if (greedyPlay && screen === 'game') {
    return wrap(
      <div className="gr-setup-wrap">
        <GreedySetup
          config={greedyConfig}
          onConfig={setGreedyConfig}
          playerCount={greedyPlayers}
          onPlayerCount={setGreedyPlayers}
          onStartSolo={() => {
            setFamily('greedy')
            void startLocal('greedy')
          }}
        />
      </div>,
    )
  }

  const dominoCtrl = dominoPeer?.state ? dominoPeer : dominoLocal
  if (dominoCtrl?.state) {
    return wrap(<DominoBoard ctrl={dominoCtrl} onExit={() => void leaveToMenu(true)} />)
  }
  if (dominoPlay && screen === 'game') {
    return wrap(
      <div className="gr-setup-wrap">
        <DominoSetup
          config={dominoConfig}
          onConfig={setDominoConfig}
          playerCount={dominoPlayers}
          onPlayerCount={setDominoPlayers}
          onStartSolo={() => {
            setFamily('dominoes')
            void startLocal('dominoes')
          }}
        />
      </div>,
    )
  }

  if (hitstayPeer?.state) {
    return wrap(
      <HitStayBoard
        state={hitstayPeer.state}
        localUuid={hitstayPeer.localUuid}
        error={hitstayError || hitstayPeer.error}
        onNewMatch={
          hitstayPeer.isHost
            ? () => {
                hitstayPeer.newMatch()
                setHitstayError(null)
              }
            : undefined
        }
        onLeave={() => void leaveToMenu(true)}
        onMove={(move) => {
          const res = hitstayPeer.submit(move)
          setHitstayError(res.ok ? null : res.error)
        }}
      />,
    )
  }

  if (hitstayLocal || (hitstayPlay && screen === 'game')) {
    if (hitstayLocal?.state) {
      return wrap(
        <HitStayBoard
          state={hitstayLocal.state}
          localUuid={hitstayLocal.localUuid}
          error={hitstayError}
          onNewMatch={() => {
            hitstayLocal.newMatch()
            setHitstayError(null)
            setTick((t) => t + 1)
          }}
          onLeave={() => void leaveToMenu(true)}
          onMove={(move) => {
            const res = hitstayLocal.submit(move)
            if (!res.ok) setHitstayError(res.error)
            else setHitstayError(null)
            setTick((t) => t + 1)
          }}
        />,
      )
    }
    return wrap(
      <div className="hs-setup-wrap">
        <HitStaySetup
          playerCount={hitstayPlayerCount}
          onPlayerCount={setHitstayPlayerCount}
          extraBot={hitstayExtraBot}
          onExtraBot={setHitstayExtraBot}
          onStartSolo={() => {
            setFamily('hitstay')
            void startLocal('hitstay')
          }}
        />
      </div>,
    )
  }

  if (codemasterPeer?.state || codemasterLocal || (codemasterPlay && screen === 'game')) {
    const duel = codemasterPeer?.state ? codemasterPeer : null
    const solo = duel ? null : codemasterLocal
    if (duel?.state || solo?.state) {
      const view = duel?.state ?? solo!.state
      const localIndex = duel ? duel.localIndex : solo!.localIndex
      const localId = view.players[localIndex]?.id ?? 'p0'
      return wrap(
        <CodeMasterBoard
          state={view}
          localPlayerId={localId}
          error={
            codemasterError ||
            (duel &&
            !duel.isHost &&
            duel.status &&
            duel.status !== 'Match started' &&
            duel.status !== 'Joining…' &&
            !duel.status.startsWith('Room ')
              ? duel.status
              : null)
          }
          onNewMatch={
            duel
              ? duel.isHost
                ? () => {
                    duel.newMatch()
                    setCodemasterError(null)
                    setTick((t) => t + 1)
                  }
                : undefined
              : () => {
                  solo!.newMatch()
                  setCodemasterError(null)
                  setTick((t) => t + 1)
                }
          }
          onLeave={() => void leaveToMenu(true)}
          onMove={(move) => {
            const res = duel ? duel.submit(move) : solo!.submit(move)
            if (!res.ok) setCodemasterError(res.error)
            else setCodemasterError(null)
            setTick((t) => t + 1)
          }}
        />,
      )
    }
    return wrap(
      <div className="cm-setup-wrap">
        <div className="cm-setup-card">
          <h2>Code Master</h2>
          <CodeMasterSetup
            playerCount={codemasterPlayerCount}
            onPlayerCount={setCodemasterPlayerCount}
            variant={codemasterVariant}
            onVariant={setCodemasterVariant}
            house={codemasterHouse}
            onHouse={setCodemasterHouse}
            onStartSolo={() => {
              setFamily('codemaster')
              void startLocal('codemaster')
            }}
          />
        </div>
      </div>,
    )
  }

  if (warfrontLocal || warfrontPeer?.state || (warfrontPlay && screen === 'game')) {
    const wfCtrl = warfrontLocal || warfrontPeer
    if (wfCtrl?.state) {
      const localId = wfCtrl.state.players[wfCtrl.localIndex]?.id ?? 'p0'
      return wrap(
        <WarfrontBoard
          state={wfCtrl.state}
          localPlayerId={localId}
          error={warfrontError}
          onNewMatch={
            warfrontLocal
              ? () => {
                  warfrontLocal.newMatch()
                  setWarfrontError(null)
                  setTick((t) => t + 1)
                }
              : undefined
          }
          onLeave={() => void leaveToMenu(true)}
          onMove={(move) => {
            const res = wfCtrl.submit(move)
            if (!res.ok) setWarfrontError(res.error)
            else setWarfrontError(null)
            setTick((t) => t + 1)
          }}
        />,
      )
    }
    return wrap(
      <div style={{ padding: '1rem' }}>
        <h2>Warfront</h2>
        <WarfrontSetup
          playerCount={warfrontPlayerCount}
          onPlayerCount={setWarfrontPlayerCount}
          theater={warfrontTheater}
          onTheater={setWarfrontTheater}
          align={warfrontAlign}
          onAlign={(a) => {
            setWarfrontAlign(a)
            if (a === 'teams') setWarfrontPlayerCount(4)
          }}
          difficulty={warfrontDifficulty}
          onDifficulty={setWarfrontDifficulty}
          onStartSolo={() => {
            setFamily('warfront')
            void startLocal('warfront')
          }}
        />
      </div>,
    )
  }

  if (battlefleetLocal || battlefleetPeer?.state || (battlefleetPlay && screen === 'game')) {
    const bfCtrl = battlefleetLocal || battlefleetPeer
    if (bfCtrl?.state) {
      const localId = bfCtrl.state.players[bfCtrl.localIndex]?.id ?? 'p0'
      return wrap(
        <BattleFleetBoard
          state={bfCtrl.state}
          localPlayerId={localId}
          error={battlefleetError}
          onNewMatch={
            battlefleetLocal
              ? () => {
                  battlefleetLocal.newMatch()
                  setBattlefleetError(null)
                  setTick((t) => t + 1)
                }
              : undefined
          }
          onLeave={() => void leaveToMenu(true)}
          onMove={(move) => {
            const res = bfCtrl.submit(move)
            if (!res.ok) setBattlefleetError(res.error)
            else setBattlefleetError(null)
            setTick((t) => t + 1)
          }}
        />,
      )
    }
    return wrap(
      <div style={{ padding: '1rem' }}>
        <h2>Battle Fleet</h2>
        <BattleFleetSetup
          playerCount={battlefleetPlayerCount}
          onPlayerCount={setBattlefleetPlayerCount}
          mode={battlefleetMode}
          onMode={(m) => {
            setBattlefleetMode(m)
            if (m === 'teams') setBattlefleetPlayerCount(4)
          }}
          difficulty={battlefleetDifficulty}
          onDifficulty={setBattlefleetDifficulty}
          onStartSolo={() => {
            setFamily('battlefleet')
            // Pass family explicitly — setState is async and startLocal reads `family`.
            void startLocal('battlefleet')
          }}
        />
      </div>,
    )
  }

  if (rowshamboLocal || rowshamboPeer?.state || rowshamboPlay) {
    const ctrl = rowshamboLocal || rowshamboPeer
    return wrap(
      <RowShamBoBoard
        yourName={name}
        variant={rowshamboVariant}
        playerCount={rowshamboPlayerCount}
        playTo={rowshamboPlayTo}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                // Pass session methods directly so Board effects are not torn down every App tick.
                submit: ctrl.submit,
                newMatch: rowshamboLocal ? () => rowshamboLocal.newMatch() : undefined,
                onChange: ctrl.onChange,
                // Only host/solo advances resolve — guests would double-ack and skip bursts.
                pacesResolve: rowshamboLocal ? true : Boolean(rowshamboPeer?.isHost),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (yotsyLocal || yotsyPeer?.state || yotsyPlay) {
    const ctrl = yotsyLocal || yotsyPeer
    return wrap(
      <YotsyBoard
        yourName={name}
        variant={yotsyVariant}
        playerCount={yotsyPlayerCount}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                newMatch: yotsyLocal ? () => yotsyLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (phaseitLocal || phaseitPeer?.state || phaseitPlay) {
    const ctrl = phaseitLocal || phaseitPeer
    return wrap(
      <PhaseItBoard
        yourName={name}
        variant={phaseitVariant}
        playerCount={phaseitPlayerCount}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                nextHand: () => ctrl.nextHand(),
                newMatch: phaseitLocal ? () => phaseitLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (skippoLocal || skippoPeer?.state || skippoPlay) {
    const ctrl = skippoLocal || skippoPeer
    return wrap(
      <SkippoBoard
        yourName={name}
        variant={skippoVariant}
        playerCount={skippoPlayerCount}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                nextHand: () => ctrl.nextHand(),
                newMatch: skippoLocal ? () => skippoLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (ichiLocal || ichiPeer?.state || ichiPlay) {
    const ctrl = ichiLocal || ichiPeer
    return wrap(
      <IchiBoard
        yourName={name}
        variant={ichiVariant}
        playerCount={ichiPlayerCount}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                nextHand: () => ctrl.nextHand(),
                newMatch: ichiLocal ? () => ichiLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (trickLocal || trickPeer?.state || trickPlay) {
    const ctrl = trickLocal || trickPeer
    return wrap(
      <TrickBoard
        yourName={name}
        variant={trickVariant}
        controller={
          ctrl?.state
            ? {
                state: ctrl.state,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                nextHand: () => ctrl.nextHand(),
                newMatch: trickLocal ? () => trickLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (rummyLocal || rummyPeer?.state || rummyPlay) {
    const ctrl = rummyLocal || rummyPeer
    return wrap(
      <RummyBoard
        yourName={name}
        variant={rummyVariant}
        playerCount={rummyPlayerCount}
        controller={
          ctrl
            ? {
                state: ctrl.state!,
                localIndex: ctrl.localIndex,
                aiThinking: ctrl.aiThinking,
                submit: (m) => ctrl.submit(m),
                nextHand: () => ctrl.nextHand(),
                newMatch: rummyLocal ? () => rummyLocal.newMatch() : undefined,
                onChange: (cb) => ctrl.onChange(cb),
              }
            : null
        }
        onExit={() => void leaveToMenu(true)}
      />,
    )
  }

  if (screen === 'menu') {
    return wrap(
      <div className="shell-menu">
        <div className="menu-card">
          <p className="brand-kicker">Art Deco parlor</p>
          <h1>Hand &amp; Foot / Canasta</h1>
          <p>The table that teaches itself. Rank-grouped hands, a live meld meter, and books that snap shut in gold.</p>
          <button type="button" className="btn primary" onClick={() => setScreen('setup')}>
            Play Solo vs Computer
          </button>
          <p className="muted">Multiplayer is only at a Canasta table in Second Life. This page is solo vs computer.</p>
          <button type="button" className="btn ghost" onClick={() => setScreen('help')}>
            How to Play
          </button>
        </div>
      </div>,
    )
  }

  if (screen === 'help') {
    return wrap(
      <div className="shell-menu">
        <div className="menu-card wide help-card">
          <HowToPlay onClose={() => setScreen(tableHud ? 'sl' : 'menu')} closeLabel="Back" />
        </div>
      </div>,
    )
  }

  if (screen === 'setup') {
    return wrap(
      <div className="shell-menu">
        <div className="menu-card">
          <p className="brand-kicker">Solo</p>
          <h2>Set the table</h2>
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Game
            <VariantSelect value={variant} onChange={setVariant} />
          </label>
          {isBetaVariant(variant) ? <BetaVariantNotice /> : null}
          {isSambaFamily(variant) ? <HouseRulesPreview house={house} variant={variant} /> : null}
          <label className="check">
            <input type="checkbox" checked={partnership} onChange={(e) => setPartnership(e.target.checked)} />
            Play with an AI partner vs two AI (recommended)
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={coachTips}
              onChange={(e) => {
                writeCoachTips(e.target.checked)
                setCoachTips(e.target.checked)
              }}
            />
            Coach — tips on how to play
          </label>
          <label>
            Difficulty
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as AiDifficulty)}>
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="sharp">Sharp</option>
            </select>
          </label>
          {isHouseRulesHandAndFoot(variant) ? (
            <>
              <HouseRulesPreview house={house} variant={variant} />
              <HandAndFootHouseFields house={house} onChange={setHouse} />
            </>
          ) : null}
          <button type="button" className="btn primary" onClick={() => void startLocal()}>
            Deal
          </button>
          <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
            Back
          </button>
        </div>
      </div>,
    )
  }

  if (!state) return wrap(<div className="shell-menu" />)

  const me = state.players[localIndex]!
  const byId = new Map(me.hand.map((c) => [c.id, c]))
  const selectedIds = new Set(meldGroups.flat())
  const parkedIds = new Set(
    meldGroups.flatMap((ids) => {
      const cards = ids.map((id) => byId.get(id)).filter((c): c is (typeof me.hand)[number] => Boolean(c))
      if (cards.length < 3) return []
      return ids
    }),
  )
  const toggle = (id: string) => {
    const card = byId.get(id)
    if (!card) return
    setMeldGroups((prev) => addCardToGroups(prev, card, byId, state.config))
  }
  const toggleRank = (ids: string[]) => {
    setMeldGroups((prev) => addRankToGroups(prev, ids, byId, state.config))
  }

  return wrap(
    <GameBoard
      state={state}
      localIndex={localIndex}
      selectedIds={selectedIds}
      parkedIds={parkedIds}
      meldGroups={meldGroups}
      aiThinking={aiThinking}
      onToggle={toggle}
      onToggleRank={toggleRank}
      onDraw={() => submit({ kind: 'drawStock' })}
      onTakePile={() => {
        const plan = planPileTake(state, localIndex, [...selectedIds])
        if (plan.ok && plan.cardIds !== undefined) submit({ kind: 'takePile', cardIds: plan.cardIds })
        else push(!plan.ok ? plan.error : 'Select two matching naturals, or the pile is stopped.')
      }}
      onTakeSequenceTop={(meldIndex) => submit({ kind: 'takeSequenceTop', meldIndex })}
      onPass={() => submit({ kind: 'pass' })}
      onMeld={() =>
        submit({
          kind: 'meld',
          cardIds: meldGroups.flat(),
          groups: meldGroups,
        })
      }
      onAdd={(meldIndex, cardIds) =>
        submit({ kind: 'addToMeld', meldIndex, cardIds: cardIds ?? [...selectedIds] })
      }
      onDiscard={() => {
        const id = [...selectedIds][0] ?? me.hand[0]?.id
        if (id) submit({ kind: 'discard', cardId: id })
      }}
      onClear={() => setMeldGroups([])}
      onDropGroup={(index) => setMeldGroups((prev) => prev.filter((_, i) => i !== index))}
      onMenu={() => void leaveToMenu(true)}
      onContinue={() => submit({ kind: 'continue' })}
      onConsent={(accept) => submit({ kind: 'consentGoOut', accept })}
      onRequestGoOut={() => submit({ kind: 'requestGoOutConsent' })}
      onGoOut={() => submit({ kind: 'goOut' })}
      showOppBooks={showOppBooks}
      showOurBooks={showOurBooks}
      coachTips={Boolean(local) && coachTips}
      disconnectWait={
        disconnectWait
          ? { name: disconnectWait.name, until: disconnectWait.until }
          : null
      }
      waitSecondsLeft={disconnectWait ? secondsLeft(disconnectWait.until, waitNow) : 0}
      onQuitWaiting={() => {
        clearMatchResume()
        peer?.quitWaiting()
        void leaveToMenu(true)
      }}
    />,
  )
}
