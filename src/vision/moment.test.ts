import { expect, test } from 'vitest'
import { createMoments } from './moment'

const PICTURE = 1000 / 30

test('pictures that reach the page late keep the distance at which they were taken', () => {
  const at = createMoments()
  const late = [0, 3, 0, 9, 1, 0, 14, 0]
  const times = late.map((ms, i) => at(5_000_000 + i * PICTURE * 1000, 1000 + i * PICTURE + ms))
  for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo(PICTURE, 0)
})

test('a picture is never taken after it arrived, and a late first one is put right', () => {
  const at = createMoments()
  expect(at(0, 1020)).toBe(1020)
  expect(at(PICTURE * 1000, 1000 + PICTURE)).toBeCloseTo(1000 + PICTURE)
  expect(at(PICTURE * 2000, 1010 + PICTURE * 2)).toBeCloseTo(1000 + PICTURE * 2, 0)
})

test('a camera clock that runs a little slow is followed for a whole day', () => {
  const at = createMoments()
  let worst = 0
  for (let i = 0; i < 30 * 3600; i++) {
    const arrived = 1000 + i * PICTURE
    worst = Math.max(worst, arrived - at(i * PICTURE * 999.9, arrived))
  }
  expect(worst).toBeLessThan(1)
})

test('a clock that jumps, as after sleep, starts over', () => {
  const at = createMoments()
  at(0, 1000)
  expect(at(PICTURE * 1000, 60_000)).toBe(60_000)
  expect(at(-7_000_000, 60_033)).toBe(60_033)
})

test('times never go back when the count of the camera makes a small jump, or pictures would be left out until they catch up', () => {
  for (const [once, after] of [[400, 0], [0, -300]] as const) {
    const at = createMoments()
    let last = 0
    for (let i = 0; i < 40; i++) {
      const arrived = 1000 + i * PICTURE
      const jump = i === 20 ? once : i > 20 ? after : 0
      const time = at((i * PICTURE + jump) * 1000, arrived)
      expect(time).toBeGreaterThan(last)
      expect(arrived - time).toBeLessThan(1)
      last = time
    }
  }
})
