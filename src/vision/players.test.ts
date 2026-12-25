import { describe, expect, test } from 'vitest'
import { GRID, type Mask, type PerSide } from '../contracts'
import { emptyMasks } from './feed'
import { Players } from './players'

const W = GRID.width
interface Shape {
  /** Center of the torso, in cells. */
  x: number
  /** 1 is a player at the booth. */
  size?: number
  /** Where the hand of a straight arm is, in cells. */
  hand?: [number, number]
}
/** Draws people into a picture of 0 and 1: head, torso to the bottom, one arm. A small one stands higher, as someone further away. */
function picture(...shapes: Shape[]): Float32Array {
  const body = new Float32Array(GRID.length)
  const fill = (inside: (x: number, y: number) => boolean) => {
    for (let i = 0; i < GRID.length; i++) if (inside(i % W, Math.floor(i / W))) body[i] = 1
  }
  for (const { x, size = 1, hand } of shapes) {
    const bottom = size < 1 ? 30 + 45 * size : 90
    fill((px, py) => Math.hypot(px - x, py - 28) < 6 * size)
    fill((px, py) => Math.abs(px - x) < 10 * size && py >= 28 && py < 28 + 62 * size && py < bottom + 20)
    if (!hand) continue
    const [ax, ay, dx, dy] = [x, 40, hand[0] - x, hand[1] - 40]
    fill((px, py) => {
      const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(px - ax - dx * t, py - ay - dy * t) < 3
    })
  }
  return body
}
const STEP = 1 / 30
function table(mode: 1 | 2 = 2) {
  const players = new Players()
  const masks = emptyMasks()
  let present: PerSide<boolean> = [false, false]
  return {
    masks,
    /** Shows the same or a changing picture for some seconds. */
    show(seconds: number, draw: Float32Array | ((share: number) => Float32Array), step = STEP) {
      const count = Math.round(seconds / step)
      for (let k = 1; k <= count; k++) present = [...players.update(typeof draw === 'function' ? draw(k / count) : draw, step, mode, masks)]
      return present
    },
  }
}
const inside = (mask: Mask, x: number, y: number) => mask[Math.round(y) * W + Math.round(x)]! >= 128
const area = (mask: Mask) => mask.reduce((sum, v) => sum + (v >= 128 ? 1 : 0), 0)
const nobody = new Float32Array(GRID.length)

describe('two players', () => {
  test('each side gets its own person', () => {
    const { masks, show } = table()
    expect(show(1, picture({ x: 45 }, { x: 115 }))).toEqual([true, true])
    expect([inside(masks[0], 45, 60), inside(masks[0], 115, 60), inside(masks[1], 115, 60), inside(masks[1], 45, 60)]).toEqual([true, false, true, false])
  })
  test.each([[115, 60, 0], [45, 100, 1]] as const)('when one leaves, the one at %i keeps their side and score also past the middle at %i, and after the other is back', (from, to, gone) => {
    const { masks, show } = table()
    const there = gone ? [true, false] : [false, true]
    show(1, picture({ x: 45 }, { x: 115 }))
    expect(show(1, picture({ x: from }))).toEqual(there)
    show(1, (t) => picture({ x: from + (to - from) * t }))
    expect(show(3, picture({ x: to }))).toEqual(there)
    // Whoever comes back does so on the wrong side of the other: nobody gets the score of the other
    expect(show(3, picture({ x: to }, { x: from }))).toEqual([true, true])
    expect([inside(masks[gone], from, 60), inside(masks[gone ? 0 : 1], to, 60)]).toEqual([true, true])
  })
  test('two who pass each other change sides, since a side is a place', () => {
    const { masks, show } = table()
    show(1, picture({ x: 60 }, { x: 100 }))
    show(0.6, (t) => picture({ x: 60 + 60 * t }, { x: 100 - 60 * t }))
    expect(show(1.5, picture({ x: 120 }, { x: 40 }))).toEqual([true, true])
    expect([inside(masks[0], 40, 60), inside(masks[1], 120, 60)]).toEqual([true, true])
  })
  test('an arm over the middle keeps its owner, also while it touches the other player', () => {
    const { masks, show } = table()
    show(1, picture({ x: 50 }, { x: 110 }))
    show(0.4, (t) => picture({ x: 50, hand: [50 + 46 * t, 45] }, { x: 110 }))
    expect(inside(masks[0], 92, 44)).toBe(true)
    show(0.2, (t) => picture({ x: 50, hand: [96 + 6 * t, 45] }, { x: 110 }))
    show(3, picture({ x: 50, hand: [102, 45] }, { x: 110 }))
    expect([inside(masks[0], 92, 44), inside(masks[1], 92, 44), inside(masks[1], 110, 60)]).toEqual([true, false, true])
  })
  test('touching shoulders do not swap anybody', () => {
    const { masks, show } = table()
    show(1, picture({ x: 50 }, { x: 110 }))
    show(1, (t) => picture({ x: 50 + 21 * t }, { x: 110 - 21 * t }))
    expect(show(2, picture({ x: 71 }, { x: 89 }))).toEqual([true, true])
    expect([inside(masks[0], 66, 60), inside(masks[1], 94, 60)]).toEqual([true, true])
    show(1, (t) => picture({ x: 71 - 21 * t }, { x: 89 + 21 * t }))
    expect([area(masks[0]) > 800, area(masks[1]) > 800, inside(masks[0], 50, 60), inside(masks[1], 110, 60)]).toEqual([true, true, true, true])
  })
  test('someone smaller walking behind belongs to nobody', () => {
    const { masks, show } = table()
    show(1, picture({ x: 45 }, { x: 115 }))
    let most = 0
    for (let x = 60; x <= 98; x++) {
      expect(show(STEP, picture({ x: 45 }, { x: 115 }, { x, size: 0.5 }))).toEqual([true, true])
      if (x > 66 && x < 94) most = Math.max(most, +inside(masks[0], x, 40), +inside(masks[1], x, 40))
    }
    expect(most).toBe(0)
  })
  test('a third person of the same size is ignored', () => {
    const { masks, show } = table()
    show(1, picture({ x: 30 }, { x: 130 }))
    expect(show(1, picture({ x: 30 }, { x: 130 }, { x: 80 }))).toEqual([true, true])
    expect([inside(masks[0], 80, 60), inside(masks[1], 80, 60)]).toEqual([false, false])
  })
  test.each([30, 15])('presence survives a flicker and ends soon after leaving, at %i pictures a second', (fps) => {
    const { show } = table()
    const both = picture({ x: 45 }, { x: 115 })
    expect(show(0.2, both, 1 / fps)).toEqual([false, false])
    expect(show(0.4, both, 1 / fps)).toEqual([true, true])
    expect(show(0.4, picture({ x: 45 }), 1 / fps)).toEqual([true, true])
    expect(show(0.2, both, 1 / fps)).toEqual([true, true])
    expect(show(0.8, picture({ x: 45 }), 1 / fps)).toEqual([true, false])
    expect(show(0.8, nobody, 1 / fps)).toEqual([false, false])
  })
  test('specks and noise are nobody', () => {
    const { masks, show } = table()
    const noise = nobody.map((_, i) => ((i * 7919) % 97 < 9 ? 0.9 : 0))
    expect(show(2, noise)).toEqual([false, false])
    expect(area(masks[0]) + area(masks[1])).toBe(0)
  })
})

describe('one player', () => {
  test('is brought to the left half and stays put while reaching', () => {
    const { masks, show } = table(1)
    const center = () => {
      let [sum, count] = [0, 0]
      for (let i = 80 * W; i < GRID.length; i++) if (masks[0][i]! >= 128) [sum, count] = [sum + (i % W), count + 1]
      return sum / count
    }
    expect(show(3, picture({ x: 80 }))).toEqual([true, false])
    expect(center()).toBeCloseTo(330 / 8, -1)
    const before = center()
    show(2, picture({ x: 80, hand: [120, 40] }))
    expect(Math.abs(center() - before)).toBeLessThan(1)
    expect(area(masks[1])).toBe(0)
  })
  test('their head is also known where the camera sees it, for reading the face', () => {
    const players = new Players()
    const masks = emptyMasks()
    for (let k = 0; k < 90; k++) players.update(picture({ x: 80 }), STEP, 1, masks)
    expect(players.people[0]!.head.x).toBeLessThan(400)
    const [{ side, head }] = players.heads() as [ReturnType<Players['heads']>[number]]
    expect(side).toBe(0)
    expect(head.x).toBeCloseTo(644, -1.3)
  })
  test('someone close to the camera is made smaller', () => {
    const { masks, show } = table(1)
    const near = picture({ x: 80, size: 2 })
    show(3, near)
    expect(area(masks[0])).toBeGreaterThan(300)
    expect(area(masks[0])).toBeLessThan(area(near.map((v) => v * 255) as unknown as Mask) * 0.6)
  })
  /** Where the head is shown, and the width of the head there, in cells. */
  const headOf = (mask: Mask) => {
    const row = Math.min(...Array.from(mask.keys()).filter((i) => mask[i]! >= 128).map((i) => Math.floor(i / W))) + 4
    const own = Array.from({ length: W }, (_, x) => x).filter((x) => mask[row * W + x]! >= 128)
    return { x: (own[0]! + own.at(-1)!) / 2, wide: own.length }
  }
  test('who leans over and stays there is shown there, and nothing moves on its own', () => {
    const { masks, show } = table(1)
    show(3, picture({ x: 80 }))
    const before = headOf(masks[0]).x
    show(0.5, (t) => picture({ x: 80 + 16 * t }))
    const there = headOf(masks[0]).x
    expect(there - before).toBeCloseTo(16, 0)
    show(6, picture({ x: 96 }))
    expect(headOf(masks[0]).x).toBeCloseTo(there, 0)
  })
  test('keeps place and size when a chair is taken for a part of the body', () => {
    const { masks, show } = table(1)
    const alone = picture({ x: 80, size: 1.6 })
    const chair = alone.map((v, i) => (i % W > 80 && i % W < 112 && i > 45 * W ? 1 : v))
    show(3, alone)
    const before = headOf(masks[0])
    show(6, chair)
    expect(headOf(masks[0]).x).toBeCloseTo(before.x, 0)
    expect(Math.abs(headOf(masks[0]).wide - before.wide)).toBeLessThanOrEqual(1)
  })
  test('who moved to another place and slowly moves an arm there is not moved until they rest', () => {
    const { masks, show } = table(1)
    show(3, picture({ x: 60, hand: [84, 60] }))
    show(1, (t) => picture({ x: 60 + 25 * t, hand: [84 + 25 * t, 60] }))
    const there = headOf(masks[0]).x
    // Up and down in 3 s, as the trembling edge of an arm at rest would go
    for (let k = 0; k < 5; k++) show(3, (t) => picture({ x: 85, hand: [109, 50 + 10 * Math.cos(2 * Math.PI * t)] }))
    expect(headOf(masks[0]).x).toBeCloseTo(there, 0)
    show(6, picture({ x: 85, hand: [109, 60] }))
    expect(there - headOf(masks[0]).x).toBeGreaterThan(20)
  })
  test('who moved to another place is brought back once they rest', () => {
    const { masks, show } = table(1)
    show(3, picture({ x: 60 }))
    const home = headOf(masks[0]).x
    show(1, (t) => picture({ x: 60 + 25 * t }))
    expect(headOf(masks[0]).x - home).toBeGreaterThan(20)
    show(6, picture({ x: 85 }))
    expect(Math.abs(headOf(masks[0]).x - home)).toBeLessThan(3)
  })
})
