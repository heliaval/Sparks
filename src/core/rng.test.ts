import { expect, test } from 'vitest'
import { createRng } from './rng'

const take = (count: number, next: () => number) => Array.from({ length: count }, next)

test('the same seed repeats and gives the numbers of the prototype', () => {
  // Taken from rng(1) in prototype/spark-duel/game.js.
  expect(take(3, createRng(1))).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522])
  expect(take(50, createRng(99))).toEqual(take(50, createRng(99)))
})

test('different seeds give different rows, also neighbours and the largest seed', () => {
  const rows = [0, 1, 2, 2 ** 32 - 1].map((seed) => take(20, createRng(seed)).join())
  expect(new Set(rows).size).toBe(4)
})

test('numbers stay in range and spread evenly', () => {
  const numbers = take(100_000, createRng(7))
  expect(numbers.every((n) => n >= 0 && n < 1)).toBe(true)
  const tenths = new Array<number>(10).fill(0)
  for (const n of numbers) tenths[Math.floor(n * 10)]!++
  for (const count of tenths) expect(Math.abs(count - 10_000)).toBeLessThan(400)
})

test('the bell curve has a middle of 0 and a spread of 1', () => {
  const { gauss } = createRng(3)
  const numbers = take(100_000, gauss)
  const mean = numbers.reduce((sum, n) => sum + n, 0) / numbers.length
  const spread = Math.sqrt(numbers.reduce((sum, n) => sum + (n - mean) ** 2, 0) / numbers.length)
  expect(mean).toBeCloseTo(0, 1)
  expect(spread).toBeCloseTo(1, 1)
  expect(numbers.every(Number.isFinite)).toBe(true)
})
