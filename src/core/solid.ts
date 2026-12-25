import type { Body, Mask, Point } from '../contracts'

/** What the rules can feel at one place of a body. */
export interface Touch {
  /** Above 0.5 is inside. It fades over some pixels at the edge, by `slope` per pixel. */
  level: number
  /** Direction out of the body. Both 0 when there is no edge near. */
  nx: number
  ny: number
  slope: number
  /** Speed of the edge outward, in pixels per second. */
  edge: number
  /** How far the edge went in about the last 0.2 s, in pixels. */
  moved: number
}

/** The top of a head, and its radius. */
export interface Head extends Point {
  r: number
}

/** A body the rules can bump into, whether it comes from the camera, the mouse or the computer. */
export interface Solid {
  /** Someone is there. */
  readonly seen: boolean
  /** Its edge shakes from picture to picture, as a camera shows it. */
  readonly trembles: boolean
  /** An arm is moving at more than `TUNE.fast`. */
  readonly fast: boolean
  /** Middle of the moving hand, or null while nothing moves fast. */
  readonly front: Point | null
  level(x: number, y: number): number
  touch(x: number, y: number): Touch
  /** How fast the part of the body at this place moves, and which way. A part that only grows or shrinks, as in a bad picture, does not move. */
  motion(x: number, y: number): Point
  /** The movement of a hand that passed over this place between the last two pictures, or null. */
  swept(x: number, y: number): Point | null
  /** The closest place on the edge within `far`, or null. */
  nearest(x: number, y: number, far: number): Point | null
  /** Whether this place belongs to a raised arm or hand and not to the head or shoulders. */
  onArm(x: number, y: number, at: Touch): boolean
  /** Top of the head, or null when it cannot be seen. */
  head(): Point | null
  /** Highest speed at which the head can be trusted to rise. */
  readonly headRise: number
  drawn(): Body
  /** For a pose: the shape as a mask, or null when nobody was ever seen. */
  mask(): Mask | null
}

/** The level of a body goes from 1 to 0 over this many pixels around the edge. */
export const SOFT = 56
export const NOWHERE = { nx: 0, ny: 0, slope: 0, edge: 0, moved: 0 }
