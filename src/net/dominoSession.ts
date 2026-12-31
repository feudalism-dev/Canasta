import type { DataConnection, Peer } from './peerLink'
import { dominoBotMove } from '../core/dominoes/bot'
import { applyDominoMove, createDominoes, projectDominoes } from '../core/dominoes/engine'
import { clampDominoBots, dominoId, dominoRoster, type DominoSeat } from '../core/dominoes/roster'
import type { DominoConfig, DominoMove, DominoState } from '../core/dominoes/types'
import { DOMINO_MAX_PLAYERS, normalizeDominoConfig } from '../core/dominoes/variants'
import { COMPUTER_NAMES, type Occupant } from '../core/tableSeating'
import { linkToHost, openPeer } from './peerLink'
import { announcePeerLeft, peerLeftName, type PeerLeftMessage } from './peerLeave'

export type DominoController = {
  state: DominoState | null
  localId: string
  error: string | null
  submit: (move: DominoMove) => void
  newMatch?: () => void
  onChange: (cb: () => void) => () => void
  destroy: () => void
}

/** Bot pacing: slow enough to see each tile land. */
const DELAY: Record<DominoMove['t'], number> = { play: 1500, draw: 800, pass: 1200, next: 0 }

/** How long a dropped player keeps their seat before a bot plays for them. */
export const AWAY_MS = 45000

function runner(get: () => DominoState | null, set: (s: DominoState) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null
  const clear = () => {
    if (timer != null) clearTimeout(timer)
    timer = null
  }
  const kick = () => {
    clear()
    const s = get()
    if (!s || s.phase !== 'play' || !s.players[s.current]!.isBot) return
    const move = dominoBotMove(s)
    timer = setTimeout(() => {
      timer = null
      if (get() !== s) return
      const res = applyDominoMove(s, move)
      if (res.ok) set(res.state)
    }, DELAY[move.t])
  }
  return { kick, clear }
}

export function startDominoSolo(name: string, players: number, config: DominoConfig): DominoController {
  const n = Math.max(2, Math.min(DOMINO_MAX_PLAYERS, Math.floor(players) || 2))
  const roster: DominoSeat[] = [
    { id: 'you', name: name || 'You', seat: 0, isBot: false },
    ...COMPUTER_NAMES.slice(0, n - 1).map((bot, i) => ({ id: `bot-${i + 1}`, name: bot, seat: i + 1, isBot: true })),
  ]
  let state = createDominoes(roster, config)
  let error: string | null = null
  const listeners = new Set<() => void>()
  const commit = (s: DominoState) => {
    state = s
    error = null
    listeners.forEach((l) => l())
    run.kick()
  }
  const run = runner(() => state, commit)
  run.kick()
  return {
    get state() {
      return state
    },
    localId: 'you',
    get error() {
      return error
    },
    submit: (move) => {
      if (move.t !== 'next' && state.players[state.current]!.id !== 'you') return
      const res = applyDominoMove(state, move)
      if (res.ok) return commit(res.state)
      error = res.error
      listeners.forEach((l) => l())
    },
    newMatch: () => commit(createDominoes(roster, config)),
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    destroy: () => {
      run.clear()
      listeners.clear()
    },
  }
}

export type DominoLobbySeat = {
  id: string
  name: string
  ready: boolean
  isHost: boolean
  avatarUid?: string
  seat?: number
}

type Wire =
  | { t: 'hello'; name: string; avatarUid?: string; seat?: number }
  | { t: 'lobby'; seats: DominoLobbySeat[]; config: DominoConfig; bots: number }
  | { t: 'ready'; ready: boolean }
  | { t: 'state'; state: DominoState; you: string }
  | { t: 'move'; move: DominoMove }
  | { t: 'info'; message: string }
  | PeerLeftMessage

export type DominoPeerSession = DominoController & {
  roomCode: string
  isHost: boolean
  seats: DominoLobbySeat[]
  config: DominoConfig
  bots: number
  setReady: (ready: boolean) => void
  configure: (config: DominoConfig, bots: number) => void
  startMatch: (occupants: Occupant[]) => void
  abandonedBy: string | null
  leave: () => void
}

type Opts = { avatarUid?: string; seat?: number; config?: DominoConfig; bots?: number }

function drop(peer: Peer) {
  try {
    peer.destroy()
  } catch {
    /* ignore */
  }
}

export async function createDominoHost(code: string, name: string, opts: Opts): Promise<DominoPeerSession> {
  const room = code.toUpperCase()
  const peer = await openPeer(`dominoes-${room}-host`)
  return buildDominoSession(peer, room, true, name, undefined, opts)
}

export async function joinDominoRoom(code: string, name: string, opts: Opts): Promise<DominoPeerSession> {
  const room = code.toUpperCase()
  const peer = await openPeer()
  try {
    const conn = await linkToHost(peer, `dominoes-${room}-host`)
    return buildDominoSession(peer, room, false, name, conn, opts)
  } catch (e) {
    drop(peer)
    throw e
  }
}

const idOf = (s: { avatarUid?: string; seat?: number }) => dominoId(s.avatarUid, s.seat ?? 0)

export function buildDominoSession(
  peer: Peer,
  code: string,
  isHost: boolean,
  name: string,
  hostConn: DataConnection | undefined,
  opts: Opts,
): DominoPeerSession {
  let seats: DominoLobbySeat[] = isHost
    ? [{ id: peer.id, name, ready: false, isHost: true, avatarUid: opts.avatarUid, seat: opts.seat }]
    : []
  let state: DominoState | null = null
  let localId = idOf(opts)
  let error: string | null = null
  let abandonedBy: string | null = null
  let config = normalizeDominoConfig(opts.config)
  let bots = clampDominoBots(opts.bots ?? 0)
  let roster: DominoSeat[] = []
  const listeners = new Set<() => void>()
  const conns = new Map<string, DataConnection>()
  const away = new Map<string, ReturnType<typeof setTimeout>>()
  const notify = () => listeners.forEach((l) => l())
  const send = (c: DataConnection | undefined, m: Wire) => {
    if (c?.open) c.send(m)
  }
  const syncLobby = () => {
    conns.forEach((c) => send(c, { t: 'lobby', seats, config, bots }))
    notify()
  }
  const sendState = (id: string, c: DataConnection) => {
    const seat = seats.find((s) => s.id === id)
    if (state && seat) send(c, { t: 'state', state: projectDominoes(state, idOf(seat)), you: idOf(seat) })
  }
  const commit = (next: DominoState) => {
    state = next
    error = null
    conns.forEach((c, id) => sendState(id, c))
    notify()
    run.kick()
  }
  const run = runner(() => state, commit)

  /** Hand a seat to a bot, or back to the player who returned. */
  const setBot = (id: string, isBot: boolean) => {
    if (!state?.players.some((p) => p.id === id && p.isBot !== isBot)) return
    commit({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, isBot } : p)) })
  }

  const act = (who: string, move: DominoMove): string | null => {
    if (!state) return 'No match.'
    if (!move) return 'Unknown move.'
    if (move.t === 'next') {
      // Two people can press the button at once. The second press has nothing left to do.
      if (state.phase === 'play') return null
      if (!state.players.some((p) => p.id === who)) return 'You are not in this match.'
    } else if (state.players[state.current]!.id !== who) return 'It isn’t your turn.'
    const res = applyDominoMove(state, move)
    if (!res.ok) return res.error
    commit(res.state)
    return null
  }

  const onMessage = (from: string, msg: Wire) => {
    if (!msg || typeof msg !== 'object') return
    if (msg.t === 'left') {
      abandonedBy = peerLeftName(msg.name)
      if (isHost) conns.forEach((c) => send(c, { t: 'left', name: abandonedBy! }))
      error = `${abandonedBy} has left the game.`
      notify()
      return
    }
    if (isHost) {
      const conn = conns.get(from)
      if (!conn) return
      if (msg.t === 'hello') {
        const incoming: DominoLobbySeat = {
          id: from,
          name: String(msg.name || 'Player').slice(0, 40),
          ready: false,
          isHost: false,
          avatarUid: msg.avatarUid,
          seat: msg.seat,
        }
        const key = idOf(incoming)
        if (key === localId) return send(conn, { t: 'info', message: 'That player is already hosting.' })
        const stale = seats.find((s) => idOf(s) === key && s.id !== from)
        if (stale) {
          const old = conns.get(stale.id)
          conns.delete(stale.id)
          old?.close()
        }
        const others = seats.filter((s) => s.id !== from && s.id !== stale?.id)
        if (others.length >= DOMINO_MAX_PLAYERS) return send(conn, { t: 'info', message: 'Room full (max 4).' })
        seats = [...others, incoming]
        clearTimeout(away.get(key))
        away.delete(key)
        syncLobby()
        sendState(from, conn)
        setBot(key, false)
        return
      }
      const seat = seats.find((s) => s.id === from)
      if (!seat) return
      if (msg.t === 'ready') {
        seats = seats.map((s) => (s.id === from ? { ...s, ready: Boolean(msg.ready) } : s))
        syncLobby()
      } else if (msg.t === 'move') {
        const err = act(idOf(seat), msg.move)
        if (err) send(conn, { t: 'info', message: err })
      }
      return
    }
    if (msg.t === 'lobby') {
      seats = msg.seats
      config = normalizeDominoConfig(msg.config)
      bots = clampDominoBots(msg.bots)
    } else if (msg.t === 'state') {
      state = msg.state
      localId = msg.you
      error = null
    } else if (msg.t === 'info') {
      error = msg.message
    }
    notify()
  }

  const wire = (conn: DataConnection) => {
    const id = conn.peer
    conns.set(id, conn)
    conn.on('data', (raw) => onMessage(id, raw as Wire))
    conn.on('close', () => {
      if (conns.get(id) !== conn) return
      conns.delete(id)
      if (abandonedBy) return
      if (isHost) {
        const gone = seats.find((s) => s.id === id)
        seats = seats.filter((s) => s.id !== id)
        if (gone && state) {
          const key = idOf(gone)
          clearTimeout(away.get(key))
          away.set(
            key,
            setTimeout(() => {
              away.delete(key)
              setBot(key, true)
            }, AWAY_MS),
          )
        }
        syncLobby()
      } else {
        error = 'Lost connection to the host.'
        notify()
      }
    })
  }

  if (isHost) peer.on('connection', wire)
  else if (hostConn) {
    wire(hostConn)
    send(hostConn, { t: 'hello', name, avatarUid: opts.avatarUid, seat: opts.seat })
  }

  return {
    roomCode: code,
    isHost,
    get seats() {
      return seats
    },
    get state() {
      return state
    },
    get localId() {
      return localId
    },
    get error() {
      return error
    },
    get config() {
      return config
    },
    get bots() {
      return bots
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    setReady: (ready) => {
      if (!isHost) return send(hostConn, { t: 'ready', ready })
      seats = seats.map((s) => (s.id === peer.id ? { ...s, ready } : s))
      syncLobby()
    },
    configure: (next, n) => {
      if (!isHost || state) return
      config = normalizeDominoConfig(next)
      bots = clampDominoBots(n)
      seats = seats.map((s) => ({ ...s, ready: false }))
      syncLobby()
    },
    startMatch: (occupants) => {
      if (!isHost || state) return
      const merged = occupants.map((o) => ({ ...o }))
      for (const s of seats) {
        const i = merged.findIndex((o) => dominoId(o.uid, o.seat) === idOf(s) || o.seat === s.seat)
        const seat = i >= 0 ? merged[i]!.seat : (s.seat ?? 0)
        const tableName = merged[i]?.name
        const occ: Occupant = {
          seat,
          name: (!s.name || s.name === 'You') && tableName ? tableName : s.name,
          uid: s.avatarUid,
          joined: true,
        }
        if (i >= 0) merged[i] = occ
        else merged.push(occ)
      }
      roster = dominoRoster(merged, bots)
      commit(createDominoes(roster, config))
    },
    newMatch: isHost
      ? () => {
          if (state?.phase !== 'over') return
          // Anyone a bot was covering for stays covered until they come back.
          const covered = new Set(state.players.filter((p) => p.isBot).map((p) => p.id))
          commit(createDominoes(roster.map((r) => ({ ...r, isBot: r.isBot || covered.has(r.id) })), config))
        }
      : undefined,
    submit: (move) => {
      error = null
      if (isHost) {
        const err = act(localId, move)
        if (err) {
          error = err
          notify()
        }
        return
      }
      if (!hostConn?.open) {
        error = 'Not connected.'
        notify()
        return
      }
      send(hostConn, { t: 'move', move })
    },
    get abandonedBy() {
      return abandonedBy
    },
    leave: () => {
      announcePeerLeft({
        name: name || 'A player',
        isHost,
        alreadyLeft: Boolean(abandonedBy),
        broadcast: (msg) => conns.forEach((c) => send(c, msg)),
        sendHost: (msg) => send(hostConn, msg),
        destroy: () => {
          run.clear()
          away.forEach((t) => clearTimeout(t))
          away.clear()
          listeners.clear()
          const open = [...conns.values()]
          conns.clear()
          open.forEach((c) => c.close())
          drop(peer)
        },
      })
    },
    destroy: () => {
      run.clear()
      away.forEach((t) => clearTimeout(t))
      away.clear()
      listeners.clear()
      const open = [...conns.values()]
      conns.clear()
      open.forEach((c) => c.close())
      drop(peer)
    },
  }
}
