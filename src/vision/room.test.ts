import { expect, test } from 'vitest'
import { GRID } from '../contracts'
import { Backdrop, averageRoom, compare, movement } from './room'

/** A wall with stripes, at a brightness, with an optional dark body in the middle. */
function shot(light = 1, body = false, shift = 0): Uint8ClampedArray {
  const picture = new Uint8ClampedArray(GRID.length * 4)
  for (let i = 0; i < GRID.length; i++) {
    const x = (i % GRID.width) + shift
    const v = x % 16 < 8 ? 160 : 90
    const inBody = body && Math.abs(x - 80) < 15
    picture.set(inBody ? [30 * light, 60 * light, 110 * light, 255] : [v * light, v * 0.9 * light, v * 0.8 * light, 255], i * 4)
  }
  return picture
}
const learned = () => averageRoom([shot(), shot(), shot()])
const share = (values: Float32Array) => values.reduce((sum, v) => sum + (v > 0.5 ? 1 : 0), 0) / values.length

test('finds what was not there before', () => {
  const { different, mismatch } = compare(shot(1, true), learned(), null)
  expect(share(different)).toBeCloseTo(29 / 160, 2)
  expect(mismatch).toBeCloseTo(29 / 160, 2)
})
test.each([0.5, 0.8, 1.4])('brightness times %f is not a change', (light) => {
  expect(share(compare(shot(light), learned(), null).different)).toBe(0)
  expect(share(compare(shot(light, true), learned(), null).different)).toBeCloseTo(29 / 160, 1)
})
test('a moved camera no longer matches', () => {
  expect(compare(shot(1, false, 5), learned(), null).mismatch).toBeGreaterThan(0.35)
})
test('movement between two pictures', () => {
  expect(movement(shot(), shot())).toBe(0)
  expect(movement(shot(), shot(1, true))).toBeGreaterThan(0.05)
})

/** A wall that was seen for a second, and then the camera was gone for a moment. */
function reopened(): Backdrop {
  const backdrop = new Backdrop()
  for (let k = 0; k < 30; k++) backdrop.look(shot(), new Float32Array(GRID.length), 1 / 30)
  backdrop.reopen()
  return backdrop
}
test('after a break an arm that goes up at once is not taken for a part of the wall', () => {
  const arm = shot()
  arm.set(shot(1, true).subarray(0, GRID.width * 40 * 4))
  const backdrop = reopened()
  for (let k = 0; k < 30; k++) expect(share(backdrop.look(arm, new Float32Array(GRID.length), 1 / 30).different)).toBeCloseTo((29 / 160) * (40 / GRID.height), 2)
})
test('after a break in which the camera was moved the wall is learned again', () => {
  expect(share(reopened().look(shot(1, false, 5), new Float32Array(GRID.length), 1 / 30).different)).toBe(0)
})
