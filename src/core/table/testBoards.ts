/** One live and one finished table board per game, built with the real engines. Used by tests only. */
import { codeMasterSnapshot, dominoSnapshot, greedySnapshot, hitStaySnapshot } from '../../sl/tableSync'
import { battleFleetPublicBoardFromState, encodeBattleFleetPublicBoard } from '../battlefleet/publicBoard'
import { applyBattleFleetMove } from '../battlefleet/rules'
import { createBattleFleetMatch } from '../battlefleet/state'
import { makeCard, type Rank, type Suit } from '../cards'
import { createCodeMasterMatch } from '../codemaster/state'
import type { CodeMasterState } from '../codemaster/types'
import { dominoBotMove } from '../dominoes/bot'
import { applyDominoMove, createDominoes } from '../dominoes/engine'
import type { DominoState, DominoVariant } from '../dominoes/types'
import type { GameFamily } from '../family'
import { createGreedy, type GreedyState } from '../greedy/engine'
import { addExtraBot, createLobby, fillBots, startMatch, type EngineState } from '../hitstay/gameEngine'
import { encodeIchiPublicBoard, ichiPublicBoardFromState } from '../ichi/publicBoard'
import { createIchiMatch } from '../ichi/state'
import { encodePhaseItPublicBoard, phaseItPublicBoardFromState } from '../phaseit/publicBoard'
import { createPhaseItMatch } from '../phaseit/state'
import { encodePublicBoard, publicBoardFromMatch } from '../publicBoard'
import { encodeRowShamBoPublicBoard, rowShamBoPublicBoardFromState } from '../rowshambo/publicBoard'
import { createRowShamBoMatch } from '../rowshambo/state'
import { encodeRummyPublicBoard, rummyPublicBoardFromState } from '../rummy/publicBoard'
import { createRummyMatch } from '../rummy/state'
import { encodeSkippoPublicBoard, skippoPublicBoardFromState } from '../skippo/publicBoard'
import { createSkippoMatch } from '../skippo/state'
import { createMatch } from '../state'
import { encodeTrickPublicBoard, trickPublicBoardFromState } from '../trick/publicBoard'
import { createTrickMatch } from '../trick/state'
import { encodeWarfrontPublicBoard, warfrontPublicBoardFromState } from '../warfront/publicBoard'
import { createWarfrontMatch } from '../warfront/state'
import { encodeYotsyPublicBoard, yotsyPublicBoardFromState } from '../yotsy/publicBoard'
import { createYotsyMatch } from '../yotsy/state'
import { withWinners } from './winners'

export const NAMES = ['Nibbler Resident', 'Marisol', 'Brass', 'Lamplighter']
const BOTS = [false, true, true, true]
const cards = (suit: Suit, ranks: Rank[]) => ranks.map((r, i) => makeCard(0, suit, r, i))

export function greedyMidTurn(): GreedyState {
  const s = createGreedy(
    NAMES.map((name, seat) => ({ id: `p${seat}`, name, seat, isBot: seat > 0 })),
    { target: 10000, barrier: true },
  )
  const step = (values: number[], points: number, label: string) => ({
    dice: values.map((value) => ({ value, crazy: false, wild: false })),
    points,
    label,
  })
  return {
    ...s,
    round: 4,
    current: 1,
    phase: 'pick',
    players: s.players.map((p, i) => ({ ...p, score: [4350, 6100, 0, 2800][i]!, onBoard: i !== 2 })),
    dice: [4, 4, 4, 1, 5, 2].map((value, id) => ({ id, value, kept: id < 3, picked: id === 3 })),
    turnScore: 400,
    steps: [step([4, 4, 4], 400, 'Three 4s')],
    turns: [{ seq: 1, playerId: 'p0', result: 'bank', points: 650, steps: [step([5, 5, 5], 500, 'Three 5s'), step([1, 5], 150, 'One 1 + One 5')] }],
  }
}

/** A domino match with bots in every seat, stopped after `moves` moves or at the end. */
export function dominoMatch(variant: DominoVariant, moves: number, seed = 7): DominoState {
  let a = seed
  const rng = () => (a = (a * 16807) % 2147483647) / 2147483647
  let s = createDominoes(NAMES.map((name, seat) => ({ id: `p${seat}`, name, seat, isBot: seat > 0 })), { variant }, rng)
  for (let i = 0; i < moves && s.phase !== 'over'; i++) {
    const r = applyDominoMove(s, dominoBotMove(s), rng)
    if (!r.ok) throw new Error(r.error)
    s = r.state
  }
  return s
}

export function hitStayMatch(): EngineState {
  const must = (r: { ok: true; state: EngineState } | { ok: false; error: string }) => {
    if (!r.ok) throw new Error(r.error)
    return r.state
  }
  let s = must(fillBots(createLobby('t', 'you', 'Nibbler Resident'), 4))
  s = must(addExtraBot(s, 'Fifth Bot'))
  s = must(startMatch(s, () => 0.4, 0))
  const hands = [
    [7, 3],
    [2, 4, 1],
    [6, 5],
    [-1, 3, 4],
    [1, 1],
  ]
  return {
    ...s,
    phase: 'HIT_STAY',
    targetLimit: 9,
    pot: 17,
    activeSeat: 1,
    players: s.players.map((p, i) => ({
      ...p,
      folded: i === 4,
      stayed: i === 0,
      hasRevealedInitial: true,
      hand: hands[i]!.map((value, n) => ({ id: `${i}-${n}`, value, isPublic: n !== 1 })),
    })),
  }
}

export function codeMasterMatch(): CodeMasterState {
  const s = createCodeMasterMatch(NAMES.slice(0, 3), BOTS.slice(0, 3), 'classic', 5)
  return {
    ...s,
    secret: ['orange', 'purple', 'green', 'red'],
    current: 0,
    lastMessage: 'Brass: 1 black, 2 white.',
    players: s.players.map((p, i) => ({
      ...p,
      guesses:
        i === 0
          ? [
              { code: ['red', 'blue', 'green', 'yellow'], exact: 1, near: 1 },
              { code: ['purple', 'orange', 'green', 'blue'], exact: 1, near: 2 },
            ]
          : [{ code: ['yellow', 'purple', 'green', 'blue'], exact: 2, near: 0 }],
    })),
  }
}

export function sampleBoards(): Record<GameFamily, { live: string; over: string }> {
  const canasta = createMatch({ variant: 'handAndFoot', names: NAMES, humans: [true, false, false, false], seed: 42 })
  canasta.teams[0]!.score = 3420
  canasta.teams[1]!.score = 2875
  canasta.teams[0]!.melds = [
    { rank: 'K', cards: [...cards('H', ['K', 'K', 'K', 'K']), ...cards('S', ['K', 'K', 'K'])], closed: true },
    { rank: '9', cards: cards('D', ['9', '9', '9', '9', '2']), closed: false },
  ]
  canasta.teams[1]!.melds = [
    { rank: 'A', cards: cards('C', ['A', 'A', 'A']), closed: false },
    { rank: '7', cards: [...cards('D', ['7', '7', '7', '7', '7', '2']), ...cards('C', ['7'])], closed: true },
    { rank: 'J', cards: cards('H', ['J', 'J', 'J', 'J']), closed: false },
  ]
  canasta.discard = cards('H', ['5', 'Q'])
  canasta.phase = 'awaitingPlay'
  canasta.lastMessage = 'Marisol melded three aces.'
  const canastaOver = { ...canasta, phase: 'matchEnd' as const, winnerTeam: 0, lastMessage: 'Team 1 + 3 win 9,420 to 7,310.' }

  const rummy = createRummyMatch(NAMES, BOTS, 'rummy500', 3)
  rummy.phase = 'discard'
  rummy.players.forEach((p, i) => (p.score = [215, 180, 95, 310][i]!))
  rummy.players[0]!.melds = [
    { id: 'm1', kind: 'run', cards: cards('H', ['4', '5', '6', '7']) },
    { id: 'm2', kind: 'set', cards: (['H', 'S', 'D'] as Suit[]).map((s, i) => makeCard(1, s, 'Q', i)) },
  ] as (typeof rummy.players)[number]['melds']
  rummy.players[3]!.melds = [
    { id: 'm3', kind: 'run', cards: cards('C', ['9', '10', 'J']) },
  ] as (typeof rummy.players)[number]['melds']

  const trick = createTrickMatch(NAMES, BOTS, 'spades', 4)
  trick.phase = 'play'
  trick.trump = 'S'
  trick.playerBids = [3, 4, 2, 3]
  trick.tricksTaken = [2, 1, 1, 0]
  trick.current = 3
  trick.players.forEach((p, i) => (p.score = i % 2 ? 188 : 142))
  trick.trick = [
    { seat: 0, card: makeCard(0, 'D', 'K', 0) },
    { seat: 1, card: makeCard(0, 'D', '4', 1) },
    { seat: 2, card: makeCard(0, 'S', '2', 2) },
  ]

  const ichi = createIchiMatch(NAMES, BOTS, 'classic', 5)
  ichi.players.forEach((p, i) => (p.score = [120, 45, 210, 80][i]!))
  const skippo = createSkippoMatch(NAMES, BOTS, 'classic', 6)
  for (const [i, rank] of ([3, 8] as const).entries()) skippo.builders[i] = { cards: [{ id: `b${i}`, rank }], next: i ? 9 : 4 }
  const phaseit = createPhaseItMatch(NAMES, BOTS, 'classic', 7)
  phaseit.players.forEach((p, i) => {
    p.phase = [3, 2, 4, 1][i]!
    p.phaseDown = i === 2
    p.score = [85, 140, 60, 205][i]!
  })
  const yotsy = createYotsyMatch(NAMES, BOTS, 'classic', 8)
  yotsy.hasRolled = true
  yotsy.rollsLeft = 1
  yotsy.dice.forEach((d, i) => (d.value = [6, 6, 2, 6, 3][i]!))
  const rowshambo = createRowShamBoMatch(NAMES, BOTS, 'classic', 100, 9)

  let bf = createBattleFleetMatch(NAMES.slice(0, 2), [false, true], 'ffa', 'easy', 9)
  for (const playerId of ['p0', 'p1']) {
    for (const type of ['randomPlace', 'confirmFleet'] as const) {
      const r = applyBattleFleetMove(bf, { type, playerId })
      if (!r.ok) throw new Error(r.error)
      bf = r.state
    }
  }
  const wf = createWarfrontMatch(NAMES, BOTS, 'land', 'ffa', 'normal', 5)

  const greedy = greedyMidTurn()
  const greedyOver: GreedyState = {
    ...greedy,
    phase: 'over',
    winners: ['p1'],
    players: greedy.players.map((p, i) => ({ ...p, score: [9100, 11250, 4300, 7800][i]!, onBoard: true })),
  }
  const hitstay = hitStayMatch()
  const hitstayOver: EngineState = {
    ...hitstay,
    phase: 'GAME_OVER',
    activeSeat: null,
    lastWinners: [{ seatIndex: 0, amount: 150, reason: 'Last player with chips' }],
  }
  const cm = codeMasterMatch()
  const cmOver: CodeMasterState = { ...cm, phase: 'gameEnd', winnerId: cm.players[0]!.id, lastMessage: 'Nibbler cracked the code!' }

  const end = <T extends { phase: unknown }>(s: T) => ({ ...s, phase: 'matchEnd' as const })
  return {
    canasta: {
      live: encodePublicBoard(publicBoardFromMatch(canasta)),
      over: withWinners(encodePublicBoard(publicBoardFromMatch(canastaOver)), [0, 2]),
    },
    rummy: {
      live: encodeRummyPublicBoard(rummyPublicBoardFromState(rummy)),
      over: withWinners(encodeRummyPublicBoard(rummyPublicBoardFromState(end(rummy))), [3]),
    },
    trick: {
      live: encodeTrickPublicBoard(trickPublicBoardFromState(trick)),
      over: withWinners(encodeTrickPublicBoard(trickPublicBoardFromState(end(trick))), [1, 3]),
    },
    ichi: {
      live: encodeIchiPublicBoard(ichiPublicBoardFromState(ichi)),
      over: withWinners(encodeIchiPublicBoard(ichiPublicBoardFromState(end(ichi))), [2]),
    },
    skippo: {
      live: encodeSkippoPublicBoard(skippoPublicBoardFromState(skippo)),
      over: withWinners(encodeSkippoPublicBoard(skippoPublicBoardFromState(end(skippo))), [0]),
    },
    phaseit: {
      live: encodePhaseItPublicBoard(phaseItPublicBoardFromState(phaseit)),
      over: withWinners(encodePhaseItPublicBoard(phaseItPublicBoardFromState(end(phaseit))), [2]),
    },
    yotsy: {
      live: encodeYotsyPublicBoard(yotsyPublicBoardFromState(yotsy)),
      over: withWinners(encodeYotsyPublicBoard(yotsyPublicBoardFromState(end(yotsy))), [0]),
    },
    rowshambo: {
      live: encodeRowShamBoPublicBoard(rowShamBoPublicBoardFromState(rowshambo)),
      over: withWinners(encodeRowShamBoPublicBoard(rowShamBoPublicBoardFromState(end(rowshambo))), [1]),
    },
    battlefleet: {
      live: encodeBattleFleetPublicBoard(battleFleetPublicBoardFromState(bf)),
      over: encodeBattleFleetPublicBoard(
        battleFleetPublicBoardFromState({ ...bf, phase: 'gameEnd', winnerId: 'p0', lastMessage: 'Nibbler wins!' }),
      ),
    },
    warfront: {
      live: encodeWarfrontPublicBoard(warfrontPublicBoardFromState(wf)),
      over: encodeWarfrontPublicBoard(
        warfrontPublicBoardFromState({ ...wf, phase: 'gameEnd', winnerId: wf.players[0]!.id, lastMessage: 'Nibbler wins by VP!' }),
      ),
    },
    greedy: { live: greedySnapshot(greedy, 0).board, over: greedySnapshot(greedyOver, 0).board },
    dominoes: { live: dominoSnapshot(dominoMatch('fives', 14), 0).board, over: dominoSnapshot(dominoMatch('fives', 9999), 0).board },
    hitstay: { live: hitStaySnapshot(hitstay, 0).board, over: hitStaySnapshot(hitstayOver, 0).board },
    codemaster: { live: codeMasterSnapshot(cm, 0).board, over: codeMasterSnapshot(cmOver, 0).board },
  }
}
