import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRelay, type Relay, type RelayOptions } from '../../relay/server.mjs'
import { directNet } from './fakeDirect'
import {
  canRetryLink,
  dropPeer,
  linkToHost,
  onHostLost,
  openPeer,
  PeerLinkError,
  type DataConnection,
  type Peer,
} from './peerLink'

vi.mock('peerjs', () => import('./fakeDirect'))

let relay: Relay
let port = 0
const peers: Peer[] = []

const boot = async (options?: RelayOptions, at = 0) => {
  relay = createRelay(options)
  port = await relay.listen(at)
  vi.stubEnv('VITE_RELAY_URL', `ws://localhost:${port}/parlor/relay`)
}
const open = async (id?: string) => {
  const p = await openPeer(id)
  peers.push(p)
  return p
}
const codeOf = (p: Promise<unknown>) => p.then(() => 'ok', (e: PeerLinkError) => e.code)
const until = (check: () => void) => vi.waitFor(check, { timeout: 12000, interval: 10 })

async function pair() {
  const host = await open('greedy-ABCD-host')
  const atHost: DataConnection[] = []
  const heard: unknown[] = []
  host.on('connection', (c) => {
    atHost.push(c)
    c.on('data', (d) => heard.push(d))
  })
  const guest = await open()
  const conn = await linkToHost(guest, 'greedy-ABCD-host')
  const got: unknown[] = []
  conn.on('data', (d) => got.push(d))
  await until(() => expect(atHost).toHaveLength(1))
  return { host, guest, conn, atHost, heard, got }
}

beforeEach(async () => {
  directNet.dials = 0
  directNet.walled = false
  await boot()
})
afterEach(async () => {
  peers.splice(0).forEach(dropPeer)
  await relay.close()
  vi.unstubAllEnvs()
})

describe('relay links', () => {
  it('passes messages both ways in order', async () => {
    const { conn, atHost, heard, got } = await pair()
    for (let i = 0; i < 50; i++) {
      conn.send({ i })
      atHost[0]!.send({ i })
    }
    const want = Array.from({ length: 50 }, (_, i) => ({ i }))
    await until(() => expect(heard).toEqual(want))
    await until(() => expect(got).toEqual(want))
    // Trying a direct link is what sets off a firewall prompt.
    expect(directNet.dials).toBe(0)
  })

  it('keeps guests apart', async () => {
    const { atHost, got } = await pair()
    const other = await open()
    const conn = await linkToHost(other, 'greedy-ABCD-host')
    const seen: unknown[] = []
    conn.on('data', (d) => seen.push(d))
    await until(() => expect(atHost).toHaveLength(2))
    atHost[0]!.send('first')
    atHost[1]!.send('second')
    await until(() => expect(seen).toEqual(['second']))
    await until(() => expect(got).toEqual(['first']))
  })

  it('carries on after a network drop without losing or repeating anything', async () => {
    const { conn, atHost, heard, got } = await pair()
    const lost = vi.fn()
    const off = onHostLost(lost)
    for (let round = 0; round < 3; round++) {
      conn.send(`before ${round}`)
      relay.dropAll()
      conn.send(`during ${round}`)
      atHost[0]!.send(`state ${round}`)
      await until(() => expect(got).toHaveLength(round + 1))
      await until(() => expect(heard).toHaveLength((round + 1) * 2))
    }
    expect(heard).toEqual([0, 1, 2].flatMap((r) => [`before ${r}`, `during ${r}`]))
    expect(got).toEqual(['state 0', 'state 1', 'state 2'])
    expect(lost).not.toHaveBeenCalled()
    off()
  })

  it('says why a link failed', async () => {
    const guest = await open()
    expect(await codeOf(linkToHost(guest, 'greedy-NONE-host'))).toBe('no-host')
    await open('greedy-ABCD-host')
    await expect(openPeer('greedy-ABCD-host')).rejects.toThrow('still closing')
    vi.stubGlobal('WebSocket', undefined)
    expect(await codeOf(openPeer())).toBe('unsupported')
    vi.unstubAllGlobals()
    expect(canRetryLink(new PeerLinkError('no-host'))).toBe(true)
    expect(canRetryLink(new PeerLinkError('unsupported'))).toBe(false)
  })

  it('reports a lost host, but not when the guest leaves', async () => {
    const lost = vi.fn()
    const off = onHostLost(lost)
    const a = await pair()
    dropPeer(a.guest)
    await until(() => expect(a.atHost[0]!.open).toBe(false))
    expect(lost).not.toHaveBeenCalled()
    const again = await open()
    await linkToHost(again, 'greedy-ABCD-host')
    dropPeer(a.host)
    await until(() => expect(lost).toHaveBeenCalledTimes(1))
    // The name is free again straight away.
    await open('greedy-ABCD-host')
    off()
  })

  it('reopens the room when the relay restarts', async () => {
    const { host, conn } = await pair()
    const at = port
    await relay.close()
    await boot(undefined, at)
    await until(() => expect(conn.open).toBe(false))
    await until(() => expect(relay.sessions.has(host.id)).toBe(true))
    const guest = await open()
    expect((await linkToHost(guest, host.id)).open).toBe(true)
  })

  it('turns away other websites and floods', async () => {
    await relay.close()
    await boot({ origins: ['https://feudalism-dev.github.io'] })
    const { default: WebSocketClient } = await import('ws')
    const tryFrom = (origin?: string) =>
      new Promise((resolve) => {
        const ws = new WebSocketClient(`ws://localhost:${port}/parlor/relay`, { origin })
        ws.on('open', () => {
          ws.close()
          resolve('open')
        })
        ws.on('error', () => resolve('refused'))
      })
    expect(await tryFrom('https://elsewhere.example')).toBe('refused')
    expect(await tryFrom()).toBe('refused')
    expect(await tryFrom('https://feudalism-dev.github.io')).toBe('open')

    await relay.close()
    await boot({ maxRate: 20, graceMs: 50 })
    const { atHost, conn } = await pair()
    for (let i = 0; i < 40; i++) conn.send(i)
    await until(() => expect(atHost[0]!.open).toBe(false))
  })

  it('falls back to a direct link when the relay is down', { timeout: 30000 }, async () => {
    await relay.close()
    const { conn, atHost, heard, got } = await pair()
    expect(directNet.dials).toBe(1)
    conn.send('move')
    atHost[0]!.send('state')
    await until(() => expect(heard).toEqual(['move']))
    await until(() => expect(got).toEqual(['state']))
    directNet.walled = true
    const guest = await open()
    expect(await codeOf(linkToHost(guest, 'greedy-ABCD-host'))).toBe('blocked')
    expect(canRetryLink(new PeerLinkError('blocked'))).toBe(false)
  })

  it('lets a direct guest and a relay guest share a room, and picks the relay up when it returns', { timeout: 30000 }, async () => {
    const at = port
    await relay.close()
    const { atHost } = await pair()
    await boot(undefined, at)
    await until(() => expect(relay.sessions.has('greedy-ABCD-host')).toBe(true))
    const second = await open()
    await linkToHost(second, 'greedy-ABCD-host')
    await until(() => expect(atHost).toHaveLength(2))
    expect(directNet.dials).toBe(1)
    expect(atHost.every((c) => c.open)).toBe(true)
  })
})
