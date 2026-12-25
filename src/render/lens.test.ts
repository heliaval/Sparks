import { describe, expect, test } from 'vitest'
import { Lens } from './lens'

const person = (id: number, x: number, size = 1, y = 244) => ({ id, size, head: { x, y, r: 50 * size, confidence: 1 } })
type Someone = ReturnType<typeof person>
const PICTURE = 1 / 30
/** Shows these people for some seconds and returns where their heads are drawn after each picture. */
function watch(lens: Lens, seconds: number, people: Someone[] | ((t: number) => Someone[]), stretch = 1) {
  return Array.from({ length: Math.round(seconds / PICTURE) }, (_, k) => {
    const now = typeof people === 'function' ? people(k * PICTURE) : people
    lens.see(now, PICTURE, stretch)
    return now.map((one) => {
      const { scale, x, y } = lens.viewOf(one)
      return { x: one.head.x * scale + x, y: one.head.y * scale + y, r: one.head.r * scale, scale }
    })
  })
}
const USUAL = [person(1, 330), person(2, 950)]

describe('at 16:9', () => {
  test.each([
    ['two in their places', USUAL],
    ['two who step and lean a little', [person(1, 260), person(2, 1010)]],
    ['one at the booth', [person(1, 330)]],
    ['two with friends behind them', [...USUAL, person(3, 90, 0.55), person(4, 1180, 0.5)]],
  ])('%s are drawn as the camera sees them', (_, people) => {
    const lens = new Lens()
    watch(lens, 3, people)
    for (const one of people) expect(lens.viewOf(one)).toEqual({ scale: 1, x: 0, y: 0 })
  })
  test('one distant person is made larger, at most 1.4 times, with room for a raised hand', () => {
    for (const x of [100, 400, 640, 1150]) {
      const [last] = watch(new Lens(), 4, [person(1, x, 0.4, 224)]).at(-1)!
      expect(last!.scale).toBeCloseTo(1.4, 1)
      expect(last!.y - 3 * last!.r).toBeGreaterThan(40)
      expect(last!.x).toBeGreaterThan(100)
      expect(last!.x).toBeLessThan(1180)
      expect(last!.x < 640).toBe(x < 640)
    }
  })
  test('one at the side comes further in, and everybody stays in the picture', () => {
    expect(watch(new Lens(), 4, [person(1, 190)]).at(-1)![0]!.x).toBeGreaterThan(240)
    for (const people of [[person(1, 190, 0.5), person(2, 900, 0.5)], [person(1, 60, 0.5), person(2, 1200, 0.5)]])
      for (const { x, r } of watch(new Lens(), 4, people).at(-1)!) {
        expect(x - r).toBeGreaterThan(0)
        expect(x + r).toBeLessThan(1280)
      }
  })
  test('the border of the camera picture stays outside beside somebody who stands on it', () => {
    const lens = new Lens()
    watch(lens, 4, [person(1, 60)])
    expect(lens.viewOf(person(1, 60)).x).toBeLessThanOrEqual(0)
  })
  test('nothing jumps when somebody comes or goes, and it takes about a second without going too far', () => {
    const lens = new Lens()
    const alone = person(1, 700, 0.45, 224)
    lens.see([alone], PICTURE, 1, true)
    const from = lens.viewOf(alone).scale
    expect(from).toBeCloseTo(1.4, 1)
    const steps = watch(lens, 3, [alone, person(2, 330)]).map(([one]) => one!)
    let before = steps[0]!
    for (const now of steps) {
      expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(10)
      expect(now.scale).toBeLessThanOrEqual(before.scale)
      expect(now.scale).toBeGreaterThanOrEqual(1)
      before = now
    }
    expect((steps[29]!.scale - 1) / (from - 1)).toBeLessThan(0.1)
    expect((steps[8]!.scale - 1) / (from - 1)).toBeGreaterThan(0.4)
    const back = watch(lens, 3, [alone]).map(([one]) => one!.scale)
    expect(back[0]! - 1).toBeLessThan(0.02)
    expect(Math.max(...back)).toBeLessThan(from + 0.03)
  })
  test('small steps do not move it', () => {
    const lens = new Lens()
    watch(lens, 3, [person(1, 400, 0.5)])
    const rest = lens.viewOf(person(1, 400, 0.5))
    watch(lens, 5, (t) => [person(1, 400 + 20 * Math.sin(t * 3), 0.5 + 0.015 * Math.sin(t * 5))])
    expect(lens.viewOf(person(1, 400, 0.5))).toEqual(rest)
  })
})

describe('in a wide window', () => {
  const WIDE = 1.2
  test('people are as large, stand further apart and keep their order and spacing', () => {
    const people = [person(3, 100, 0.55), ...USUAL, person(4, 1180, 0.5)]
    const drawn = watch(new Lens(), 3, people, WIDE).at(-1)!
    drawn.forEach(({ x, scale }, i) => {
      expect(scale).toBe(1)
      expect(Math.abs(x - people[i]!.head.x * WIDE)).toBeLessThan(30)
      if (i) expect(x).toBeGreaterThan(drawn[i - 1]!.x)
    })
  })
  test('a body cut off by the camera ends at the border of the window', () => {
    const lens = new Lens()
    const people = [person(1, 80), person(2, 1210)]
    watch(lens, 3, people, WIDE)
    expect(lens.viewOf(people[0]!).x).toBeLessThanOrEqual(0)
    expect(1280 + lens.viewOf(people[1]!).x).toBeGreaterThanOrEqual(1280 * WIDE)
  })
  test('a trembling head hardly moves the body', () => {
    const lens = new Lens()
    watch(lens, 1, USUAL, WIDE)
    const xs = Array.from({ length: 60 }, (_, k) => {
      const one = person(1, 330 + (k % 2 ? 8 : -8))
      lens.see([one, USUAL[1]!], PICTURE, WIDE)
      return lens.viewOf(one).x
    })
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.5)
  })
})
