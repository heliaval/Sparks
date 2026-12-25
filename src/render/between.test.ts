import { describe, expect, test } from 'vitest'
import type { Person } from '../contracts'
import { Between } from './between'
import { personShape } from './figure'

/** A round body of 192 points with this middle. */
function person(x: number, { id = 1, r = 100 } = {}): Person {
  const outline = Float32Array.from({ length: 384 }, (_, i) => (i % 2 ? 400 + r * Math.sin(((i - 1) / 192) * Math.PI) : x + r * Math.cos((i / 192) * Math.PI)))
  const nowhere = { x, y: 400, confidence: 0 }
  return { id, side: 0, size: 1, outline, gaps: [], head: { x, y: 300, r: 40, confidence: 1 }, shoulders: [nowhere, nowhere], hands: [nowhere, nowhere], raise: 0, raising: null }
}
const middle = (line: ArrayLike<number>) => Array.from(line).filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / (line.length / 2)

describe('from one camera picture to the next', () => {
  const place = (between: Between, one: Person, time: number) => {
    const { shape, time: key } = between.see(one, personShape(one), time)
    expect(shape.head!.x).toBeCloseTo(middle(shape.lines![0]!), 0)
    return { x: middle(shape.lines![0]!), key }
  }
  test('most of a movement shows at once, the rest in the next picture, and it never goes past', () => {
    const between = new Between()
    expect(place(between, person(300), 1000).x).toBeCloseTo(300, 0)
    const steps = [0, 1, 2, 3].map(() => place(between, person(360), 1040))
    expect(steps[0]!.x).toBeGreaterThan(330)
    expect(steps[0]!.x).toBeLessThan(355)
    expect(steps[1]!.x).toBeCloseTo(360, 0)
    expect(steps[3]).toEqual(steps[1])
    // Both have to be drawn
    expect(new Set(steps.map(({ key }) => key)).size).toBe(2)
  })
  test('a new picture in between goes on from what is on the screen', () => {
    const between = new Between()
    place(between, person(300), 1000)
    const { x } = place(between, person(360), 1040)
    const next = place(between, person(360), 1060)
    expect(next.x).toBeGreaterThan(x)
    expect(next.x).toBeLessThan(360)
  })
  test('a line that only trembles is drawn once for each camera picture', () => {
    const between = new Between()
    place(between, person(300), 1000)
    // The edge goes out and in by 15 px while hands and head hardly move
    for (const [k, r] of [115, 100, 112, 98].entries()) {
      const time = 1040 + 40 * k
      const one = person(300 + 4 * (k % 2), { r })
      expect(between.see(one, personShape(one), time)).toEqual({ shape: personShape(one), time })
    }
  })
  test('somebody else, or a shape that changed a lot, shows at once', () => {
    const between = new Between()
    place(between, person(300), 1000)
    expect(place(between, person(340, { id: 2 }), 1040).x).toBeCloseTo(340, 0)
    expect(place(between, person(700, { id: 2 }), 1080).x).toBeCloseTo(700, 0)
  })
})
