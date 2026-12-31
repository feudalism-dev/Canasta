import type { DataConnection, Peer } from './peerLink'
import { COMPUTER_NAMES, type Occupant } from '../core/tableSeating'
import {
  applyCodeMasterMove,
  codeMasterBotShouldAct,
  fillCodeMasterBots,
  resetCodeMasterMatch,
  sanitizeCodeMasterForWire,
} from '../core/codemaster/rules'
import { createCodeMasterDuel } from '../core/codemaster/state'
import type {
  CodeMasterHouse,
  CodeMasterMove,
  CodeMasterState,
  CodeMasterVariant,
} from '../core/codemaster/types'
import { linkToHost, openPeer } from './peerLink'
import { announcePeerLeft, peerLeftName, type PeerLeftMessage } from './peerLeave'

export type CodeMasterLobbySeat = {
  id: string
  name: string
  ready: boolean
  isHost: boolean
  avatarUid?: string
  seat?: number
}

type Wire =
  | { t: 'hello'; id: string; name: string; avatarUid?: string; seat?: number }
  | {
      t: 'lobby'
      seats: CodeMasterLobbySeat[]
      roomCode: string
      variant: CodeMasterVariant
      house: CodeMasterHouse
    }
  | { t: 'ready'; id: string; ready: boolean }
  | { t: 'start'; state: CodeMasterState }
  | { t: 'state'; state: CodeMasterState }
  | { t: 'move'; move: CodeMasterMove }
  | { t: 'info'; message: string }
  | { t: 'variant'; variant: CodeMasterVariant }
  | { t: 'house'; house: CodeMasterHouse }
  | PeerLeftMessage

function roomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 5; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)]
  return s
}

/** Two duel seats from table occupants. An empty chair becomes a computer. */
export function codeMasterMpRoster(occupants: Occupant[]): {
  names: string[]
  computers: boolean[]
  seats: number[]
} {
  const bySeat: (Occupant | undefined)[] = [undefined, undefined, undefined, undefined]
  for (const o of occupants) {
    if (o.seat >= 0 && o.seat < 4 && o.joined !== false) bySeat[o.seat] = o
  }
  const seats: number[] = []
  for (let s = 0; s < 4 && seats.length < 2; s++) {
    const o = bySeat[s]
    if (o && (o.uid || o.name)) seats.push(s)
  }
  for (let s = 0; s < 4 && seats.length < 2; s++) {
    if (!seats.includes(s)) seats.push(s)
  }
  const names: string[] = []
  const computers: boolean[] = []
  let ai = 0
  for (const s of seats) {
    const o = bySeat[s]
    if (o && (o.uid || o.name)) {
      names.push(o.name || `Player ${s + 1}`)
      computers.push(false)
    } else {
      names.push(COMPUTER_NAMES[ai] ?? `Computer ${s + 1}`)
      computers.push(true)
      ai += 1
    }
  }
  return { names, computers, seats }
}

export type CodeMasterPeerSession = {
  roomCode: string
  isHost: boolean
  localId: string
  seats: CodeMasterLobbySeat[]
  state: CodeMasterState | null
  localIndex: number
  status: string
  variant: CodeMasterVariant
  house: CodeMasterHouse
  onChange: (cb: () => void) => () => void
  setReady: (ready: boolean) => void
  setVariant: (v: CodeMasterVariant) => void
  setHouse: (h: CodeMasterHouse) => void
  startMatch: (occupants?: Occupant[]) => void
  submit: (move: CodeMasterMove) => { ok: true } | { ok: false; error: string }
  newMatch: () => void
  abandonedBy: string | null
  leave: () => void
  destroy: () => void
}

export type CodeMasterHostOpts = {
  roomCode?: string
  avatarUid?: string
  seat?: number
  variant?: CodeMasterVariant
  house?: CodeMasterHouse
  allowedAvatarUids?: string[]
}

export async function createCodeMasterPeerHost(
  playerName: string,
  opts?: CodeMasterHostOpts,
): Promise<CodeMasterPeerSession> {
  const code = (opts?.roomCode || roomCode()).toUpperCase()
  const peer = await openPeer(`codemaster-${code}-host`)
  return buildSession(peer, code, true, playerName, undefined, opts)
}

export async function joinCodeMasterPeerRoom(
  code: string,
  playerName: string,
  opts?: { avatarUid?: string; seat?: number },
): Promise<CodeMasterPeerSession> {
  const peer = await openPeer()
  try {
    const conn = await linkToHost(peer, `codemaster-${code.toUpperCase()}-host`)
    return buildSession(peer, code.toUpperCase(), false, playerName, conn, opts)
  } catch (e) {
    try {
      peer.destroy()
    } catch {
      /* ignore */
    }
    throw e
  }
}

function buildSession(
  peer: Peer,
  code: string,
  isHost: boolean,
  playerName: string,
  hostConn: DataConnection | undefined,
  opts?: CodeMasterHostOpts & { avatarUid?: string; seat?: number },
): CodeMasterPeerSession {
  const localId = peer.id
  const localAvatarUid = opts?.avatarUid
  const localSeat = opts?.seat
  let seats: CodeMasterLobbySeat[] = isHost
    ? [
        {
          id: localId,
          name: playerName,
          ready: false,
          isHost: true,
          avatarUid: localAvatarUid,
          seat: localSeat,
        },
      ]
    : []
  let state: CodeMasterState | null = null
  let status = isHost ? `Room ${code}` : 'Joining…'
  let variant: CodeMasterVariant = opts?.variant || 'classic'
  let house: CodeMasterHouse = opts?.house || { allowDuplicates: false }
  let abandonedBy: string | null = null
  let botTimer: ReturnType<typeof setTimeout> | null = null
  const listeners = new Set<() => void>()
  const conns = new Map<string, DataConnection>()
  const allowed = opts?.allowedAvatarUids
    ? new Set(opts.allowedAvatarUids.map((u) => u.toLowerCase()))
    : null
  const notify = () => listeners.forEach((l) => l())
  const send = (conn: DataConnection, msg: Wire) => conn.send(msg)

  const playerIdForSeat = (seat: number | undefined): string | null => {
    if (!state || seat == null || seat < 0) return null
    return state.players.find((p) => p.seat === seat)?.id ?? null
  }

  const localIndexOf = (): number => {
    if (!state) return 0
    if (localSeat != null && localSeat >= 0) {
      const bySeat = state.players.findIndex((p) => p.seat === localSeat)
      if (bySeat >= 0) return bySeat
    }
    const seatName = seats.find((s) => s.id === localId)?.name
    const idx = state.players.findIndex((p) => p.name === seatName)
    return idx >= 0 ? idx : 0
  }

  const viewFor = (viewerId: string | null): CodeMasterState | null => {
    if (!state) return null
    if (!viewerId) return sanitizeCodeMasterForWire(state, '')
    return sanitizeCodeMasterForWire(state, viewerId)
  }

  const publish = (kind: 'start' | 'state') => {
    if (!state || !isHost) return
    for (const [id, conn] of conns) {
      const seat = seats.find((s) => s.id === id)
      const viewer = playerIdForSeat(seat?.seat) ?? state.players.find((p) => p.name === seat?.name)?.id ?? null
      const view = viewFor(viewer)
      if (view) send(conn, { t: kind, state: view })
    }
  }

  const syncLobby = () => {
    if (!isHost) return
    conns.forEach((c) => send(c, { t: 'lobby', seats, roomCode: code, variant, house }))
    notify()
  }

  const scheduleBots = () => {
    if (!isHost || !state) return
    if (botTimer != null) clearTimeout(botTimer)
    const run = () => {
      botTimer = null
      if (!state) return
      if (state.phase === 'roundEnd' && state.players.some((p) => p.isComputer)) {
        const res = applyCodeMasterMove(state, { type: 'nextRound', playerId: state.players[0]!.id })
        if (res.ok) state = res.state
      } else if (codeMasterBotShouldAct(state)) {
        state = fillCodeMasterBots(state, { maxGuesses: 1 })
      } else {
        return
      }
      publish('state')
      notify()
      if (state && (codeMasterBotShouldAct(state) || (state.phase === 'roundEnd' && state.players.some((p) => p.isComputer)))) {
        botTimer = setTimeout(run, 650)
      }
    }
    if (codeMasterBotShouldAct(state) || (state.phase === 'roundEnd' && state.players.some((p) => p.isComputer))) {
      botTimer = setTimeout(run, 650)
    }
  }

  const applyHostMove = (move: CodeMasterMove): { ok: true } | { ok: false; error: string } => {
    if (!state) return { ok: false, error: 'No match' }
    const res = applyCodeMasterMove(state, move)
    if (!res.ok) return res
    state = res.state
    publish('state')
    notify()
    scheduleBots()
    return { ok: true }
  }

  const onMessage = (fromId: string, msg: Wire) => {
    if (msg.t === 'left') {
      abandonedBy = peerLeftName(msg.name)
      if (isHost) conns.forEach((c) => send(c, { t: 'left', name: abandonedBy! }))
      status = `${abandonedBy} has left the game.`
      notify()
      return
    }
    if (msg.t === 'hello' && isHost) {
      if (allowed) {
        const uid = (msg.avatarUid || '').toLowerCase()
        if (!uid || !allowed.has(uid)) {
          const c = conns.get(fromId)
          if (c) send(c, { t: 'info', message: 'Not seated at this Code Master table.' })
          c?.close()
          return
        }
      }
      if (!seats.some((s) => s.id === msg.id)) {
        if (seats.length >= 2) {
          const c = conns.get(fromId)
          if (c) send(c, { t: 'info', message: 'This Code Master match is for two players.' })
          return
        }
        seats = [
          ...seats,
          {
            id: msg.id,
            name: msg.name,
            ready: false,
            isHost: false,
            avatarUid: msg.avatarUid,
            seat: msg.seat,
          },
        ]
      } else {
        seats = seats.map((s) =>
          s.id === msg.id ? { ...s, name: msg.name, avatarUid: msg.avatarUid, seat: msg.seat ?? s.seat } : s,
        )
      }
      syncLobby()
      if (state) {
        const c = conns.get(fromId)
        const seat = seats.find((s) => s.id === fromId)
        const viewer = playerIdForSeat(seat?.seat)
        const view = viewFor(viewer)
        if (c && view) send(c, { t: 'start', state: view })
      }
      return
    }
    if (msg.t === 'lobby') {
      seats = msg.seats
      variant = msg.variant
      house = msg.house
      status = `Room ${msg.roomCode}`
      notify()
      return
    }
    if (msg.t === 'ready' && isHost) {
      seats = seats.map((s) => (s.id === msg.id ? { ...s, ready: msg.ready } : s))
      syncLobby()
      return
    }
    if (msg.t === 'variant' && isHost) {
      variant = msg.variant
      syncLobby()
      return
    }
    if (msg.t === 'house' && isHost) {
      house = msg.house
      syncLobby()
      return
    }
    if (msg.t === 'start' || msg.t === 'state') {
      state = msg.state
      status = 'Match started'
      notify()
      return
    }
    if (msg.t === 'move' && isHost) {
      if (!state) return
      const fromSeat = seats.find((s) => s.id === fromId)
      const playerId = playerIdForSeat(fromSeat?.seat) ?? state.players.find((p) => p.name === fromSeat?.name)?.id
      if (!playerId || msg.move.playerId !== playerId) {
        const c = conns.get(fromId)
        if (c) send(c, { t: 'info', message: 'Not your move.' })
        return
      }
      const res = applyCodeMasterMove(state, msg.move)
      if (!res.ok) {
        const c = conns.get(fromId)
        if (c) send(c, { t: 'info', message: res.error })
        return
      }
      state = res.state
      publish('state')
      notify()
      scheduleBots()
      return
    }
    if (msg.t === 'info') {
      status = msg.message
      notify()
    }
  }

  const wireConn = (conn: DataConnection) => {
    const id = conn.peer
    conns.set(id, conn)
    conn.on('data', (raw) => onMessage(id, raw as Wire))
    conn.on('close', () => {
      conns.delete(id)
      if (isHost) {
        seats = seats.filter((s) => s.id !== id)
        syncLobby()
      }
    })
  }

  if (isHost) {
    peer.on('connection', (conn) => wireConn(conn))
  } else if (hostConn) {
    wireConn(hostConn)
    send(hostConn, {
      t: 'hello',
      id: localId,
      name: playerName,
      avatarUid: localAvatarUid,
      seat: localSeat,
    })
  }

  return {
    roomCode: code,
    isHost,
    localId,
    get seats() {
      return seats
    },
    get state() {
      if (!state) return null
      const id = state.players[localIndexOf()]?.id
      return id ? sanitizeCodeMasterForWire(state, id) : state
    },
    get localIndex() {
      return localIndexOf()
    },
    get status() {
      return status
    },
    get variant() {
      return variant
    },
    get house() {
      return house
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
        const c = [...conns.values()][0]
        if (c) send(c, { t: 'ready', id: localId, ready })
      }
    },
    setVariant: (v) => {
      if (!isHost) return
      variant = v
      syncLobby()
    },
    setHouse: (h) => {
      if (!isHost) return
      house = h
      syncLobby()
    },
    startMatch: (occupants = []) => {
      if (!isHost || state) return
      const merged: Occupant[] = occupants.map((o) => ({ ...o }))
      for (const s of seats) {
        if (s.seat == null || s.seat < 0) continue
        const hit = merged.find((o) => o.seat === s.seat)
        if (hit) {
          hit.name = s.name
          hit.uid = s.avatarUid || hit.uid
          hit.joined = true
        } else {
          merged.push({ seat: s.seat, name: s.name, uid: s.avatarUid, joined: true })
        }
      }
      const roster = codeMasterMpRoster(merged)
      state = createCodeMasterDuel(roster.names, roster.computers, variant, house)
      state = {
        ...state,
        players: state.players.map((p, i) => ({ ...p, seat: roster.seats[i] ?? i })),
      }
      publish('start')
      status = 'Match started'
      notify()
      scheduleBots()
    },
    submit: (move) => {
      if (!state) return { ok: false, error: 'No match' }
      const mine = state.players[localIndexOf()]
      const owned = { ...move, playerId: mine?.id ?? move.playerId }
      if (isHost) return applyHostMove(owned)
      const c = [...conns.values()][0]
      if (!c) return { ok: false, error: 'Not connected' }
      send(c, { t: 'move', move: owned })
      return { ok: true }
    },
    newMatch: () => {
      if (!isHost || !state) return
      state = resetCodeMasterMatch(state)
      publish('start')
      notify()
      scheduleBots()
    },
    get abandonedBy() {
      return abandonedBy
    },
    leave: () => {
      announcePeerLeft({
        name: playerName || 'A player',
        isHost,
        alreadyLeft: Boolean(abandonedBy),
        broadcast: (msg) => conns.forEach((c) => send(c, msg)),
        sendHost: (msg) => {
          const c = [...conns.values()][0]
          if (c) send(c, msg)
        },
        destroy: () => {
          if (botTimer != null) clearTimeout(botTimer)
          conns.forEach((c) => c.close())
          conns.clear()
          try {
            peer.destroy()
          } catch {
            /* ignore */
          }
          listeners.clear()
        },
      })
    },
    destroy: () => {
      if (botTimer != null) clearTimeout(botTimer)
      conns.forEach((c) => c.close())
      conns.clear()
      try {
        peer.destroy()
      } catch {
        /* ignore */
      }
      listeners.clear()
    },
  }
}
