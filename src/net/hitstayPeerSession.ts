import Peer, { type DataConnection } from 'peerjs'
import {
  addExtraBot,
  advanceTimedPhase,
  applyBet,
  applyReveal,
  applyTimeout,
  applyTurn,
  botBet,
  botRevealCardId,
  botTurn,
  createSeatedLobby,
  isTimedAdvancePhase,
  startMatch as startEngineMatch,
  type EngineResult,
  type EngineState,
} from '../core/hitstay/gameEngine'
import {
  clampHitStaySeats,
  hitStayExtraBotName,
  hitStayHumanUuid,
  hitStayMpRoster,
  type HitStayRosterSeat,
} from '../core/hitstay/roster'
import { projectForViewer } from '../core/hitstay/sanitizer'
import { TABLE_SEATS, type ClientRoomState } from '../core/hitstay/types'
import type { Occupant } from '../core/tableSeating'
import { HITSTAY_BOT_MS, HITSTAY_TICK_MS, type HitStayMove } from '../ui/hitstayLocalSession'

export type HitStayLobbySeat = {
  id: string
  name: string
  ready: boolean
  isHost: boolean
  avatarUid?: string
  seat?: number
}

type Wire =
  | { t: 'hello'; name: string; avatarUid?: string; seat?: number }
  | { t: 'lobby'; seats: HitStayLobbySeat[]; roomCode: string; playerCount: number; extraBot: boolean }
  | { t: 'ready'; ready: boolean }
  | { t: 'view'; view: ClientRoomState; you: string; hostNow: number }
  | { t: 'move'; move: HitStayMove }
  | { t: 'info'; message: string }

export type HitStayPeerSession = {
  roomCode: string
  isHost: boolean
  localId: string
  seats: HitStayLobbySeat[]
  /** This player's view of the match; other players' pocket cards are hidden. */
  state: ClientRoomState | null
  localUuid: string
  status: string
  error: string | null
  playerCount: number
  extraBot: boolean
  onChange: (cb: () => void) => () => void
  setReady: (ready: boolean) => void
  setPlayerCount: (n: number) => void
  setExtraBot: (on: boolean) => void
  startMatch: (occupants?: Occupant[]) => void
  newMatch: () => void
  submit: (move: HitStayMove) => { ok: true } | { ok: false; error: string }
  destroy: () => void
}

type HostOpts = {
  roomCode: string
  avatarUid?: string
  seat?: number
  playerCount?: number
  extraBot?: boolean
}

function waitOpen(peer: Peer): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error('Peer open timed out')), 12000)
    peer.on('open', () => {
      window.clearTimeout(t)
      resolve()
    })
    peer.on('error', (err) => {
      window.clearTimeout(t)
      reject(err)
    })
  })
}

function waitConn(conn: DataConnection): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error('Connect timed out')), 12000)
    conn.on('open', () => {
      window.clearTimeout(t)
      resolve()
    })
    conn.on('error', (err) => {
      window.clearTimeout(t)
      reject(err)
    })
  })
}

function dropPeer(peer: Peer) {
  try {
    peer.destroy()
  } catch {
    /* ignore */
  }
}

export async function createHitStayPeerHost(playerName: string, opts: HostOpts): Promise<HitStayPeerSession> {
  const code = opts.roomCode.toUpperCase()
  const peer = new Peer(`hitstay-${code}-host`)
  try {
    await waitOpen(peer)
  } catch (e) {
    dropPeer(peer)
    throw e
  }
  return buildSession(peer, code, true, playerName, undefined, opts)
}

export async function joinHitStayPeerRoom(
  roomCode: string,
  playerName: string,
  opts: { avatarUid?: string; seat?: number },
): Promise<HitStayPeerSession> {
  const code = roomCode.toUpperCase()
  const peer = new Peer()
  try {
    await waitOpen(peer)
    const conn = peer.connect(`hitstay-${code}-host`, { reliable: true })
    await waitConn(conn)
    return buildSession(peer, code, false, playerName, conn, { roomCode: code, ...opts })
  } catch (e) {
    dropPeer(peer)
    throw e
  }
}

function uuidOf(s: { avatarUid?: string; seat?: number; id: string }): string {
  if (s.avatarUid) return hitStayHumanUuid(s.avatarUid, s.seat ?? 0)
  return s.seat != null && s.seat >= 0 ? hitStayHumanUuid(undefined, s.seat) : `p-${s.id}`
}

function applyMove(state: EngineState, uuid: string, move: HitStayMove, now: number): EngineResult {
  if (move?.type === 'reveal') return applyReveal(state, uuid, String(move.cardId), now)
  if (move?.type === 'bet') {
    const raiseTo = move.raiseTo == null ? undefined : Number(move.raiseTo)
    if (raiseTo != null && !Number.isFinite(raiseTo)) return { ok: false, error: 'Bad raise.' }
    return applyBet(state, uuid, move.bet, raiseTo, now)
  }
  if (move?.type === 'turn') return applyTurn(state, uuid, move.turn, now)
  return { ok: false, error: 'Unknown move.' }
}

/** Exported for tests. */
export function buildHitStayMatch(
  code: string,
  hostUuid: string,
  roster: HitStayRosterSeat[],
  extraBot: boolean,
  now: number,
): EngineState | null {
  let lobby = createSeatedLobby(code, hostUuid, roster)
  if (extraBot) {
    const extra = addExtraBot(lobby, hitStayExtraBotName(roster))
    if (extra.ok) lobby = extra.state
  }
  const started = startEngineMatch(lobby, Math.random, now)
  return started.ok ? started.state : null
}

/** Exported for tests. */
export function buildSession(
  peer: Peer,
  code: string,
  isHost: boolean,
  playerName: string,
  hostConn: DataConnection | undefined,
  opts: HostOpts,
): HitStayPeerSession {
  const localId = peer.id
  let seats: HitStayLobbySeat[] = isHost
    ? [{ id: localId, name: playerName, ready: false, isHost: true, avatarUid: opts.avatarUid, seat: opts.seat }]
    : []
  let engine: EngineState | null = null
  let view: ClientRoomState | null = null
  let localUuid = uuidOf({ id: localId, avatarUid: opts.avatarUid, seat: opts.seat })
  let status = isHost ? `Room ${code}` : 'Joining…'
  let error: string | null = null
  let playerCount = clampHitStaySeats(opts.playerCount ?? 2)
  let extraBot = Boolean(opts.extraBot)
  let roster: HitStayRosterSeat[] = []
  let timer: ReturnType<typeof setInterval> | null = null
  let lastBotAt = 0
  const listeners = new Set<() => void>()
  const conns = new Map<string, DataConnection>()
  const notify = () => listeners.forEach((l) => l())
  const send = (conn: DataConnection, msg: Wire) => {
    if (conn.open) conn.send(msg)
  }
  const toHost = (msg: Wire) => {
    if (hostConn) send(hostConn, msg)
  }

  const syncLobby = () => {
    if (!isHost) return
    conns.forEach((c) => send(c, { t: 'lobby', seats, roomCode: code, playerCount, extraBot }))
    notify()
  }

  const sendView = (id: string, conn: DataConnection) => {
    const seat = seats.find((s) => s.id === id)
    if (!engine || !seat) return
    const you = uuidOf(seat)
    send(conn, { t: 'view', view: projectForViewer(engine, you), you, hostNow: Date.now() })
  }

  const publish = () => {
    if (!engine) return
    view = projectForViewer(engine, localUuid)
    conns.forEach((c, id) => sendView(id, c))
    notify()
  }

  const commit = (next: EngineState) => {
    engine = next
    publish()
  }

  const step = () => {
    if (!engine || engine.phase === 'GAME_OVER') return
    const now = Date.now()
    let cur = engine
    if (cur.turnDeadlineMs != null && now >= cur.turnDeadlineMs) {
      const res = isTimedAdvancePhase(cur.phase) ? advanceTimedPhase(cur, Math.random, now) : applyTimeout(cur, now)
      if (res.ok) cur = res.state
    }
    if (cur.phase === 'CHOOSE_REVEAL') {
      for (const p of cur.players) {
        if (!p.isBot || p.hasRevealedInitial || p.eliminated) continue
        const cardId = botRevealCardId(p)
        if (!cardId) continue
        const res = applyReveal(cur, p.uuid, cardId, now)
        if (res.ok) cur = res.state
      }
    }
    const actor = cur.activeSeat == null ? undefined : cur.players.find((p) => p.seatIndex === cur.activeSeat)
    if (actor?.isBot && now - lastBotAt >= HITSTAY_BOT_MS) {
      lastBotAt = now
      let res: EngineResult | null = null
      if (cur.phase === 'BETTING_1' || cur.phase === 'BETTING_2') {
        const choice = botBet(cur, actor)
        res = applyBet(cur, actor.uuid, choice.type, choice.raiseTo, now)
      } else if (cur.phase === 'HIT_STAY') {
        res = applyTurn(cur, actor.uuid, botTurn(cur, actor), now)
      }
      if (res?.ok) cur = res.state
    }
    if (cur !== engine) commit(cur)
  }

  const begin = () => {
    const next = buildHitStayMatch(code, localUuid, roster, extraBot, Date.now())
    if (!next) {
      error = 'Need at least 2 players.'
      notify()
      return
    }
    status = 'Match started'
    error = null
    lastBotAt = 0
    commit(next)
    if (timer == null) timer = setInterval(step, HITSTAY_TICK_MS)
  }

  const onMessage = (fromId: string, msg: Wire) => {
    if (!msg || typeof msg !== 'object') return
    if (isHost) {
      const conn = conns.get(fromId)
      if (!conn) return
      if (msg.t === 'hello') {
        const incoming: HitStayLobbySeat = {
          id: fromId,
          name: String(msg.name || 'Player').slice(0, 40),
          ready: false,
          isHost: false,
          avatarUid: msg.avatarUid,
          seat: msg.seat,
        }
        const key = uuidOf(incoming)
        if (key === localUuid) {
          send(conn, { t: 'info', message: 'That player is already hosting.' })
          return
        }
        // A reconnect from the same avatar replaces its stale connection.
        const stale = seats.find((s) => uuidOf(s) === key && s.id !== fromId)
        if (stale) {
          const old = conns.get(stale.id)
          conns.delete(stale.id)
          old?.close()
        }
        const others = seats.filter((s) => s.id !== fromId && s.id !== stale?.id)
        if (others.length >= TABLE_SEATS) {
          send(conn, { t: 'info', message: 'Room full (max 4).' })
          return
        }
        seats = [...others, incoming]
        syncLobby()
        sendView(fromId, conn)
        return
      }
      const seat = seats.find((s) => s.id === fromId)
      if (!seat) return
      if (msg.t === 'ready') {
        seats = seats.map((s) => (s.id === fromId ? { ...s, ready: Boolean(msg.ready) } : s))
        syncLobby()
        return
      }
      if (msg.t === 'move' && engine) {
        const res = applyMove(engine, uuidOf(seat), msg.move, Date.now())
        if (!res.ok) send(conn, { t: 'info', message: res.error })
        else commit(res.state)
      }
      return
    }

    if (msg.t === 'lobby') {
      seats = msg.seats
      playerCount = clampHitStaySeats(msg.playerCount)
      extraBot = Boolean(msg.extraBot)
      status = `Room ${msg.roomCode}`
      notify()
    } else if (msg.t === 'view') {
      // Rebase the host's deadline onto this device's clock.
      const skew = Date.now() - msg.hostNow
      const deadline = msg.view.turnDeadlineMs
      view = { ...msg.view, turnDeadlineMs: deadline == null ? null : deadline + skew }
      localUuid = msg.you
      status = 'Match started'
      error = null
      notify()
    } else if (msg.t === 'info') {
      status = msg.message
      error = msg.message
      notify()
    }
  }

  const wireConn = (conn: DataConnection) => {
    const id = conn.peer
    conns.set(id, conn)
    conn.on('data', (raw) => onMessage(id, raw as Wire))
    conn.on('close', () => {
      if (conns.get(id) !== conn) return
      conns.delete(id)
      if (isHost) {
        seats = seats.filter((s) => s.id !== id)
        syncLobby()
      } else {
        error = 'Lost connection to the host.'
        status = error
        notify()
      }
    })
  }

  if (isHost) {
    peer.on('connection', wireConn)
  } else if (hostConn) {
    wireConn(hostConn)
    send(hostConn, { t: 'hello', name: playerName, avatarUid: opts.avatarUid, seat: opts.seat })
  }

  const clearReady = () => {
    seats = seats.map((s) => ({ ...s, ready: false }))
  }

  return {
    roomCode: code,
    isHost,
    localId,
    get seats() {
      return seats
    },
    get state() {
      return view
    },
    get localUuid() {
      return localUuid
    },
    get status() {
      return status
    },
    get error() {
      return error
    },
    get playerCount() {
      return playerCount
    },
    get extraBot() {
      return extraBot
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    setReady: (ready) => {
      if (isHost) {
        seats = seats.map((s) => (s.id === localId ? { ...s, ready } : s))
        syncLobby()
      } else {
        toHost({ t: 'ready', ready })
      }
    },
    setPlayerCount: (n) => {
      if (!isHost || engine) return
      playerCount = clampHitStaySeats(n)
      clearReady()
      syncLobby()
    },
    setExtraBot: (on) => {
      if (!isHost || engine) return
      extraBot = on
      clearReady()
      syncLobby()
    },
    startMatch: (occupants = []) => {
      if (!isHost || engine) return
      const merged: Occupant[] = occupants.map((o) => ({ ...o }))
      for (const s of seats) {
        const uuid = uuidOf(s)
        let seat = s.seat ?? -1
        const byUid = merged.find((o) => hitStayHumanUuid(o.uid, o.seat) === uuid)
        if (byUid) seat = byUid.seat
        if (seat < 0 || seat >= TABLE_SEATS) {
          seat = [0, 1, 2, 3].find((n) => !merged.some((o) => o.seat === n) && !seats.some((x) => x.seat === n)) ?? -1
        }
        if (seat < 0) continue
        const i = merged.findIndex((o) => o.seat === seat)
        const tableName = merged[i]?.name
        const name = (!s.name || s.name === 'You') && tableName ? tableName : s.name
        const occ: Occupant = { seat, name, uid: s.avatarUid, joined: true }
        if (i >= 0) merged[i] = occ
        else merged.push(occ)
        s.seat = seat
      }
      roster = hitStayMpRoster(merged, playerCount)
      begin()
    },
    newMatch: () => {
      if (!isHost || engine?.phase !== 'GAME_OVER') return
      begin()
    },
    submit: (move) => {
      if (!view) return { ok: false, error: 'No match' }
      error = null
      if (isHost && engine) {
        const res = applyMove(engine, localUuid, move, Date.now())
        if (!res.ok) return res
        commit(res.state)
        return { ok: true }
      }
      if (!hostConn?.open) return { ok: false, error: 'Not connected' }
      send(hostConn, { t: 'move', move })
      return { ok: true }
    },
    destroy: () => {
      if (timer != null) clearInterval(timer)
      timer = null
      listeners.clear()
      const open = [...conns.values()]
      conns.clear()
      open.forEach((c) => c.close())
      dropPeer(peer)
    },
  }
}
