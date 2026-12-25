import { expect, test } from 'vitest'
import { GRID, type Mask, type Person, type VisionFrame } from '../contracts'
import { drawnAt, ruleAt } from '../wide'
import { createNarrow, narrowMask } from './narrow'

const [ANCHOR, STRETCH] = [640, 1.2]
const box = (left: number, right: number): Mask => Uint8Array.from({ length: GRID.length }, (_, i) => ((i % 160) * 8 + 4 > left && (i % 160) * 8 + 4 < right ? 255 : 0))
/** First and last place inside, on the stage. */
const ends = (mask: Mask) => {
  const row = Array.from(mask.subarray(40 * 160, 41 * 160), (v) => v >= 128)
  return [row.indexOf(true) * 8, (row.lastIndexOf(true) + 1) * 8]
}
const to = new Uint8Array(GRID.length).fill(9)
const rule = (x: number) => ruleAt(x + ANCHOR * (STRETCH - 1), STRETCH)

test('a body is felt where it is drawn, and in the middle exactly as at 16:9', () => {
  narrowMask(box(200, 600), to, ANCHOR, STRETCH, null)
  const [left, right] = ends(to)
  expect(Math.abs(left! - rule(200))).toBeLessThan(8)
  expect(Math.abs(right! - rule(600))).toBeLessThan(8)
  expect(rule(600)).toBeCloseTo(600, 6)
  // The outer side is narrower than at 16:9
  expect(rule(200)).toBeGreaterThan(210)
})

test('nothing is made up beside the camera picture, but a hand that is drawn there is there', () => {
  const mask = box(-1, 400)
  narrowMask(mask, to, ANCHOR, STRETCH, null)
  expect(ends(to)[0]).toBeGreaterThan(rule(0) - 8)
  expect(rule(0)).toBeGreaterThan(40)
  const arm = Float32Array.from([-60, 300, 400, 300, 400, 400, -60, 400])
  narrowMask(mask, to, ANCHOR, STRETCH, arm)
  expect(Math.abs(ends(to)[0]! - Math.max(0, rule(-60)))).toBeLessThan(9)
  // Only where the line is
  expect(to[20 * 160 + 1]).toBe(0)
})

test('at 16:9 the rules see the frame itself, and else the head moves with its body', () => {
  const head = { x: 430, y: 240, r: 48, confidence: 1 }
  const frame = { time: 1, masks: [box(200, 600), box(0, 0)], present: [true, false], people: [{ side: 0, head, outline: new Float32Array(4) } as unknown as Person] } as unknown as VisionFrame
  const narrow = createNarrow()
  expect(narrow(frame, [330, 950], 1)).toBe(frame)
  const seen = narrow(frame, [ANCHOR, ANCHOR], STRETCH)
  expect(seen.time).toBe(1)
  const { x, y, r } = seen.people[0]!.head
  expect(x).toBeCloseTo(rule(430), 6)
  expect(r).toBeCloseTo((rule(478) - rule(382)) / 2, 6)
  expect(r).toBeLessThan(48)
  expect(y - r).toBeCloseTo(240 - 48, 6)
  expect(seen.masks[1].some((v) => v)).toBe(false)
  expect(narrow(frame, [ANCHOR, ANCHOR], STRETCH)).toBe(seen)
})

test('the hand of the mouse player is under the pointer, which is measured across the wide stage', () => {
  const frame = { time: 1, masks: [box(0, 0), box(0, 0)], present: [true, false], people: [], hand: { x: 200, y: 300 } } as unknown as VisionFrame
  const { hand } = createNarrow()(frame, [ANCHOR, ANCHOR], STRETCH)
  expect(hand!.y).toBe(300)
  expect(drawnAt(hand!.x, STRETCH)).toBeCloseTo(200 * STRETCH, 6)
})
