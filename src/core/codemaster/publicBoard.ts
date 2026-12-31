import { clipWire } from '../table/winners'
import type { CodeMasterState, CodeMasterSymbol, CodeMasterVariant } from './types'

export type CodeMasterPublicGuess = {
  /** Null when the guess would help the other players. */
  code: CodeMasterSymbol[] | null
  exact: number
  near: number
}

export type CodeMasterPublicBoard = {
  variant: CodeMasterVariant
  slots: number
  maxGuesses: number
  over: boolean
  currentSeat: number
  /** Only sent once the match is over. */
  secret: CodeMasterSymbol[] | null
  message: string
  players: {
    name: string
    seat: number
    used: number
    out: boolean
    /** Most recent guesses, oldest first. */
    guesses: CodeMasterPublicGuess[]
  }[]
}

const VARIANTS: Record<CodeMasterVariant, string> = { classic: 'c', deluxe: 'd', cipher: 'h', digits: 'n' }
const COLORS: Record<string, string> = {
  red: 'r',
  blue: 'b',
  green: 'g',
  yellow: 'y',
  purple: 'p',
  orange: 'o',
  cyan: 'c',
  pink: 'k',
}
const RECENT = 6

const encodeCode = (code: CodeMasterSymbol[]) => code.map((s) => COLORS[s] ?? s).join('')
const decodeCode = (raw: string): CodeMasterSymbol[] =>
  [...raw].map((ch) => Object.keys(COLORS).find((c) => COLORS[c] === ch) ?? ch)

/** Everyone cracks the same code, so rivals' guesses show only their black and white counts until the end. */
export function codeMasterPublicBoardFromState(s: CodeMasterState): CodeMasterPublicBoard {
  const over = s.phase === 'gameEnd'
  const reveal = over || s.phase === 'roundEnd'
  return {
    variant: s.config.variant,
    slots: s.config.slots,
    maxGuesses: s.config.maxGuesses,
    over,
    currentSeat: s.players[s.current]?.seat ?? 0,
    secret: reveal && s.secret.length ? s.secret : null,
    message: clipWire(s.lastMessage, 72),
    players: s.players.map((p) => ({
      name: clipWire(p.name, 16),
      seat: p.seat,
      used: p.guesses.length,
      out: p.eliminated,
      guesses: p.guesses.slice(p.isComputer ? -1 : -RECENT).map((g) => ({
        code: p.isComputer && !over ? null : g.code,
        exact: g.exact,
        near: g.near,
      })),
    })),
  }
}

/** M1~variant~slots~max~over~seat~secret~message^players */
export function encodeCodeMasterPublicBoard(b: CodeMasterPublicBoard): string {
  const head = [
    'M1',
    VARIANTS[b.variant],
    b.slots,
    b.maxGuesses,
    b.over ? 1 : 0,
    b.currentSeat,
    b.secret ? encodeCode(b.secret) : '-',
    b.message,
  ].join('~')
  const players = b.players
    .map((p) =>
      [
        p.name,
        p.seat,
        p.used,
        p.out ? 1 : 0,
        p.guesses.map((g) => `${g.exact}${g.near}${g.code ? encodeCode(g.code) : ''}`).join(';'),
      ].join(':'),
    )
    .join(',')
  return `${head}^${players}`
}

export function isCodeMasterBoardPayload(raw: string): boolean {
  return raw.startsWith('M1~')
}

export function decodeCodeMasterPublicBoard(raw: string): CodeMasterPublicBoard | null {
  const [headPart = '', playersPart = ''] = raw.split('^')
  const h = headPart.split('~')
  if (h[0] !== 'M1' || h.length < 8) return null
  return {
    variant: (Object.keys(VARIANTS) as CodeMasterVariant[]).find((v) => VARIANTS[v] === h[1]) ?? 'classic',
    slots: Number(h[2]) || 4,
    maxGuesses: Number(h[3]) || 10,
    over: h[4] === '1',
    currentSeat: Number(h[5]) || 0,
    secret: h[6] === '-' ? null : decodeCode(h[6]!),
    message: h[7] || '',
    players: playersPart
      .split(',')
      .filter(Boolean)
      .map((tok) => {
        const p = tok.split(':')
        return {
          name: p[0] || '',
          seat: Number(p[1]) || 0,
          used: Number(p[2]) || 0,
          out: p[3] === '1',
          guesses: (p[4] || '')
            .split(';')
            .filter(Boolean)
            .map((g) => ({
              exact: Number(g[0]) || 0,
              near: Number(g[1]) || 0,
              code: g.length > 2 ? decodeCode(g.slice(2)) : null,
            })),
        }
      }),
  }
}
