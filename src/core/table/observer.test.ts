import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GAME_FAMILIES } from '../family'
import { codeMasterSnapshot, createTableSync, greedySnapshot, hitStaySnapshot } from '../../sl/tableSync'
import { projectForViewer } from '../hitstay/sanitizer'
import { decodeHitStayPublicBoard } from '../hitstay/publicBoard'
import { encodeRowShamBoPublicBoard, rowShamBoPublicBoardFromState } from '../rowshambo/publicBoard'
import { createRowShamBoMatch } from '../rowshambo/state'
import { readTable, type ObserverView } from './observer'
import { codeMasterMatch, greedyMidTurn, hitStayMatch, sampleBoards } from './testBoards'

const boards = sampleBoards()

function viewOf(raw: string): ObserverView {
  const s = readTable(raw)
  if (!s) throw new Error('no observer view')
  return s.view
}

describe('tabletop screen', () => {
  it.each(GAME_FAMILIES)('%s shows as itself while playing and after the match', (family) => {
    const live = readTable(boards[family].live)
    expect(live?.family).toBe(family)
    expect(live?.over).toBe(false)
    const over = readTable(boards[family].over)
    expect(over?.family).toBe(family)
    expect(over?.over).toBe(true)
  })

  it.each(GAME_FAMILIES)('%s fits in what the table can store', (family) => {
    for (const raw of Object.values(boards[family])) {
      expect(raw.length).toBeLessThan(1500)
      expect(raw).not.toContain('|')
    }
  })

  it('names the winner and keeps the final scores', () => {
    const v = viewOf(boards.greedy.over)
    expect(v.final?.title).toBe('Marisol wins!')
    expect(v.players.map((p) => p.score)).toEqual(['9,100', '11,250', '4,300', '7,800'])
    expect(viewOf(boards.trick.over).final?.title).toBe('Marisol & Lamplighter win!')
    expect(viewOf(boards.canasta.over).final?.title).toBe('Nibbler & Brass win!')
  })

  it('has nothing to show for an empty or idle table', () => {
    for (const raw of ['', 'Y1~0~', 'W1~0~', '1~0~c~1~5000~i~-~0~0~0~--~^^0:0:0:;0:0:0:']) expect(readTable(raw)).toBeNull()
  })

  it('shows Greedy dice, points at risk and how they were made', () => {
    const v = viewOf(boards.greedy.live)
    expect(v.headline).toBe("Marisol's turn")
    expect(v.tally?.value).toBe('500')
    expect(v.steps.map((s) => s.points)).toEqual([400, 100])
    expect(v.groups[0]!.items.map((i) => (i.kind === 'die' ? i.value : 0))).toEqual([4, 4, 4, 1, 5, 2])
    const ready = viewOf(greedySnapshot({ ...greedyMidTurn(), phase: 'ready', steps: [] }, 0).board)
    expect(ready.tally).toMatchObject({ label: 'Nibbler banked', value: '+650' })
  })
})

describe('picture boards', () => {
  it('draws Warfront on its real map, with who holds each zone', () => {
    const v = viewOf(boards.warfront.live)
    if (v.map?.kind !== 'zones') throw new Error('no map')
    expect(v.map.spots).toHaveLength(28)
    expect(v.map.spots[0]).toMatchObject({ x: 0.5, y: 0, side: 0, facility: true, units: 6 })
    expect(v.players.map((p) => p.name)).toEqual(['Nibbler', 'Marisol', 'Brass', 'Lamplighter'])
    expect(viewOf(boards.warfront.over).final?.title).toBe('Nibbler wins!')
  })

  it('gives each Battle Fleet player their own sea', () => {
    const v = viewOf(boards.battlefleet.live)
    if (v.map?.kind !== 'fleet') throw new Error('no map')
    expect(v.map.seas.map((s) => [s.x, s.y])).toEqual([[0, 0], [10, 10]])
    expect(viewOf(boards.battlefleet.over).final?.title).toBe('Nibbler wins!')
  })

  it('says who won a Row! Sham! Bo! duel and with what', () => {
    const s = createRowShamBoMatch(['Ann', 'Bo', 'Cy'], [false, true, true], 'classic', 100, 9)
    const board = rowShamBoPublicBoardFromState(s)
    const v = viewOf(
      encodeRowShamBoPublicBoard({
        ...board,
        phase: 'resolve',
        tablePlays: ['rock', 'scissors', 'down', null],
        duel: { stepIndex: 0, subphase: 'result', outcome: 'nextWin', contestedSeats: [1], nextSeat: 0 },
      }),
    )
    expect(v.headline).toBe('Ann beats Bo')
    expect(v.detail).toBe('Rock beats Scissors')
    expect(v.groups[0]!.items.map((i) => (i.kind === 'sign' ? i.result : ''))).toEqual(['win', 'lose', undefined])
  })
})

describe('hidden information', () => {
  it("never puts a hidden Hit, Stay card on the table, even from the host's own view", () => {
    const state = hitStayMatch()
    for (const s of [state, projectForViewer(state, 'you')]) {
      const b = decodeHitStayPublicBoard(hitStaySnapshot(s, 0).board)!
      expect(b.players.map((p) => p.cards[1])).toEqual([null, null, null, null, null])
      expect(b.players[0]!.cards[0]).toBe(7)
    }
  })

  it('keeps a folded hand hidden at the showdown', () => {
    const b = decodeHitStayPublicBoard(hitStaySnapshot({ ...hitStayMatch(), phase: 'SHOWDOWN' }, 0).board)!
    expect(b.players[0]!.cards).toEqual([7, 3])
    expect(b.players[4]!.cards).toEqual([1, null])
  })

  it("sends neither the secret code nor rivals' guesses until the match ends", () => {
    const wire = codeMasterSnapshot(codeMasterMatch(), 0).board
    expect(wire).not.toContain('opgr')
    expect(wire).not.toContain('ypgb')
    expect(boards.codemaster.over).toContain('opgr')
  })
})

describe('solo seats', () => {
  it('puts the player in the chair they are sitting in', () => {
    const snap = greedySnapshot(greedyMidTurn(), 2, 'p0')
    expect(snap.names).toEqual(['Marisol', 'Brass', 'Nibbler Resident', 'Lamplighter'])
    expect(snap.scores).toEqual([6100, 0, 4350, 2800])
    expect(snap.turnSeat).toBe(0)
  })
})

vi.mock('../../sl/tableApi', () => ({
  tableEvent: vi.fn(async () => ({ ok: true })),
  tableSetNames: vi.fn(async () => ({ ok: true })),
  tableSetBoard: vi.fn(async () => ({ ok: true })),
}))

describe('table sync', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends only changes, and retries a board the table missed', async () => {
    const api = await import('../../sl/tableApi')
    const setBoard = vi.mocked(api.tableSetBoard)
    setBoard.mockClear()
    setBoard.mockResolvedValueOnce({ ok: false })
    const sync = createTableSync((board: string) => ({ names: ['A', '', '', ''], scores: [1, 0, 0, 0], turnSeat: 0, board }))
    const to = { slCap: 'cap', uid: 'u', seat: 0 }
    sync.sync('one', to)
    await vi.advanceTimersByTimeAsync(400)
    expect(setBoard).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(setBoard).toHaveBeenCalledTimes(2)
    sync.sync('one', to)
    await vi.advanceTimersByTimeAsync(400)
    expect(setBoard).toHaveBeenCalledTimes(2)
    expect(vi.mocked(api.tableSetNames)).toHaveBeenCalledTimes(1)
    sync.reset()
    sync.sync('one', to)
    await vi.advanceTimersByTimeAsync(400)
    expect(setBoard).toHaveBeenCalledTimes(3)
  })
})
