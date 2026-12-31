import { ffaTerritory, teamTerritory } from '../battlefleet/board'
import { decodeBattleFleetPublicBoard, isBattleFleetBoardPayload, type PublicCellMark } from '../battlefleet/publicBoard'
import { suitGlyph, type Card } from '../cards'
import { decodeCodeMasterPublicBoard, isCodeMasterBoardPayload } from '../codemaster/publicBoard'
import type { CodeMasterSymbol } from '../codemaster/types'
import { codeMasterVariantLabel } from '../codemaster/variants'
import { decodeDominoPublicBoard, isDominoBoardPayload } from '../dominoes/publicBoard'
import type { Cell, GridTile, Placed, Train } from '../dominoes/types'
import { dominoInfo, lowWins } from '../dominoes/variants'
import type { GameFamily } from '../family'
import { GREEDY_BARRIER } from '../greedy/engine'
import { decodeGreedyPublicBoard, isGreedyBoardPayload, type GreedyPublicStep } from '../greedy/publicBoard'
import { decodeHitStayPublicBoard, isHitStayBoardPayload } from '../hitstay/publicBoard'
import type { Phase as HitStayPhase } from '../hitstay/types'
import { isHandAndFoot, variantLabel } from '../houseRules'
import { colorLabel, kindLabel } from '../ichi/deck'
import { decodeIchiPublicBoard, ichiVariantLabel, isIchiBoardPayload } from '../ichi/publicBoard'
import { cardLabel as phaseItCardLabel, colorLabel as phaseItColorLabel } from '../phaseit/deck'
import { decodePhaseItPublicBoard, isPhaseItBoardPayload, phaseItVariantLabel, phaseLabel } from '../phaseit/publicBoard'
import { decodePublicBoard, type PublicBoard } from '../publicBoard'
import { decodeRowShamBoPublicBoard, isRowShamBoBoardPayload, kindLabel as signLabel, rowShamBoVariantLabel } from '../rowshambo/publicBoard'
import type { RowShamBoKind, RowShamBoPhase } from '../rowshambo/types'
import { directionLabel, rowShamBoBeatKey } from '../rowshambo/variants'
import { decodeRummyPublicBoard, isRummyBoardPayload, rummyVariantLabel } from '../rummy/publicBoard'
import { cardLabel as skippoCardLabel } from '../skippo/deck'
import { decodeSkippoPublicBoard, isSkippoBoardPayload, skippoVariantLabel } from '../skippo/publicBoard'
import { decodeTrickPublicBoard, isTrickBoardPayload, trickVariantLabel } from '../trick/publicBoard'
import { ROOSTER_COLOR } from '../trick/roosterDeck'
import { passDirectionLabel } from '../trick/variants'
import { buildCrossroadsMap } from '../warfront/map'
import { decodeWarfrontPublicBoard, isWarfrontBoardPayload } from '../warfront/publicBoard'
import { VP_TO_WIN, type WarfrontPhase } from '../warfront/types'
import { turnsNeeded } from '../yotsy/categories'
import { dieColor } from '../yotsy/dice'
import { decodeYotsyPublicBoard, isYotsyBoardPayload, yotsyVariantLabel } from '../yotsy/publicBoard'
import { splitWinners } from './winners'

export type ObserverItem =
  | { kind: 'card'; card: Card; rooster?: boolean; tag?: string }
  | { kind: 'die'; value: number; tone?: string; tag?: string }
  | { kind: 'tile'; text: string; tone?: string; tag?: string }
  | { kind: 'peg'; symbol: CodeMasterSymbol }
  | { kind: 'sign'; play: RowShamBoKind | 'down' | null; tag: string; result?: 'win' | 'lose' | 'tie' }

/** Boards drawn as a picture. `side` picks the owner's color (-1 for nobody). */
export type ObserverMap =
  | {
      kind: 'fleet'
      seas: { x: number; y: number; w: number; h: number; side: number; out: boolean }[]
      marks: { x: number; y: number; mark: PublicCellMark }[]
    }
  | {
      kind: 'zones'
      spots: { x: number; y: number; side: number; facility: boolean; units: number }[]
      links: [number, number][]
    }
  | { kind: 'dominoes'; line: Placed[]; spinner: number | null; lastId?: number }
  | { kind: 'triangles'; cells: Cell[]; lastId?: number }
  | { kind: 'crossroads'; grid: GridTile[]; lastId?: number }
  | { kind: 'trains'; rows: { name: string; note: string; train: Train; next: number; open: boolean; cover: boolean }[] }

export type ObserverGroup = { label: string; items: ObserverItem[]; note?: string; active?: boolean }

export type ObserverPlayer = {
  seat: number
  name: string
  score: string
  unit?: string
  detail: string
  turn?: boolean
  out?: boolean
  winner?: boolean
  side?: number
}

export type ObserverView = {
  game: string
  facts: string[]
  headline: string
  detail: string
  /** `row` puts one group per line; `wrap` flows small groups. */
  layout: 'center' | 'row' | 'wrap'
  groups: ObserverGroup[]
  /** Shown in place of the groups while the middle of the table is empty. */
  empty: string
  map: ObserverMap | null
  steps: { dice: { value: number; crazy: boolean }[]; points: number }[]
  tally: { label: string; value: string; tone?: 'good' | 'bad' } | null
  players: ObserverPlayer[]
  note: string
  final: { title: string; note: string } | null
}

export type TableScreen = { family: GameFamily; view: ObserverView; canasta?: PublicBoard; over: boolean }

/** "Resident" is only a filler last name, and boards sometimes cut it short. */
export const shortNames = (text: string) => text.replace(/ Resident\b| Res(?:i(?:d(?:en?)?)?)?(?=[:,~]|$)/g, '')

const fmt = (n: number) => n.toLocaleString('en-US')
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const HAND_OVER = 'Hand over'

type Named = { seat: number; name: string }
const nameAt = (players: Named[], seat: number) => players.find((p) => p.seat === seat)?.name || `Seat ${seat + 1}`

function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`
}

function view(part: Partial<ObserverView> & Pick<ObserverView, 'game' | 'players'>): ObserverView {
  return {
    facts: [],
    headline: '',
    detail: '',
    layout: 'center',
    groups: [],
    empty: '',
    map: null,
    steps: [],
    tally: null,
    note: '',
    final: null,
    ...part,
  }
}

/** Swap the live table for the result, naming whoever won. */
function finish(v: ObserverView, winners: number[], team = false): ObserverView {
  const names = v.players.filter((p) => winners.includes(p.seat)).map((p) => p.name)
  const title =
    names.length === 0
      ? 'Match over'
      : names.length === 1
        ? `${names[0]} wins!`
        : `${joinNames(names)} ${team ? 'win!' : 'tie!'}`
  return {
    ...v,
    headline: 'Match over',
    detail: '',
    groups: [],
    map: null,
    steps: [],
    tally: null,
    empty: '',
    note: '',
    players: v.players.map((p) => ({ ...p, turn: false, winner: winners.includes(p.seat) })),
    final: { title, note: v.note },
  }
}

function canastaView(b: PublicBoard, winners: number[]): ObserverView {
  const who = nameAt(b.players, b.currentSeat)
  const doing: Partial<Record<PublicBoard['phase'], string>> = {
    awaitingDraw: 'Drawing',
    awaitingPlay: 'Melding or discarding',
    awaitingGoOutConsent: 'Asking partner to go out',
  }
  const over = b.phase === 'matchEnd'
  const between = b.phase === 'roundEnd' || over
  const v = view({
    game: isHandAndFoot(b.variant) ? 'Hand & Foot' : variantLabel(b.variant),
    facts: isHandAndFoot(b.variant)
      ? [`Round ${b.round} of 4`]
      : [`Round ${b.round}`, ...(b.playTo ? [`First to ${fmt(b.playTo)}`] : [])],
    headline: between ? HAND_OVER : `${who}'s turn`,
    detail: between ? 'Counting scores' : (doing[b.phase] ?? ''),
    note: b.lastMessage,
    players: [...b.players]
      .sort((x, y) => x.team - y.team || x.seat - y.seat)
      .map((p) => ({
        seat: p.seat,
        name: p.name,
        score: fmt(b.teams[p.team].score),
        unit: `Team ${p.team === 0 ? 'A' : 'B'}`,
        detail: [plural(p.handCount, 'card'), p.foot === 0 ? 'foot sealed' : p.foot === 1 ? 'in foot' : '']
          .filter(Boolean)
          .join(' · '),
        turn: !between && p.seat === b.currentSeat,
      })),
  })
  return over ? finish(v, winners, winners.length < b.players.length) : v
}

function rummyView(raw: string, winners: number[]): ObserverView {
  const b = decodeRummyPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const between = over || b.phase === 'roundEnd'
  const facts = [
    rummyVariantLabel(b.variant),
    b.handsPerMatch ? `Hand ${b.round} of ${b.handsPerMatch}` : `Hand ${b.round}`,
    ...(b.playTo ? [`Playing to ${fmt(b.playTo)}`] : []),
    ...(b.knockMax != null ? [`Knock at ${b.knockMax} or less`] : []),
    ...(b.scoreMult > 1 ? [`Scores ×${b.scoreMult}`] : []),
  ]
  const piles: ObserverGroup = {
    label: 'Discard pile',
    items: b.top ? [{ kind: 'card', card: { id: 'top', ...b.top } }] : [],
    note: `${b.stock} left to draw`,
  }
  const v = view({
    game: 'Rummy',
    facts,
    headline: between ? HAND_OVER : `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: between ? 'Counting scores' : b.phase === 'draw' ? 'Drawing' : 'Melding or discarding',
    layout: b.melds.length ? 'wrap' : 'center',
    groups: [
      piles,
      ...b.melds.map((m) => ({
        label: nameAt(b.players, m.seat),
        items: m.cards.map((card): ObserverItem => ({ kind: 'card', card })),
      })),
    ],
    note: b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      detail: `${plural(p.handCount, 'card')} in hand`,
      turn: !between && p.seat === b.currentSeat,
    })),
  })
  return over ? finish(v, winners) : v
}

function trickView(raw: string, winners: number[]): ObserverView {
  const b = decodeTrickPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const between = over || b.phase === 'roundEnd'
  const who = nameAt(b.players, b.currentSeat)
  const rooster = b.variant === 'rooster'
  const trump = b.trump && b.trump !== 'J' ? (rooster ? ROOSTER_COLOR[b.trump] : suitGlyph(b.trump)) : ''
  const doing: Partial<Record<typeof b.phase, string>> = {
    pass: `Passing cards ${passDirectionLabel(b.passDirection)}`,
    bid: 'Bidding',
    nest: 'Burying the nest',
    trump: 'Naming trump',
    play: b.trick.length ? `Card ${b.trick.length + 1} of ${b.playerCount}` : 'Leading the trick',
  }
  const v = view({
    game: trickVariantLabel(b.variant),
    facts: [
      `Hand ${b.round}`,
      ...(b.playTo ? [`Playing to ${fmt(b.playTo)}`] : []),
      ...(trump ? [`Trump ${trump}`] : []),
      ...(b.variant === 'hearts' ? [b.heartsBroken ? 'Hearts broken' : 'Hearts not broken'] : []),
    ],
    headline: between ? HAND_OVER : b.phase === 'pass' ? 'Passing cards' : `${who}'s turn`,
    detail: between ? 'Counting scores' : b.phase === 'pass' ? `Everyone passes ${passDirectionLabel(b.passDirection)}` : (doing[b.phase] ?? ''),
    groups: b.trick.length
      ? [
          {
            label: 'This trick',
            items: b.trick.map((t) => ({ kind: 'card', card: t.card, rooster, tag: nameAt(b.players, t.seat) })),
          },
        ]
      : [],
    empty: between ? '' : b.phase === 'play' ? `${who} leads` : (doing[b.phase] ?? ''),
    note: b.lastTrickNote || b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      detail: [
        p.bid != null ? `Bid ${p.bid} · won ${p.tricksTaken}` : plural(p.tricksTaken, 'trick'),
        plural(p.handCount, 'card'),
      ].join(' · '),
      turn: !between && b.phase !== 'pass' && p.seat === b.currentSeat,
    })),
  })
  return over ? finish(v, winners, true) : v
}

function ichiView(raw: string, winners: number[]): ObserverView {
  const b = decodeIchiPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const between = over || b.phase === 'roundEnd'
  const doing =
    b.phase === 'colorPick' ? 'Choosing a color' : b.phase === 'challenge' ? 'May challenge the Wild +4' : `Match ${colorLabel(b.currentColor)}`
  const v = view({
    game: 'Ichi',
    facts: [
      ichiVariantLabel(b.variant),
      `Hand ${b.round}`,
      ...(b.playTo ? [`Playing to ${fmt(b.playTo)}`] : []),
      b.direction === 1 ? 'Clockwise' : 'Counterclockwise',
    ],
    headline: between ? HAND_OVER : `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: between ? 'Counting scores' : doing,
    groups: b.topDiscard
      ? [
          {
            label: 'Card to match',
            items: [
              {
                kind: 'tile',
                text: kindLabel(b.topDiscard.kind),
                tone: b.topDiscard.color ?? b.currentColor,
                tag: colorLabel(b.currentColor),
              },
            ],
            note: `${b.stockCount} left to draw`,
          },
        ]
      : [],
    note: b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      detail: p.handCount === 1 && !between ? 'One card left!' : `${plural(p.handCount, 'card')} in hand`,
      turn: !between && p.seat === b.currentSeat,
    })),
  })
  return over ? finish(v, winners) : v
}

function skippoView(raw: string, winners: number[]): ObserverView {
  const b = decodeSkippoPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const between = over || b.phase === 'roundEnd'
  const v = view({
    game: 'Skippo',
    facts: [skippoVariantLabel(b.variant), `Round ${b.round}`, ...(b.playTo ? [`Playing to ${fmt(b.playTo)}`] : [])],
    headline: between ? 'Round over' : `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: between ? 'Counting scores' : 'First to empty their stock pile wins the round',
    groups: [
      {
        label: 'Building piles',
        items: b.builders.map((top, i) => ({
          kind: 'tile',
          text: top ? (top.rank == null ? 'S' : skippoCardLabel(top)) : '–',
          tone: top ? (top.rank == null ? 'wild' : 'B') : 'none',
          tag: `Needs ${b.builderNext[i] ?? 1}`,
        })),
        note: `${b.drawCount} left to draw`,
      },
    ],
    note: b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: String(p.stockCount),
      unit: 'in stock',
      detail: [
        p.stockTop ? `Top card ${p.stockTop.rank == null ? 'Skippo' : skippoCardLabel(p.stockTop)}` : 'Stock empty',
        plural(p.score, 'point'),
      ].join(' · '),
      turn: !between && p.seat === b.currentSeat,
    })),
  })
  return over
    ? finish({ ...v, players: v.players.map((p, i) => ({ ...p, score: fmt(b.players[i]!.score), unit: undefined, detail: '' })) }, winners)
    : v
}

function phaseItView(raw: string, winners: number[]): ObserverView {
  const b = decodePhaseItPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const between = over || b.phase === 'roundEnd'
  const top = b.topDiscard
  const v = view({
    game: 'Phase It',
    facts: [phaseItVariantLabel(b.variant), `Hand ${b.round}`],
    headline: between ? HAND_OVER : `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: between ? 'Counting scores' : 'Racing to finish every phase',
    groups: top
      ? [
          {
            label: 'Discard pile',
            items: [
              { kind: 'tile', text: phaseItCardLabel(top), tone: top.color ?? 'wild', tag: top.color ? phaseItColorLabel(top.color) : '' },
            ],
            note: `${b.stockCount} left to draw`,
          },
        ]
      : [],
    note: b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      unit: 'points',
      detail: `${phaseLabel(p.phase)}${p.phaseDown ? ' ✓' : ''}`,
      turn: !between && p.seat === b.currentSeat,
    })),
  })
  return over ? finish(v, winners) : v
}

function yotsyView(raw: string, winners: number[]): ObserverView {
  const b = decodeYotsyPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const boxes = turnsNeeded(b.variant)
  const who = nameAt(b.players, b.currentSeat)
  const v = view({
    game: 'Yotsy',
    facts: [yotsyVariantLabel(b.variant), `Turn ${Math.min(b.round, boxes)} of ${boxes}`],
    headline: `${who}'s turn`,
    detail: !b.dice.length ? 'About to roll' : b.rollsLeft ? `${plural(b.rollsLeft, 'roll')} left` : 'Choosing a box to score',
    groups: b.dice.length
      ? [
          {
            label: '',
            items: b.dice.map((value) => ({
              kind: 'die',
              value,
              tone: b.variant === 'kismet' ? `pip-${dieColor(value)}` : undefined,
            })),
          },
        ]
      : [],
    empty: `${who} is about to roll`,
    note: b.lastMessage,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.total),
      detail: `${p.turnsDone} of ${boxes} boxes filled`,
      turn: p.seat === b.currentSeat,
    })),
  })
  return over ? finish(v, winners) : v
}

function greedyView(raw: string, winners: number[]): ObserverView | null {
  const b = decodeGreedyPublicBoard(raw)
  if (!b) return null
  const who = nameAt(b.players, b.currentSeat)
  const ready = b.phase === 'ready'
  const last = b.last
  let tally: ObserverView['tally'] = null
  let steps: GreedyPublicStep[] = b.steps
  if (b.phase === 'pick') tally = { label: 'Points at risk', value: fmt(b.pending) }
  else if (b.phase === 'bust') tally = { label: 'Points lost', value: fmt(b.pending), tone: 'bad' }
  else if (ready && last) {
    const name = nameAt(b.players, last.seat)
    steps = last.steps
    if (last.result === 'bank') tally = { label: `${name} banked`, value: `+${fmt(last.points)}`, tone: 'good' }
    else if (last.result === 'pass') tally = { label: `${name} passed`, value: '0' }
    else tally = { label: `${name} busted and lost`, value: fmt(last.points), tone: 'bad' }
  }
  const v = view({
    game: 'Greedy',
    facts: [
      b.rounds ? `Round ${b.round} of ${b.rounds}` : `Round ${b.round}`,
      b.rounds ? 'Highest score wins' : `Playing to ${fmt(b.target)}`,
      ...(b.finalSeat != null ? ['Final round'] : []),
    ],
    headline: b.phase === 'bust' ? `${who} busted!` : `${who}'s turn`,
    detail:
      b.phase === 'bust'
        ? 'No scoring dice'
        : ready
          ? b.offer
            ? `Can take over ${fmt(b.offer)} points`
            : 'About to roll'
          : b.dice.some((d) => d.mark === 'wild')
            ? 'Choosing a value for the wild die'
            : 'Keep rolling or bank?',
    groups: b.dice.length
      ? [
          {
            label: '',
            items: b.dice.map((d) => ({
              kind: 'die',
              value: d.mark === 'wild' ? 0 : d.value,
              tone: [d.mark, d.crazy ? 'crazy' : ''].filter(Boolean).join(' '),
              tag: d.mark === 'kept' ? 'Kept' : d.mark === 'picked' ? 'Picked' : d.mark === 'wild' ? 'Wild' : '',
            })),
          },
        ]
      : [],
    empty: last ? '' : `${who} rolls first`,
    steps,
    tally,
    note:
      b.finalSeat != null && b.phase !== 'over'
        ? `${nameAt(b.players, b.finalSeat)} reached ${fmt(b.target)}. Everyone else gets one last turn.`
        : '',
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      detail: !p.onBoard
        ? `Needs ${fmt(GREEDY_BARRIER)} to get on the board`
        : p.busts
          ? `${plural(p.busts, 'bust')} in a row`
          : b.rounds
            ? ''
            : p.score >= b.target
              ? 'Target reached'
              : `${fmt(b.target - p.score)} to go`,
      turn: p.seat === b.currentSeat,
    })),
  })
  if (b.phase !== 'over') return v
  return finish({ ...v, players: v.players.map((p) => ({ ...p, detail: '' })) }, winners)
}

function dominoView(raw: string, winners: number[]): ObserverView | null {
  const b = decodeDominoPublicBoard(raw)
  if (!b) return null
  const info = dominoInfo(b.variant)
  const between = b.phase !== 'play'
  const e = b.last
  const who = e ? nameAt(b.players, e.seat) : ''
  const tile = e ? (e.sides.length === 2 ? [...e.sides].sort((x, y) => y - x) : e.sides).join('-') : ''
  let note = ''
  if (e?.kind === 'play') note = `${who} played ${tile}${e.points > 0 ? ` for ${e.points}` : ''}`
  else if (e?.kind === 'draw') note = `${who} drew a tile`
  else if (e?.kind === 'pass') note = `${who} passed${e.note === 'train open' ? ', so their train is open' : ''}`
  const lastId = e?.kind === 'play' ? b.line.length + b.cells.length + b.grid.length - 1 : undefined
  const mexican = b.variant === 'mexican'
  const v = view({
    game: info.label,
    facts: [
      mexican ? `Round ${b.round} of ${b.goal}` : `Round ${b.round}`,
      lowWins(b.variant) ? 'Lowest score wins' : `Playing to ${b.goal}`,
      ...(b.variant === 'fives' ? [`Open ends ${b.ends}`] : []),
      ...(b.variant === 'block' ? [] : [`${b.stock} left to draw`]),
    ],
    headline: between
      ? b.roundWinner == null
        ? 'Round over'
        : `${nameAt(b.players, b.roundWinner)} wins the round`
      : `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: between ? 'Counting scores' : b.mustCover != null ? 'Has to cover the double' : '',
    map: mexican
      ? {
          kind: 'trains',
          rows: b.trains.map((t, i) => ({
            name: t.owner < 0 ? 'Mexican Train' : nameAt(b.players, t.owner),
            note: b.mustCover === i ? 'Cover the double' : t.owner < 0 ? 'Anyone can play' : t.open ? 'Open' : 'Closed',
            train: t,
            next: t.tiles[t.tiles.length - 1]?.b ?? b.engine ?? 0,
            open: t.open,
            cover: b.mustCover === i,
          })),
        }
      : b.variant === 'triangle'
        ? { kind: 'triangles', cells: b.cells, lastId }
        : b.variant === 'crossroads'
          ? { kind: 'crossroads', grid: b.grid, lastId }
        : { kind: 'dominoes', line: b.line, spinner: b.spinner, lastId },
    note,
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.score),
      detail: plural(p.hand, 'tile'),
      turn: !between && p.seat === b.currentSeat,
    })),
  })
  if (b.phase !== 'over') return v
  return finish({ ...v, note: '', players: v.players.map((p) => ({ ...p, detail: '' })) }, winners)
}

const HITSTAY_DOING: Record<HitStayPhase, string> = {
  LOBBY: 'Getting ready',
  ANTE_AND_ROLL: 'Setting the limit',
  CHOOSE_REVEAL: 'Everyone picks a card to show',
  BETTING_1: 'First bets',
  HIT_STAY: 'Hit or stay?',
  BETTING_2: 'Final bets',
  SHOWDOWN: 'Cards on the table',
  ROUND_END: 'Round over',
  GAME_OVER: 'Match over',
}

function hitStayView(raw: string, winners: number[]): ObserverView | null {
  const b = decodeHitStayPublicBoard(raw)
  if (!b) return null
  const over = b.phase === 'GAME_OVER'
  const shown = over || b.phase === 'SHOWDOWN' || b.phase === 'ROUND_END'
  const bet = b.lastBet
  const betting = b.phase === 'BETTING_1' || b.phase === 'BETTING_2'
  const said = bet
    ? { BET: `bets ${bet.added}`, RAISE: `raises ${bet.added}`, CALL: `calls ${bet.added}`, CHECK: 'checks', FOLD: 'folds' }[bet.kind]
    : ''
  const won = shown && b.wins.length > 0
  const wonBy = joinNames(b.wins.map((w) => nameAt(b.players, w.seat)))
  const v = view({
    game: 'Hit, Stay',
    facts: [`Round ${b.round}`, ...(b.limit ? [`Limit ${b.limit}`] : [])],
    headline: won ? `${wonBy} ${b.wins.length > 1 ? 'split' : 'wins'} the pot` : b.activeSeat != null ? `${nameAt(b.players, b.activeSeat)}'s turn` : HITSTAY_DOING[b.phase],
    detail: won ? b.reason : b.activeSeat != null ? HITSTAY_DOING[b.phase] : b.limit ? `Get close to ${b.limit} without going over` : '',
    layout: 'row',
    groups: b.players
      .filter((p) => p.cards.length > 0 && !p.out)
      .map((p) => {
        const sum = p.cards.reduce<number>((n, c) => n + (c ?? 0), 0)
        const all = p.cards.every((c) => c != null)
        return {
          label: p.name,
          active: p.seat === b.activeSeat,
          items: p.cards.map((c): ObserverItem => ({ kind: 'tile', text: c == null ? '?' : String(c), tone: c == null ? 'back' : 'paper' })),
          note: p.folded ? 'Folded' : all ? `${sum}${sum > b.limit ? ' · bust' : ''}` : p.stayed ? 'Stayed' : '',
        }
      }),
    tally: won
      ? { label: 'Pot won', value: `+${b.wins.map((w) => w.amount).join(' / +')}`, tone: 'good' }
      : { label: 'Pot', value: String(b.pot) },
    note: betting && bet ? `${nameAt(b.players, bet.seat)} ${said}` : '',
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: String(p.chips),
      unit: 'chips',
      detail: p.out ? 'Out of the match' : p.folded ? 'Folded' : p.bet ? `${p.bet} bet this round` : '',
      turn: p.seat === b.activeSeat,
      out: p.out || p.folded,
    })),
  })
  return over ? finish({ ...v, note: b.reason, players: v.players.map((p) => ({ ...p, detail: '' })) }, winners) : v
}

function codeMasterView(raw: string, winners: number[]): ObserverView | null {
  const b = decodeCodeMasterPublicBoard(raw)
  if (!b) return null
  const marks = (g: { exact: number; near: number }) => `${g.exact} black, ${g.near} white`
  const lead = b.players.find((p) => p.guesses.some((g) => g.code)) ?? b.players[0]
  const first = lead ? lead.used - lead.guesses.length : 0
  const v = view({
    game: 'Code Master',
    facts: [codeMasterVariantLabel(b.variant), `${b.slots} slots`, `${b.maxGuesses} guesses each`],
    headline: `${nameAt(b.players, b.currentSeat)}'s turn`,
    detail: 'Trying to crack the hidden code',
    layout: 'row',
    groups: (lead?.guesses ?? []).flatMap((g, i) =>
      g.code
        ? [
            {
              label: `Guess ${first + i + 1}`,
              items: g.code.map((symbol): ObserverItem => ({ kind: 'peg', symbol })),
              note: marks(g),
            },
          ]
        : [],
    ),
    empty: 'No guesses yet',
    players: b.players.map((p) => {
      const last = p.guesses[p.guesses.length - 1]
      return {
        seat: p.seat,
        name: p.name,
        score: `${p.used}/${b.maxGuesses}`,
        detail: p.out ? 'Out of guesses' : last ? marks(last) : 'No guesses yet',
        turn: p.seat === b.currentSeat,
        out: p.out,
      }
    }),
  })
  if (!b.over) return v
  const done = finish(v, winners)
  return {
    ...done,
    groups: b.secret ? [{ label: 'The code', items: b.secret.map((symbol) => ({ kind: 'peg', symbol })) }] : [],
    final: { title: winners.length ? done.final!.title : 'Nobody cracked it', note: '' },
  }
}

function rowShamBoView(raw: string, winners: number[]): ObserverView {
  const b = decodeRowShamBoPublicBoard(raw)
  const over = b.phase === 'matchEnd'
  const names = (seats: number[]) => joinNames(seats.map((s) => nameAt(b.players, s)))
  const sign = (seat: number | undefined) => {
    const play = seat == null ? null : b.tablePlays[seat]
    return play && play !== 'down' ? signLabel(play) : ''
  }
  const doing: Partial<Record<RowShamBoPhase | 'idle', [string, string]>> = {
    chooseDir: ['Choosing a direction', b.direction ? `Duels go ${directionLabel(b.direction).toLowerCase()}` : 'Which way will the duels go?'],
    draw: ['Drawing cards', ''],
    pass: ['Passing cards', `One card each${b.direction ? `, ${directionLabel(b.direction).toLowerCase()}` : ''}`],
    play: ['Choosing cards', 'Everyone plays one face down'],
    handEnd: ['Round over', 'Counting scores'],
    gameEnd: ['Game over', 'Counting scores'],
  }
  let [headline, detail] = doing[b.phase] ?? ['Cards are down', 'Get ready to duel']
  const fighting = b.phase === 'resolve' || b.phase === 'reveal'
  const d = fighting && b.duel && b.duel.stepIndex >= 0 ? b.duel : null
  const settled = d?.subphase === 'result' ? d.outcome : null
  if (d) {
    headline = `Duel ${d.stepIndex + 1}`
    detail = `${nameAt(b.players, d.nextSeat)} challenges ${names(d.contestedSeats)}`
    const [won, lost] = settled === 'nextWin' ? [[d.nextSeat], d.contestedSeats] : [d.contestedSeats, [d.nextSeat]]
    if (settled === 'tie') {
      headline = "It's a tie!"
      detail = names([...new Set([...d.contestedSeats, d.nextSeat])])
    } else if (settled) {
      headline = `${names(won)} ${won.length > 1 ? 'beat' : 'beats'} ${names(lost)}`
      detail = `${sign(won[0])} beats ${sign(lost[0])}`
    }
  }
  const inDuel = (seat: number) => d != null && (d.nextSeat === seat || d.contestedSeats.includes(seat))
  const resultFor = (seat: number) => {
    if (!settled || !inDuel(seat)) return undefined
    if (settled === 'tie') return 'tie'
    return (settled === 'nextWin') === (d!.nextSeat === seat) ? 'win' : 'lose'
  }
  const played = b.tablePlays.some((p) => p != null)
  const v = view({
    game: 'Row! Sham! Bo!',
    facts: [
      rowShamBoVariantLabel(b.variant).split(' ')[0]!,
      `Game ${b.gameNumber}`,
      `To ${b.playTo}`,
      ...(b.direction && b.playerCount > 2 ? [directionLabel(b.direction)] : []),
    ],
    headline,
    detail,
    groups: [
      played
        ? {
            label: '',
            items: b.players.map((p) => ({ kind: 'sign', play: b.tablePlays[p.seat] ?? null, tag: p.name, result: resultFor(p.seat) })),
          }
        : {
            label: 'What beats what',
            items: rowShamBoBeatKey(b.variant).map((k) => ({
              kind: 'sign',
              play: k.kind.toLowerCase() as RowShamBoKind,
              tag: `Beats ${k.beats.replace(/ · /g, ', ')}`,
            })),
          },
    ],
    note: b.phase === 'gameEnd' || over ? b.lastMessage : '',
    players: b.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      score: fmt(p.matchScore),
      unit: 'points',
      detail: `${p.gameScore} this game · ${plural(p.handCount, 'card')}`,
      turn: inDuel(p.seat),
    })),
  })
  if (!over) return v
  const best = Math.max(...b.players.map((p) => p.matchScore))
  return finish(v, winners.length ? winners : b.players.filter((p) => p.matchScore === best).map((p) => p.seat))
}

type Sided = { id: string; seat: number; teamId: 'A' | 'B' | null }
const sideOf = (p: Sided, i: number) => (p.teamId ? (p.teamId === 'A' ? 0 : 1) : i)
const winningSeats = (b: { players: Sided[]; winnerId: string | null; winnerTeamId: 'A' | 'B' | null }) =>
  b.players.filter((p) => (b.winnerTeamId ? p.teamId === b.winnerTeamId : p.id === b.winnerId)).map((p) => p.seat)

function battleFleetView(raw: string): ObserverView {
  const b = decodeBattleFleetPublicBoard(raw)
  const teams = b.mode === 'teams'
  const battle = b.phase === 'battle'
  const seas = teams
    ? (['A', 'B'] as const).map((id, side) => ({ rect: teamTerritory(id), side, out: b.players.some((p) => p.teamId === id && p.eliminated) }))
    : b.players.map((p, side) => ({ rect: ffaTerritory(side, b.playerCount), side, out: p.eliminated }))
  const turn = b.players.find((p) => p.id === b.turnPlayerId)
  const v = view({
    game: 'Battle Fleet',
    facts: [teams ? 'Two teams' : 'Free for all', plural(b.marks.length, 'shot')],
    headline: battle ? `${turn?.name ?? b.turnName}'s turn` : 'Placing fleets',
    detail: battle ? 'Choosing where to fire' : 'The battle starts when everyone is ready',
    map: {
      kind: 'fleet',
      seas: seas.flatMap(({ rect: r, side, out }) => (r ? [{ x: r.x0, y: r.y0, w: r.width, h: r.height, side, out }] : [])),
      marks: b.marks,
    },
    note: /'s turn\.?$/.test(b.lastMessage) ? '' : b.lastMessage,
    players: b.players.map((p, i) => ({
      seat: p.seat,
      name: p.name,
      score: String(p.shipsLeft),
      unit: p.shipsLeft === 1 ? 'ship left' : 'ships left',
      detail: [p.teamId ? `Team ${p.teamId}` : '', p.eliminated ? 'Fleet lost' : `Sank ${p.shipsSunk}`, plural(p.hits, 'hit')].filter(Boolean).join(' · '),
      turn: battle && p.id === b.turnPlayerId,
      out: p.eliminated,
      side: sideOf(p, i),
    })),
  })
  return b.phase === 'gameEnd' ? finish(v, winningSeats(b), teams) : v
}

const CROSSROADS = buildCrossroadsMap()
const WARFRONT_DOING: Partial<Record<WarfrontPhase | 'idle', string>> = {
  income: 'Collecting income',
  buy: 'Buying units',
  ranged: 'Choosing a ranged attack',
  move: 'Moving and attacking',
}

function warfrontView(raw: string): ObserverView {
  const b = decodeWarfrontPublicBoard(raw)
  const teams = b.align === 'teams'
  const sides = new Map(b.players.map((p, i) => [p.seat, sideOf(p, i)]))
  const held = (seat: number) => b.zones.filter((z) => z.ownerSeat === seat).length
  const v = view({
    game: 'Warfront',
    facts: [b.theater === 'sea' ? 'Sea' : 'Land', teams ? 'Two teams' : 'Free for all', `Round ${b.round}`, `First to ${VP_TO_WIN} points`],
    headline: `${b.turnName}'s turn`,
    detail: WARFRONT_DOING[b.phase] ?? '',
    map: {
      kind: 'zones',
      spots: b.zones.flatMap((z, i) => {
        const at = CROSSROADS.layout[i]
        return at ? [{ ...at, side: sides.get(z.ownerSeat) ?? -1, facility: z.facility, units: z.stackN }] : []
      }),
      links: CROSSROADS.adj.flatMap((near, a) => near.filter((n) => n > a).map((n): [number, number] => [a, n])),
    },
    // Zones carry no numbers on this map.
    note: /\bincome\b/i.test(b.lastMessage) ? '' : b.lastMessage.replace(/\bzone \d+/, 'a zone'),
    players: b.players.map((p, i) => ({
      seat: p.seat,
      name: p.name,
      score: String(p.vp),
      unit: p.vp === 1 ? 'point' : 'points',
      detail: [p.teamId ? `Team ${p.teamId}` : '', p.eliminated ? 'Out' : plural(held(p.seat), 'zone'), `${p.pp} to spend`].filter(Boolean).join(' · '),
      turn: p.id === b.turnPlayerId,
      out: p.eliminated,
      side: sideOf(p, i),
    })),
  })
  return b.phase === 'gameEnd' ? finish(v, winningSeats(b), teams) : v
}

/** Turn whatever the table is holding into one screen, or null when there is no game to show. */
export function readTable(raw: string): TableScreen | null {
  const { board, winners } = splitWinners(raw)
  const text = shortNames(board)
  if (!text || /^[A-Z0-9]+~0~$/.test(text)) return null
  const plain = (family: GameFamily, v: ObserverView | null): TableScreen | null =>
    v ? { family, view: v, over: v.final != null } : null

  if (isWarfrontBoardPayload(text)) return plain('warfront', warfrontView(text))
  if (isRowShamBoBoardPayload(text)) return plain('rowshambo', rowShamBoView(text, winners))
  if (isBattleFleetBoardPayload(text)) return plain('battlefleet', battleFleetView(text))
  if (isGreedyBoardPayload(text)) return plain('greedy', greedyView(text, winners))
  if (isDominoBoardPayload(text)) return plain('dominoes', dominoView(text, winners))
  if (isHitStayBoardPayload(text)) return plain('hitstay', hitStayView(text, winners))
  if (isCodeMasterBoardPayload(text)) return plain('codemaster', codeMasterView(text, winners))
  if (isYotsyBoardPayload(text)) return plain('yotsy', yotsyView(text, winners))
  if (isPhaseItBoardPayload(text)) return plain('phaseit', phaseItView(text, winners))
  if (isSkippoBoardPayload(text)) return plain('skippo', skippoView(text, winners))
  if (isIchiBoardPayload(text)) return plain('ichi', ichiView(text, winners))
  if (isTrickBoardPayload(text)) return plain('trick', trickView(text, winners))
  if (isRummyBoardPayload(text)) return plain('rummy', rummyView(text, winners))
  const canasta = decodePublicBoard(text)
  if (!canasta.live) return null
  const v = canastaView(canasta, winners)
  return { family: 'canasta', view: v, canasta, over: v.final != null }
}
