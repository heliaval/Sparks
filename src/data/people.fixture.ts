import { GRID, type Mask, type Point } from '../contracts'

type Part = [from: Point, to: Point, r: number]

/** A person made of thick lines, in stage pixels, for tests. The arms end at the given hands. */
export function person(x: number, y: number, size: number, hands: [Point, Point]): Mask {
  const at = (dx: number, dy: number) => ({ x: x + dx * size, y: y + dy * size })
  const arm = (side: number, hand: Point): Part[] => {
    const shoulder = at(side * 70, 150)
    const elbow = { x: (shoulder.x + hand.x) / 2 + side * 30 * size, y: (shoulder.y + hand.y) / 2 + 30 * size }
    return [
      [shoulder, elbow, 28],
      [elbow, hand, 26],
      [hand, hand, 36],
    ]
  }
  const parts: Part[] = [
    [at(0, 0), at(0, 0), 58],
    [at(0, 30), at(0, 120), 26],
    [at(-35, 160), at(-35, 900), 57],
    [at(35, 160), at(35, 900), 57],
    ...arm(-1, hands[0]),
    ...arm(1, hands[1]),
  ]
  const mask = new Uint8Array(GRID.length)
  for (let i = 0; i < GRID.length; i++) {
    const px = ((i % GRID.width) + 0.5) * GRID.cell
    const py = (Math.floor(i / GRID.width) + 0.5) * GRID.cell
    if (
      parts.some(([a, b, r]) => {
        const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
        const t = length ? Math.min(1, Math.max(0, ((px - a.x) * (b.x - a.x) + (py - a.y) * (b.y - a.y)) / length)) : 0
        return Math.hypot(px - a.x - t * (b.x - a.x), py - a.y - t * (b.y - a.y)) < r * size
      })
    )
      mask[i] = 255
  }
  return mask
}

/** Five positions: hand up, both up, arms wide, sitting close, reaching over the middle. */
export const PEOPLE: readonly Mask[] = [
  person(300, 300, 0.9, [{ x: 160, y: 560 }, { x: 450, y: 170 }]),
  person(320, 330, 0.8, [{ x: 190, y: 120 }, { x: 450, y: 130 }]),
  person(400, 250, 0.8, [{ x: 100, y: 380 }, { x: 700, y: 360 }]),
  person(330, 330, 1.5, [{ x: 90, y: 600 }, { x: 600, y: 220 }]),
  person(330, 300, 0.8, [{ x: 220, y: 560 }, { x: 740, y: 330 }]),
]
