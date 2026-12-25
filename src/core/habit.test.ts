import { expect, test } from 'vitest'
import { Habit } from './habit'
import { createRng } from './rng'

/** Swings home from the right to the left at these heights, with a rest after each. Returns after which swing the arm is worn. */
function swings(heights: number[], slope = 0): number | null {
  const habit = new Habit(0)
  for (const [i, y] of heights.entries()) {
    for (let step = 0; step <= 12; step++) habit.follow({ x: 650 - step * 18, y: y + step * slope }, 1 / 60)
    for (let step = 0; step < 24; step++) habit.follow(null, 1 / 60)
    if (habit.worn) return i + 1
  }
  return null
}

test('the same swing again and again wears out, also with rests', () => {
  expect(swings(Array(8).fill(400))).toBeLessThanOrEqual(5)
})

test('a few heights in turn wear out too', () => {
  expect(swings(Array.from({ length: 18 }, (_, i) => [300, 380, 460][i % 3]!))).not.toBeNull()
})

test('swings at different heights do not', () => {
  expect(swings([400, 330, 460, 280, 370, 510, 430, 300])).toBeNull()
})

test('a new way makes it fresh again', () => {
  const habit = new Habit(1)
  const swing = (y: number) => {
    for (let step = 0; step <= 12; step++) habit.follow({ x: 650 + step * 18, y }, 1 / 60)
    habit.follow(null, 1 / 60)
  }
  for (let i = 0; i < 6; i++) swing(400)
  expect(habit.worn).toBe(true)
  swing(300)
  expect(habit.worn).toBe(false)
})

test('moving toward the rival or up and down never counts', () => {
  const habit = new Habit(0)
  const random = createRng(1)
  for (let i = 0; i < 2000; i++) {
    const at = i % 20
    if (at === 0) habit.follow(null, 1 / 60)
    else habit.follow({ x: 400 + at * 15, y: 400 + random() }, 1 / 60)
  }
  expect(habit.worn).toBe(false)
})
