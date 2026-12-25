import { expect, test } from 'vitest'
import { TUNE } from '../../src/core/tune'
import { MATCH_CHECKS, share, wins } from './checks.mts'
import { playMatch, playNumber, playRound, type Round, type Setting } from './play.mts'

/**
 * A few seconds of tools/sim.mts, always with the same seeds. The limits leave room for the few rounds:
 * they catch a rule that broke, not a small change of balance.
 */
const rounds = (setting: Setting, count: number, seed = 1) => Array.from({ length: count }, (_, i) => playNumber(setting, seed, i) as Round)

test('the same seed gives the same round', () => {
  const setting: Setting = { players: ['ordinary', 'visitor'] }
  expect(playRound(setting, 3, 9, false)).toEqual(playRound(setting, 3, 9, false))
})

test.each(['circle 1.2 0.6/0.3', 'loose circle 1.2 0.6/0.3', 'circle 1.8 0.3/0.3', 'chop 330 0.15/0.4', 'swipe 1.2 0.6/0.3'])('a blind hand loses to the default computer: %s', (hand) => {
  expect(wins(rounds({ players: [hand, 'computer'], rounds: [1, 2, 3] }, 30))).toBeLessThan(0.4)
})

test('a visitor has a chance against the default computer and rarely tires', () => {
  const played = rounds({ players: ['visitor', 'computer'] }, 60)
  expect(wins(played)).toBeGreaterThan(0.2)
  expect(wins(played)).toBeLessThan(0.65)
  expect(played.reduce((sum, round) => sum + round.tired[0], 0) / played.length).toBeLessThan(0.1)
})

test('sparks and embers matter in the first 5 seconds', () => {
  const played = rounds({ players: ['ordinary', 'ordinary'], rounds: [1] }, 40)
  expect(share(played, (round) => round.firstScore < 5)).toBeGreaterThan(0.9)
  expect(share(played, (round) => round.firstEmber < 5)).toBeGreaterThan(0.5)
})

test('the bomb pays the winner often, but not always', () => {
  const played = rounds({ players: ['ordinary', 'ordinary'], rounds: [3] }, 60).filter((round) => round.bomb)
  const rate = share(played, (round) => round.bomb === round.won)
  expect(rate).toBeGreaterThan(0.55)
  expect(rate).toBeLessThan(0.9)
  expect(TUNE.bombFrom).toBeLessThan(TUNE.round - 5)
})

test('a first game shows embers and a crown hit', () => {
  const played = Array.from({ length: 30 }, (_, i) => playMatch({ players: ['visitor', 'computer'], match: true }, 500 + i * 101, i % 2 === 1))
  for (const { rounds: list } of played) expect(list.length === 2 || list.length === 3).toBe(true)
  for (const check of MATCH_CHECKS.filter(({ text }) => text.startsWith('first game: '))) expect(check.measure(() => played), check.text).toBeGreaterThan(0.4)
})
