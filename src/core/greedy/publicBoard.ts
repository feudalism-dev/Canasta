import { clipWire } from '../table/winners'
import { isCrazy, pendingScore, pickedStep, speedRounds, type GreedyPhase, type GreedyState, type GreedyStep } from './engine'

export type GreedyPublicDie = { value: number; crazy: boolean; mark: 'kept' | 'picked' | 'wild' | 'loose' }
export type GreedyPublicStep = { dice: { value: number; crazy: boolean }[]; points: number }
export type GreedyPublicTurn = {
  seat: number
  result: 'bank' | 'bust' | 'zilch' | 'pass'
  points: number
  steps: GreedyPublicStep[]
}

export type GreedyPublicBoard = {
  round: number
  target: number
  /** Total rounds under Speed Play. */
  rounds: number | null
  finalSeat: number | null
  phase: GreedyPhase
  currentSeat: number
  /** Points the current player would bank right now, or just lost. */
  pending: number
  dice: GreedyPublicDie[]
  steps: GreedyPublicStep[]
  last: GreedyPublicTurn | null
  /** Points up for an Amish Dice takeover. */
  offer: number
  players: { name: string; seat: number; score: number; onBoard: boolean; busts: number }[]
}

const PHASES: Record<GreedyPhase, string> = { ready: 'r', pick: 'p', bust: 'b', over: 'o' }
const MARKS: Record<GreedyPublicDie['mark'], string> = { kept: 'k', picked: 'p', wild: 'w', loose: 'n' }
const RESULTS: Record<GreedyPublicTurn['result'], string> = { bank: 'b', bust: 'x', zilch: 'z', pass: 'p' }

function keyFor<K extends string>(map: Record<K, string>, code: string | undefined, fallback: K): K {
  return (Object.keys(map) as K[]).find((k) => map[k] === code) ?? fallback
}

/** Faces are 1–6; a crazy die uses a–f. */
const face = (d: { value: number; crazy: boolean }) => (d.crazy ? 'abcdef'[d.value - 1]! : String(d.value))
const unface = (ch: string) => {
  const crazy = 'abcdef'.indexOf(ch)
  return crazy >= 0 ? { value: crazy + 1, crazy: true } : { value: Number(ch) || 1, crazy: false }
}

const publicStep = (s: GreedyStep): GreedyPublicStep => ({
  dice: s.dice.map((d) => ({ value: d.value, crazy: d.crazy })),
  points: s.points,
})

export function greedyPublicBoardFromState(s: GreedyState): GreedyPublicBoard {
  const seatOf = (id: string | null) => s.players.find((p) => p.id === id)?.seat ?? null
  const last = s.turns[s.turns.length - 1]
  const pick = s.phase === 'pick' ? pickedStep(s) : null
  return {
    round: s.round,
    target: s.config.target,
    rounds: s.config.speed ? speedRounds(s.config.target) : null,
    finalSeat: seatOf(s.finalBy),
    phase: s.phase,
    currentSeat: s.players[s.current]?.seat ?? 0,
    pending: s.phase === 'bust' ? s.turnScore || (last?.points ?? 0) : pendingScore(s),
    dice:
      s.phase === 'pick' || s.phase === 'bust'
        ? s.dice.map((d) => ({
            value: d.value,
            crazy: isCrazy(d, s.config),
            mark: d.kept ? 'kept' : d.picked ? 'picked' : d.wild === 'open' ? 'wild' : 'loose',
          }))
        : [],
    steps: (pick ? [...s.steps, pick] : s.steps).slice(-5).map(publicStep),
    last: last
      ? {
          seat: seatOf(last.playerId) ?? 0,
          result: last.result,
          points: last.points,
          steps: last.steps.slice(-5).map(publicStep),
        }
      : null,
    offer: s.phase === 'ready' ? (s.offer?.points ?? 0) : 0,
    players: s.players.map((p) => ({
      name: clipWire(p.name, 16),
      seat: p.seat,
      score: p.score,
      onBoard: p.onBoard,
      busts: s.config.zilch ? p.busts : 0,
    })),
  }
}

const encodeSteps = (steps: GreedyPublicStep[]) => steps.map((s) => `${s.dice.map(face).join('')}.${s.points}`).join(';')
const decodeSteps = (raw: string | undefined): GreedyPublicStep[] =>
  (raw || '')
    .split(';')
    .filter(Boolean)
    .map((tok) => {
      const [dice = '', points] = tok.split('.')
      return { dice: [...dice].map(unface), points: Number(points) || 0 }
    })

/** G1~round~target~rounds~finalSeat~phase~seat~pending~dice~steps~last~offer^players */
export function encodeGreedyPublicBoard(b: GreedyPublicBoard): string {
  const last = b.last
    ? [b.last.seat, RESULTS[b.last.result], b.last.points, encodeSteps(b.last.steps)].join('*')
    : '-'
  const head = [
    'G1',
    b.round,
    b.target,
    b.rounds ?? '-',
    b.finalSeat ?? '-',
    PHASES[b.phase],
    b.currentSeat,
    b.pending,
    b.dice.map((d) => face(d) + MARKS[d.mark]).join('') || '-',
    encodeSteps(b.steps) || '-',
    last,
    b.offer,
  ].join('~')
  const players = b.players.map((p) => [p.name, p.seat, p.score, p.onBoard ? 1 : 0, p.busts].join(':')).join(',')
  return `${head}^${players}`
}

export function isGreedyBoardPayload(raw: string): boolean {
  return raw.startsWith('G1~')
}

export function decodeGreedyPublicBoard(raw: string): GreedyPublicBoard | null {
  const [headPart = '', playersPart = ''] = raw.split('^')
  const h = headPart.split('~')
  if (h[0] !== 'G1' || h.length < 12) return null
  const dice: GreedyPublicDie[] = []
  const wire = h[8] === '-' ? '' : h[8]!
  for (let i = 0; i + 1 < wire.length; i += 2) {
    dice.push({ ...unface(wire[i]!), mark: keyFor(MARKS, wire[i + 1], 'loose') })
  }
  const t = h[10] === '-' ? null : h[10]!.split('*')
  return {
    round: Number(h[1]) || 1,
    target: Number(h[2]) || 0,
    rounds: h[3] === '-' ? null : Number(h[3]),
    finalSeat: h[4] === '-' ? null : Number(h[4]),
    phase: keyFor(PHASES, h[5], 'ready'),
    currentSeat: Number(h[6]) || 0,
    pending: Number(h[7]) || 0,
    dice,
    steps: h[9] === '-' ? [] : decodeSteps(h[9]),
    last: t
      ? {
          seat: Number(t[0]) || 0,
          result: keyFor(RESULTS, t[1], 'pass'),
          points: Number(t[2]) || 0,
          steps: decodeSteps(t[3]),
        }
      : null,
    offer: Number(h[11]) || 0,
    players: playersPart
      .split(',')
      .filter(Boolean)
      .map((tok) => {
        const p = tok.split(':')
        return {
          name: p[0] || '',
          seat: Number(p[1]) || 0,
          score: Number(p[2]) || 0,
          onBoard: p[3] === '1',
          busts: Number(p[4]) || 0,
        }
      }),
  }
}
