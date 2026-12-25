import type { PerSide, Point } from '../contracts'
import type { Piece, Shape } from './figure'

/** Radius of the head at size 1. */
export const HEAD = 46
/** Elbow and hand from the neck, at size 1. */
export type Arm = readonly [elbow: readonly [number, number], hand: readonly [number, number]]
export interface Stance {
  /** Just below the middle of the head, and how large: the head has a radius of `HEAD` at size 1. */
  x: number
  y: number
  s: number
  arms: PerSide<Arm>
}
/** One hand raised beside the head. */
export const ASKING: PerSide<Arm> = [
  [[-112, 230], [-104, 340]],
  [[140, 78], [130, -40]],
]

/** The plain body of design/layout/body.mts as round pieces: head, neck, shoulders, one trunk, two arms with round hands. */
export function standing({ x, y, s, arms }: Stance): Shape {
  const piece = (ax: number, ay: number, bx: number, by: number, ra: number, rb: number): Piece => [x + ax * s, y + ay * s, x + bx * s, y + by * s, ra * s, rb * s]
  const hand = ([, [hx, hy]]: Arm): Point & { confidence: number } => ({ x: x + hx * s, y: y + hy * s, confidence: 1 })
  return {
    pieces: [
      piece(0, -14, 0, 16, 46, 38),
      piece(0, 40, 0, 96, 25, 27),
      piece(-66, 122, 66, 122, 32, 32),
      piece(0, 170, 0, 660, 92, 80),
      ...arms.flatMap(([[ex, ey], [hx, hy]], side) => [piece(side ? 72 : -72, 122, ex, ey, 30, 24), piece(ex, ey, hx, hy, 24, 20), piece(hx, hy, hx, hy, 32, 32)]),
    ],
    size: s,
    head: { x, y: y - 9 * s, r: HEAD * s },
    hands: arms.map(hand),
  }
}
