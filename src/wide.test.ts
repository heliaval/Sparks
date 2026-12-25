import { describe, expect, test } from 'vitest'
import type { Person, Side } from './contracts'
import { Anchors, drawnAt, ruleAt, spreadAt, stretchOf } from './wide'

test.each([[1280, 720, 1], [1920, 1080, 1], [1280, 800, 1], [1024, 768, 1], [1366, 768, 1], [1536, 730, 1.1836], [1920, 940, 1.149], [1536, 691, 1.2503], [2560, 1080, 1.2656], [3440, 1000, 1.2656]])('a window of %i by %i is %f times as wide', (width, height, stretch) => {
  expect(stretchOf(width, height)).toBeCloseTo(stretch, 3)
})

describe('places on a wide stage', () => {
  const all = Array.from({ length: 141 }, (_, i) => i * 10 - 60)
  test.each([1.149, 1.1836, 1.25, 1.2656])('at %f times the width the middle is as at 16:9, and the walls are at the sides', (stretch) => {
    expect(drawnAt(0, stretch)).toBeCloseTo(0, 6)
    expect(drawnAt(1280, stretch)).toBeCloseTo(1280 * stretch, 6)
    for (const x of [390, 500, 640, 700, 890]) {
      expect(drawnAt(x, stretch) - 640 * stretch).toBeCloseTo(x - 640, 6)
      expect(spreadAt(x, stretch)).toBe(1)
    }
    for (const x of all) {
      expect(ruleAt(drawnAt(x, stretch), stretch)).toBeCloseTo(x, 6)
      expect(spreadAt(x, stretch)).toBeCloseTo((drawnAt(x + 0.01, stretch) - drawnAt(x - 0.01, stretch)) / 0.02, 2)
      // A flying spark never seems to jump forward
      expect(Math.abs(spreadAt(x + 10, stretch) - spreadAt(x, stretch))).toBeLessThan(0.03)
    }
    expect(spreadAt(0, stretch)).toBeLessThan(1.9)
  })
  test('at 16:9 nothing moves', () => {
    for (const x of all) expect([drawnAt(x, 1), ruleAt(x, 1), spreadAt(x, 1)]).toEqual([x, x, 1])
  })
})

describe('anchors', () => {
  const at = (side: Side, x: number) => ({ side, head: { x, y: 240, r: 50, confidence: 1 } }) as Person
  test('are the middle, so that two stand as far apart as at 16:9, wherever somebody steps or leans', () => {
    const anchors = new Anchors()
    for (const [left, right] of [[330, 950], [280, 1010], [600, 700]] as const) {
      anchors.see([at(0, left), at(1, right)], 0.03)
      expect(anchors.at).toEqual([640, 640])
    }
  })
  test('go to the border, slowly, for somebody the camera cuts off', () => {
    const anchors = new Anchors()
    anchors.see([at(0, 330), at(1, 950)], 0.03)
    anchors.see([at(0, 90), at(1, 1200)], 0.03)
    expect(anchors.at[0]).toBeGreaterThan(300)
    // The rules feel it: in a window 1.25 times as wide well below the 300 pixels a second of a moving arm
    for (let i = 0, was = anchors.at[0]; i < 200; i++, was = anchors.at[0]) {
      anchors.see([at(0, 90), at(1, 1200)], 0.03)
      expect((Math.abs(anchors.at[0] - was) * 0.25) / 0.03).toBeLessThan(165)
    }
    expect(anchors.at[0]).toBeLessThan(2)
    expect(anchors.at[1]).toBeGreaterThan(1278)
  })
})
