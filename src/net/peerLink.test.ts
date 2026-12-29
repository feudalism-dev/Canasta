import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Peer } from 'peerjs'
import { canRetryLink, keepOnline, linkToHost, onHostLost, PeerLinkError } from './peerLink'

type Fn = (arg?: unknown) => void

class Bus {
  fns = new Map<string, Fn[]>()
  on(ev: string, fn: Fn) {
    this.fns.set(ev, [...(this.fns.get(ev) ?? []), fn])
  }
  off(ev: string, fn: Fn) {
    this.fns.set(ev, (this.fns.get(ev) ?? []).filter((f) => f !== fn))
  }
  emit(ev: string, arg?: unknown) {
    for (const fn of this.fns.get(ev) ?? []) fn(arg)
  }
}

class Conn extends Bus {
  peerConnection: { remoteDescription: unknown } | null = { remoteDescription: null }
  close = vi.fn()
}

class FakePeer extends Bus {
  conn = new Conn()
  destroyed = false
  disconnected = false
  connect = () => this.conn
  reconnect = vi.fn(() => {
    this.disconnected = false
  })
}

const link = (p: FakePeer) => linkToHost(p as unknown as Peer, 'room-host')
const codeOf = (p: Promise<unknown>) => p.then(() => 'ok', (e: PeerLinkError) => e.code)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('peer links', () => {
  it('connects', async () => {
    const p = new FakePeer()
    const r = link(p)
    p.conn.emit('open')
    expect(await r).toBe(p.conn)
    expect(p.fns.get('error')).toEqual([])
  })

  it('says why a link failed', async () => {
    const missing = new FakePeer()
    const a = codeOf(link(missing))
    missing.emit('error', { type: 'peer-unavailable' })
    expect(await a).toBe('no-host')
    expect(missing.conn.close).toHaveBeenCalled()

    const silent = codeOf(link(new FakePeer()))
    const walled = new FakePeer()
    walled.conn.peerConnection = { remoteDescription: {} }
    const b = codeOf(link(walled))
    await vi.advanceTimersByTimeAsync(20000)
    expect(await silent).toBe('no-answer')
    expect(await b).toBe('blocked')
    expect(canRetryLink(new PeerLinkError('blocked'))).toBe(false)
    expect(canRetryLink(new PeerLinkError('no-host'))).toBe(true)
  })

  it('reports a lost host, but not when the guest leaves', async () => {
    const lost = vi.fn()
    const off = onHostLost(lost)
    const p = new FakePeer()
    const r = link(p)
    p.conn.emit('open')
    await r
    p.conn.emit('close')
    vi.advanceTimersByTime(1)
    expect(lost).toHaveBeenCalledTimes(1)
    p.conn.emit('close')
    p.destroyed = true
    vi.advanceTimersByTime(1)
    expect(lost).toHaveBeenCalledTimes(1)
    off()
  })

  it('brings a dropped host back online until it is destroyed', () => {
    const p = new FakePeer()
    keepOnline(p as unknown as Peer)
    const drop = () => {
      p.disconnected = true
      p.emit('disconnected')
    }
    drop()
    vi.advanceTimersByTime(1000)
    expect(p.reconnect).toHaveBeenCalledTimes(1)
    drop()
    vi.advanceTimersByTime(1000)
    expect(p.reconnect).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(p.reconnect).toHaveBeenCalledTimes(2)
    p.destroyed = true
    drop()
    vi.advanceTimersByTime(60000)
    expect(p.reconnect).toHaveBeenCalledTimes(2)
  })
})
