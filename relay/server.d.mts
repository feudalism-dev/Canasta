export type RelayOptions = {
  origins?: string[] | null
  graceMs?: number
  beatMs?: number
  maxSessions?: number
  maxPerIp?: number
  maxLinks?: number
  maxFrame?: number
  maxQueued?: number
  maxRate?: number
}

export type Relay = {
  sessions: Map<string, unknown>
  listen: (port?: number, host?: string) => Promise<number>
  dropAll: () => void
  close: () => Promise<void>
}

export function createRelay(options?: RelayOptions): Relay
