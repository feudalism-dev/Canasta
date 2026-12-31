import type { DataConnection, Peer } from './peerLink'
import {
  applyGreedyMove,
  createGreedy,
  GREEDY_MAX_PLAYERS,
  greedyBotMove,
  normalizeGreedyConfig,
  type GreedyConfig,
  type GreedyMove,
  type GreedyState,
} from '../core/greedy/engine'
import { clampGreedyBots, greedyId, greedyRoster, type GreedySeat } from '../core/greedy/roster'
import { COMPUTER_NAMES, type Occupant } from '../core/tableSeating'
import { linkToHost, openPeer } from './peerLink'
import { announcePeerLeft, peerLeftName, type PeerLeftMessage } from './peerLeave'

export type GreedyController = {
  state: GreedyState | null
  localId: string
  error: string | null
  submit: (move: GreedyMove) => void
  newMatch?: () => void
  onChange: (cb: () => void) => () => void
  destroy: () => void
}

const BUST_MS = 2400

/** Bot pacing: slow enough for everyone to read the roll, the pick and how the last player scored. */
function botDelay(s: GreedyState, move: GreedyMove): number {
  if (s.phase === 'bust') return BUST_MS
  if (s.phase === 'ready') {
    const last = s.turns[s.turns.length - 1]
    return last?.result === 'bank' ? Math.min(5000, 2600 + last.steps.length * 400) : 1300
  }
  if (move.t !== 'pick' && move.t !== 'wild') return 1600
  if (s.dice.some((d) => d.picked)) return 450
  const six = s.dice.every((d) => !d.kept)
  return six && s.steps.length > 0 ? 2000 : 900
}

/** Drives bots and clears busts on the authoritative side. */
function runner(get: () => GreedyState | null, set: (s: GreedyState) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null
  const clear = () => {
    if (timer != null) clearTimeout(timer)
    timer = null
  }
  const kick = () => {
    clear()
    const s = get()
    if (!s || s.phase === 'over') return
    const bot = s.players[s.current]!.isBot
    if (!bot && s.phase !== 'bust') return
    const move = greedyBotMove(s)
    const wait = botDelay(s, move)
    timer = setTimeout(() => {
      timer = null
      const cur = get()
      if (!cur || cur !== s) return
      const res = applyGreedyMove(cur, greedyBotMove(cur))
      if (res.ok) set(res.state)
    }, wait)
  }
  return { kick, clear }
}

export function startGreedySolo(name: string, players: number, config: GreedyConfig): GreedyController {
  const n = Math.max(2, Math.min(GREEDY_MAX_PLAYERS, Math.floor(players) || 2))
  const roster: GreedySeat[] = [
    { id: 'you', name: name || 'You', seat: 0, isBot: false },
    ...COMPUTER_NAMES.slice(0, n - 1).map((bot, i) => ({ id: `bot-${i + 1}`, name: bot, seat: i + 1, isBot: true })),
  ]
  let state = createGreedy(roster, config)
  let error: string | null = null
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((l) => l())
  const run = runner(
    () => state,
    (s) => {
      state = s
      error = null
      notify()
      run.kick()
    },
  )
  return {
    get state() {
      return state
    },
    localId: 'you',
    get error() {
      return error
    },
    submit: (move) => {
      if (state.players[state.current]!.id !== 'you') return
      const res = applyGreedyMove(state, move)
      if (!res.ok) {
        error = res.error
        notify()
        return
      }
      error = null
      state = res.state
      notify()
      run.kick()
    },
    newMatch: () => {
      state = createGreedy(roster, config)
      error = null
      run.clear()
      notify()
    },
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

export type GreedyLobbySeat = {
  id: string
  name: string
  ready: boolean
  isHost: boolean
  avatarUid?: string
  seat?: number
}

type Wire =
  | { t: 'hello'; name: string; avatarUid?: string; seat?: number }
  | { t: 'lobby'; seats: GreedyLobbySeat[]; config: GreedyConfig; bots: number }
  | { t: 'ready'; ready: boolean }
  | { t: 'state'; state: GreedyState; you: string }
  | { t: 'move'; move: GreedyMove }
  | { t: 'info'; message: string }
  | PeerLeftMessage

export type GreedyPeerSession = GreedyController & {
  roomCode: string
  isHost: boolean
  seats: GreedyLobbySeat[]
  config: GreedyConfig
  bots: number
  setReady: (ready: boolean) => void
  configure: (config: GreedyConfig, bots: number) => void
  startMatch: (occupants: Occupant[]) => void
  abandonedBy: string | null
  leave: () => void
}

type Opts = { avatarUid?: string; seat?: number; config?: GreedyConfig; bots?: number }

function drop(peer: Peer) {
  try {
    peer.destroy()
  } catch {
    /* ignore */
  }
}

export async function createGreedyHost(code: string, name: string, opts: Opts): Promise<GreedyPeerSession> {
  const room = code.toUpperCase()
  const peer = await openPeer(`greedy-${room}-host`)
  return buildGreedySession(peer, room, true, name, undefined, opts)
}

export async function joinGreedyRoom(code: string, name: string, opts: Opts): Promise<GreedyPeerSession> {
  const room = code.toUpperCase()
  const peer = await openPeer()
  try {
    const conn = await linkToHost(peer, `greedy-${room}-host`)
    return buildGreedySession(peer, room, false, name, conn, opts)
  } catch (e) {
    drop(peer)
    throw e
  }
}

const idOf = (s: { avatarUid?: string; seat?: number }) => greedyId(s.avatarUid, s.seat ?? 0)

export function buildGreedySession(
  peer: Peer,
  code: string,
  isHost: boolean,
  name: string,
  hostConn: DataConnection | undefined,
  opts: Opts,
): GreedyPeerSession {
  let seats: GreedyLobbySeat[] = isHost
    ? [{ id: peer.id, name, ready: false, isHost: true, avatarUid: opts.avatarUid, seat: opts.seat }]
    : []
  let state: GreedyState | null = null
  let localId = idOf(opts)
  let error: string | null = null
  let abandonedBy: string | null = null
  let config = normalizeGreedyConfig(opts.config)
  let bots = clampGreedyBots(opts.bots ?? 0)
  let roster: GreedySeat[] = []
  const listeners = new Set<() => void>()
  const conns = new Map<string, DataConnection>()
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
    if (state && seat) send(c, { t: 'state', state, you: idOf(seat) })
  }
  const commit = (next: GreedyState) => {
    state = next
    error = null
    conns.forEach((c, id) => sendState(id, c))
    notify()
    run.kick()
  }
  const run = runner(() => state, commit)

  const act = (who: string, move: GreedyMove): string | null => {
    if (!state) return 'No match.'
    if (state.players[state.current]!.id !== who) return 'Not your turn.'
    if (!move || move.t === 'next') return 'Unknown move.'
    const res = applyGreedyMove(state, move)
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
        const incoming: GreedyLobbySeat = {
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
        if (others.length >= GREEDY_MAX_PLAYERS) return send(conn, { t: 'info', message: 'Room full (max 4).' })
        seats = [...others, incoming]
        syncLobby()
        sendState(from, conn)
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
      config = normalizeGreedyConfig(msg.config)
      bots = clampGreedyBots(msg.bots)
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
        seats = seats.filter((s) => s.id !== id)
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
      config = normalizeGreedyConfig(next)
      bots = clampGreedyBots(n)
      seats = seats.map((s) => ({ ...s, ready: false }))
      syncLobby()
    },
    startMatch: (occupants) => {
      if (!isHost || state) return
      const merged = occupants.map((o) => ({ ...o }))
      for (const s of seats) {
        const i = merged.findIndex((o) => greedyId(o.uid, o.seat) === idOf(s) || o.seat === s.seat)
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
      roster = greedyRoster(merged, bots)
      commit(createGreedy(roster, config))
    },
    newMatch: isHost
      ? () => {
          if (state?.phase === 'over') commit(createGreedy(roster, config))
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
      listeners.clear()
      const open = [...conns.values()]
      conns.clear()
      open.forEach((c) => c.close())
      drop(peer)
    },
  }
}
