// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { MatchResult, PlayerKind } from '../contracts'
import { onNewDay } from './day'
import { createLeaderboard } from './leaderboard'

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
let count = 0
/** A finished game with these best rounds. */
const game = (left: number, right: number, players: [PlayerKind, PlayerKind] = ['person', 'person']): MatchResult => {
  const number = (side: 0 | 1) => (players[side] === 'person' ? 2 * count + side + 1 : null)
  return { id: `game${count++}`, players, numbers: [number(0), number(1)], best: [left, right], wins: [2, 0], winner: 0, endedAt: Date.now() }
}
const scores = (board: { top(limit: number): readonly { score: number }[] }) => board.top(5).map((entry) => entry.score)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ now: at(23) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test('scores are ranked, ties share a place, and the earlier one stays ahead', () => {
  const board = createLeaderboard(localStorage)
  expect(board.top(5)).toEqual([])
  expect(board.add(game(20, 20))).toEqual([1, 1])
  vi.advanceTimersByTime(1000)
  const later = game(24, 20)
  expect(board.add(later)).toEqual([1, 2])
  expect(board.add(game(5, 12, ['person', 'computer']))).toEqual([5, null])
  expect(scores(board)).toEqual([24, 20, 20, 20, 5])
  expect(board.top(4)[3]).toMatchObject({ id: `${later.id}-1` })
  expect(board.top(1)[0]).toEqual({ id: `${later.id}-0`, number: later.numbers[0], side: 0, score: 24, at: later.endedAt })
  expect(board.top(2)).toHaveLength(2)
})

test('saving twice changes nothing, and a restart keeps the day', () => {
  const result = game(9, 3)
  createLeaderboard(localStorage).add(result)
  const again = createLeaderboard(localStorage)
  expect(again.add(result)).toEqual([1, 2])
  expect(scores(again)).toEqual([9, 3])
})

test('two windows see and keep each other’s scores', () => {
  const one = createLeaderboard(localStorage)
  const two = createLeaderboard(localStorage)
  one.add(game(9, 3))
  expect(two.add(game(7, 1))).toEqual([2, 4])
  expect(scores(one)).toEqual([9, 7, 3, 1])
})

test('the list is empty after midnight, and a game over midnight counts for the new day', () => {
  const board = createLeaderboard(localStorage)
  vi.setSystemTime(at(23, 23, 59))
  board.add(game(30, 1))
  vi.setSystemTime(at(24, 0, 1))
  expect(board.top(5)).toEqual([])
  expect(board.add(game(4, 2))).toEqual([1, 2])
})

test('a wrong clock that is put right loses nothing', () => {
  const board = createLeaderboard(localStorage)
  board.add(game(9, 3))
  for (const wrong of [new Date(2031, 0, 1), new Date(2020, 0, 1)]) {
    vi.setSystemTime(wrong)
    board.add(game(50, 40))
    expect(scores(board)).toEqual([50, 40])
    vi.setSystemTime(at(23, 13))
    expect(scores(board)).toEqual([9, 3])
  }
})

test('old days are deleted', () => {
  const board = createLeaderboard(localStorage)
  for (let day = 1; day <= 20; day++) {
    vi.setSystemTime(at(day))
    board.add(game(day, 0))
  }
  expect(localStorage.length).toBe(3)
})

test('damaged and foreign data is left out', () => {
  localStorage.setItem('sparks:score:2026-12-23:a', '{')
  localStorage.setItem('sparks:score:2026-12-23:b', '{"a":1}')
  localStorage.setItem('sparks:score:2026-12-23:c', '[null,1,{"id":"x","number":1,"side":0,"score":"9","at":1},{"id":"x","number":0,"side":0,"score":9,"at":1}]')
  localStorage.setItem('spark-catchers:score:2026-12-23:d', '[{"id":"x","name":"Mika","number":1,"side":0,"score":9,"pose":null,"at":1}]')
  localStorage.setItem('other', 'x')
  const board = createLeaderboard(localStorage)
  expect(board.top(5)).toEqual([])
  expect(board.add(game(4, 2))).toEqual([1, 2])
  expect(localStorage.getItem('other')).toBe('x')
})

test('a full storage makes room from old days, then keeps scores in memory and saves them later', () => {
  const board = createLeaderboard(localStorage)
  vi.setSystemTime(at(22))
  board.add(game(1, 1))
  vi.setSystemTime(at(23))
  const setItem = Storage.prototype.setItem
  let room = 1
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (this.length >= room) throw new DOMException('full', 'QuotaExceededError')
    setItem.call(this, key, value)
  })
  board.add(game(9, 3))
  expect(Object.keys(localStorage)).toEqual([expect.stringContaining('2026-12-23')])
  expect(board.add(game(8, 2))).toEqual([2, 4])
  expect(scores(board)).toEqual([9, 8, 3, 2])
  expect(localStorage.length).toBe(1)
  room = 100
  board.add(game(1, 1))
  expect(full).toHaveBeenCalled()
  expect(localStorage.length).toBe(3)
  expect(scores(createLeaderboard(localStorage))).toEqual([9, 8, 3, 2, 1])
})

test('without any storage the scores last until the window closes', () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })
  const board = createLeaderboard()
  expect(board.add(game(9, 3))).toEqual([1, 2])
  expect(scores(board)).toEqual([9, 3])
})

test('a full booth day stays small', () => {
  const board = createLeaderboard(localStorage)
  for (let i = 0; i < 400; i++) board.add(game(i % 37, i % 23))
  const size = Object.entries({ ...localStorage }).reduce((sum, [key, value]) => sum + key.length + String(value).length, 0)
  expect(size).toBeLessThan(1_000_000)
})

test('a new day is noticed', () => {
  const changed = vi.fn()
  const stop = onNewDay(changed)
  vi.advanceTimersByTime(11 * 3600_000)
  expect(changed).not.toHaveBeenCalled()
  vi.advanceTimersByTime(3601_000)
  expect(changed).toHaveBeenCalledTimes(1)
  stop()
  vi.advanceTimersByTime(48 * 3600_000)
  expect(changed).toHaveBeenCalledTimes(1)
})

test('player numbers count up through the day and are never given twice', () => {
  const board = createLeaderboard(localStorage)
  /** A game as the flow ends it. */
  const end = (window: typeof board, players: [PlayerKind, PlayerKind]) => {
    const number = (kind: PlayerKind) => (kind === 'person' ? window.takeNumber() : null)
    const result: MatchResult = { ...game(3, 2, players), numbers: [number(players[0]), number(players[1])] }
    window.add(result)
    return result.numbers
  }
  expect(end(board, ['person', 'person'])).toEqual([1, 2])
  expect(end(board, ['computer', 'person'])).toEqual([null, 3])
  // After a restart, and in a second window.
  expect(end(createLeaderboard(localStorage), ['person', 'person'])).toEqual([4, 5])
  expect(end(board, ['person', 'computer'])).toEqual([6, null])
  expect(board.top(9).map((entry) => entry.number).sort()).toEqual([1, 2, 3, 4, 5, 6])
  vi.setSystemTime(at(24, 0, 1))
  expect(end(board, ['person', 'person'])).toEqual([1, 2])
  // A clock that was wrong and is put right goes on where that day was.
  vi.setSystemTime(at(23, 13))
  expect(board.takeNumber()).toBe(7)
})

test('player numbers count up without any storage too', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })
  const board = createLeaderboard(localStorage)
  expect([board.takeNumber(), board.takeNumber()]).toEqual([1, 2])
  board.add({ ...game(4, 1), numbers: [1, 2] })
  expect(board.takeNumber()).toBe(3)
})
