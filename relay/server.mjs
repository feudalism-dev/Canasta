/**
 * Parlor relay: passes multiplayer messages between a host's HUD and its guests.
 * It never reads game data and stores nothing on disk. The host's HUD still runs the rules.
 *
 * Every numbered frame is kept until the other side confirms it, so a short network drop
 * can resume without losing or repeating a move.
 */
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'

const ID = /^[A-Za-z0-9_-]{3,80}$/

const DEFAULTS = {
  /** Allowed page origins, or null to allow any. */
  origins: null,
  graceMs: 30000,
  beatMs: 20000,
  maxSessions: 1000,
  maxPerIp: 40,
  maxLinks: 16,
  maxFrame: 1024 * 1024,
  maxQueued: 8 * 1024 * 1024,
  /** Messages allowed per ten seconds from one player. */
  maxRate: 600,
}

export function createRelay(options = {}) {
  const cfg = { ...DEFAULTS, ...options }
  const sessions = new Map()
  const perIp = new Map()

  const http = createServer((req, res) => {
    const ok = req.method === 'GET' && req.url === '/parlor/health'
    res.writeHead(ok ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(ok ? { ok: true, players: sessions.size } : { ok: false }))
  })

  const wss = new WebSocketServer({ noServer: true, maxPayload: cfg.maxFrame })

  const ipOf = (req) => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '')

  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {})
    const refuse = (status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
    if ((req.url || '').split('?')[0] !== '/parlor/relay') return refuse('404 Not Found')
    if (cfg.origins && !cfg.origins.includes(req.headers.origin)) return refuse('403 Forbidden')
    if ((perIp.get(ipOf(req)) || 0) >= cfg.maxPerIp) return refuse('429 Too Many Requests')
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  const raw = (ws, frame) => {
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(frame))
  }

  /** Send a numbered frame, holding it until the player confirms it. */
  const push = (s, frame) => {
    if (s.ended) return
    const text = JSON.stringify({ ...frame, n: ++s.sent })
    s.queue.push({ n: s.sent, text })
    s.queued += text.length
    if (s.queued > cfg.maxQueued) return end(s)
    if (s.ws && s.ws.readyState === s.ws.OPEN) s.ws.send(text)
  }

  const confirm = (s, n) => {
    while (s.queue.length && s.queue[0].n <= n) s.queued -= s.queue.shift().text.length
  }

  const unlink = (s, other) => {
    if (!s.links.delete(other.id)) return
    other.links.delete(s.id)
    push(other, { t: 'unlink', from: s.id })
  }

  function end(s) {
    if (s.ended) return
    s.ended = true
    clearTimeout(s.timer)
    if (sessions.get(s.id) === s) sessions.delete(s.id)
    for (const other of [...s.links.values()]) unlink(s, other)
    s.ws?.close(1000)
  }

  const attach = (s, ws) => {
    clearTimeout(s.timer)
    const old = s.ws
    s.ws = ws
    ws.session = s
    if (old && old !== ws) {
      old.session = null
      old.terminate()
    }
  }

  const start = (ws, m) => {
    if (typeof m.id !== 'string' || !ID.test(m.id)) return raw(ws, { t: 'refused', why: 'bad' })
    const held = sessions.get(m.id)
    if (m.t === 'resume') {
      if (!held || held.key !== m.key) return raw(ws, { t: 'refused', why: 'gone' })
      attach(held, ws)
      confirm(held, Number(m.got) || 0)
      raw(ws, { t: 'resumed', got: held.got })
      for (const f of held.queue) ws.send(f.text)
      return
    }
    // A page that reloaded without saying goodbye may take its own name back.
    if (held?.ws) return raw(ws, { t: 'refused', why: 'taken' })
    if (held) end(held)
    if (sessions.size >= cfg.maxSessions) return raw(ws, { t: 'refused', why: 'full' })
    const s = {
      id: m.id,
      key: randomBytes(18).toString('base64url'),
      ws: null,
      links: new Map(),
      queue: [],
      queued: 0,
      sent: 0,
      got: 0,
      timer: null,
      ended: false,
    }
    sessions.set(s.id, s)
    attach(s, ws)
    raw(ws, { t: 'opened', key: s.key })
  }

  const handle = (s, m) => {
    if (m.t === 'link') {
      const host = sessions.get(m.to)
      if (!host || host === s || !host.ws) return push(s, { t: 'no-host', from: m.to })
      if (host.links.size >= cfg.maxLinks) return push(s, { t: 'no-host', from: m.to })
      if (s.links.has(host.id)) unlink(s, host)
      s.links.set(host.id, host)
      host.links.set(s.id, s)
      push(host, { t: 'linked', from: s.id })
      push(s, { t: 'link-ok', from: host.id })
    } else if (m.t === 'msg') {
      const other = s.links.get(m.to)
      if (other) push(other, { t: 'msg', from: s.id, d: m.d })
    } else if (m.t === 'unlink') {
      const other = s.links.get(m.to)
      if (other) unlink(s, other)
    }
  }

  wss.on('connection', (ws, req) => {
    const ip = ipOf(req)
    perIp.set(ip, (perIp.get(ip) || 0) + 1)
    ws.session = null
    ws.alive = true
    let count = 0
    let since = Date.now()
    const hello = setTimeout(() => {
      if (!ws.session) ws.terminate()
    }, 10000)

    ws.on('error', () => {})
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('message', (data) => {
      const now = Date.now()
      if (now - since > 10000) {
        since = now
        count = 0
      }
      if (++count > cfg.maxRate) return ws.terminate()
      let m
      try {
        m = JSON.parse(String(data))
      } catch {
        return ws.terminate()
      }
      if (!m || typeof m !== 'object') return ws.terminate()
      const s = ws.session
      if (!s) {
        if (m.t === 'open' || m.t === 'resume') start(ws, m)
        return
      }
      if (m.t === 'ack') return confirm(s, Number(m.n) || 0)
      if (m.t === 'bye') return end(s)
      if (!Number.isInteger(m.n)) return
      if (m.n === s.got + 1) {
        s.got = m.n
        handle(s, m)
      }
      raw(ws, { t: 'ack', n: s.got })
    })
    ws.on('close', (code) => {
      clearTimeout(hello)
      const left = (perIp.get(ip) || 1) - 1
      if (left > 0) perIp.set(ip, left)
      else perIp.delete(ip)
      const s = ws.session
      if (!s || s.ws !== ws) return
      s.ws = null
      if (code === 1000) return end(s)
      s.timer = setTimeout(() => end(s), cfg.graceMs)
    })
  })

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate()
        continue
      }
      ws.alive = false
      ws.ping()
      // Browsers can't see pings, so send something the page can use to spot a dead connection.
      raw(ws, { t: 'beat' })
    }
  }, cfg.beatMs)

  return {
    http,
    sessions,
    listen: (port = 0, host) => new Promise((resolve) => http.listen(port, host, () => resolve(http.address().port))),
    /** Cut every connection without a goodbye, as a network drop would. */
    dropAll: () => wss.clients.forEach((ws) => ws.terminate()),
    close: () => {
      clearInterval(beat)
      for (const s of [...sessions.values()]) {
        s.ended = true
        clearTimeout(s.timer)
      }
      sessions.clear()
      wss.clients.forEach((ws) => ws.terminate())
      return new Promise((resolve) => http.close(() => resolve()))
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origins = (process.env.ALLOWED_ORIGINS || 'https://feudalism-dev.github.io')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
  const relay = createRelay({ origins })
  const port = await relay.listen(Number(process.env.PORT) || 3020)
  console.log(`Parlor relay on ${port} for ${origins.join(', ')}`)
  const stop = () => {
    void relay.close().then(() => process.exit(0))
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
