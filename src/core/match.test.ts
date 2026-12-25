import { expect, test } from 'vitest'
import type { RoundOutcome, Side } from '../contracts'
import { createMatch } from './match'

const won = (winner: Side | null): RoundOutcome => ({ score: winner === null ? [0, 0] : winner ? [3, 9] : [9, 3], winner, players: ['person', 'computer'], poses: [null, null] })
const noCoin = () => {
  throw new Error('no coin needed')
}

test('two rounds in a row end the game', () => {
  const match = createMatch(noCoin)
  expect(match.state()).toEqual({ round: 1, wins: [0, 0], winner: null, rounds: [] })
  expect(match.add(won(1))).toMatchObject({ round: 2, wins: [0, 1], winner: null })
  expect(match.add(won(1))).toMatchObject({ round: 2, wins: [0, 2], winner: 1 })
  const end = match.state()
  expect(match.add(won(0))).toBe(end)
  expect(end.rounds).toHaveLength(2)
})

test('one all leads to round 3', () => {
  const match = createMatch(noCoin)
  match.add(won(0))
  expect(match.add(won(1))).toMatchObject({ round: 3, wins: [1, 1], winner: null })
  expect(match.add(won(0))).toMatchObject({ round: 3, wins: [2, 1], winner: 0 })
})

test('a round without any score is played again once, then a coin decides', () => {
  for (const [coin, side] of [[0.2, 0], [0.8, 1]] as const) {
    const match = createMatch(() => coin)
    const start = match.state()
    const again = match.add(won(null))
    expect(again).toMatchObject({ round: 1, wins: [0, 0], winner: null, rounds: [] })
    expect(again).not.toBe(start)
    expect(match.add(won(null))).toMatchObject({ round: 2, rounds: [{ winner: side }] })
    // The next round has its own second chance
    expect(match.add(won(null)).round).toBe(2)
  }
})

test('earlier states do not change', () => {
  const match = createMatch(noCoin)
  const before = match.state()
  match.add(won(0))
  expect(before).toEqual({ round: 1, wins: [0, 0], winner: null, rounds: [] })
})
