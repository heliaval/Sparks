import { expect, test } from 'vitest'
import { GRID, type Mask } from '../contracts'
import { PEOPLE } from './people.fixture'
import { maskToPose, posePath, poseToMask } from './pose'

const inside = (mask: Mask, x: number, y: number) =>
  x >= 0 && y >= 0 && x < GRID.width && y < GRID.height && mask[Math.floor(y) * GRID.width + Math.floor(x)]! >= 128

/** The mask at the place and size `poseToMask` uses, to compare with. */
function standing(mask: Mask): Mask {
  let [left, right, top, bottom] = [Infinity, 0, Infinity, 0]
  mask.forEach((value, i) => {
    if (value < 128) return
    const x = i % GRID.width
    const y = Math.floor(i / GRID.width)
    ;[left, right, top, bottom] = [Math.min(left, x), Math.max(right, x + 1), Math.min(top, y), Math.max(bottom, y + 1)]
  })
  const scale = GRID.height / Math.max(right - left, bottom - top)
  return new Uint8Array(GRID.length).map((_, i) => {
    const x = ((i % GRID.width) + 0.5 - GRID.width / 2) / scale + (left + right) / 2
    const y = (Math.floor(i / GRID.width) + 0.5 - GRID.height) / scale + bottom
    return inside(mask, x, y) ? 255 : 0
  })
}

function overlap(a: Mask, b: Mask): number {
  let both = 0
  let either = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i]! >= 128 && b[i]! >= 128) both++
    if (a[i]! >= 128 || b[i]! >= 128) either++
  }
  return both / either
}

test('a pose keeps the shape of the person', () => {
  const overlaps = PEOPLE.map((mask) => overlap(standing(mask), poseToMask(maskToPose(mask)!)))
  expect(Math.min(...overlaps)).toBeGreaterThan(0.88)
})

test('a pose fills its box and stays inside the limits', () => {
  for (const mask of PEOPLE) {
    const { points } = maskToPose(mask)!
    const xs = points.filter((_, i) => i % 2 === 0)
    const ys = points.filter((_, i) => i % 2 === 1)
    expect(points.length).toBeLessThanOrEqual(80)
    expect(points.every((value) => Number.isInteger(value) && value >= 0 && value <= 63)).toBe(true)
    expect(Math.max(...ys)).toBe(63)
    expect(Math.max(Math.max(...xs) - Math.min(...xs), 63 - Math.min(...ys))).toBe(63)
    expect(Math.abs(Math.max(...xs) + Math.min(...xs) - 63)).toBeLessThanOrEqual(1)
  }
})

test('the spark lands on the same grid as the body', () => {
  // The right hand of the first person is at 450, 170 and has a radius of 32.
  const pose = maskToPose(PEOPLE[0]!, { x: 450, y: 100, r: 38 })!
  const top = pose.points.reduce((best, value, i) => (i % 2 && value < pose.points[best]! ? i : best), 1)
  expect(Math.abs(pose.spark!.x - pose.points[top - 1]!)).toBeLessThan(6)
  expect(Math.abs(pose.spark!.y + pose.spark!.r - pose.points[top]!)).toBeLessThan(3)
  const far = maskToPose(PEOPLE[0]!, { x: 5000, y: -5000, r: 9000 })!
  expect(far.spark).toEqual({ x: 79, y: -16, r: 63 })
})

test('nobody and specks give no pose, and specks beside a person change nothing', () => {
  expect(maskToPose(new Uint8Array(GRID.length))).toBeNull()
  const speck = new Uint8Array(GRID.length)
  speck.fill(255, 150, 158)
  expect(maskToPose(speck)).toBeNull()
  const both = PEOPLE[0]!.map((value, i) => Math.max(value, speck[i]!))
  expect(maskToPose(both)).toEqual(maskToPose(PEOPLE[0]!))
})

test('odd masks do not hang or break', () => {
  expect(maskToPose(new Uint8Array(GRID.length).fill(255))!.points.length).toBeGreaterThanOrEqual(6)
  let seed = 1
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let round = 0; round < 60; round++) {
    const share = 0.4 + round / 100
    const pose = maskToPose(new Uint8Array(GRID.length).map(() => (chance() < share ? 255 : 0)))
    if (pose) expect(poseToMask(pose).length).toBe(GRID.length)
  }
})

test('the path is plain closed path data', () => {
  expect(posePath(maskToPose(PEOPLE[0]!)!)).toMatch(/^M\d+ \d+(C(-?\d+(\.\d)? ){5}-?\d+(\.\d)?)+Z$/)
})
