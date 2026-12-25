import { GRID, type Body, type Figure, type Mask, type Point, type Side } from '../contracts'
import { NOWHERE, SOFT, type Solid, type Touch } from './solid'
import { clamp, TUNE } from './tune'

const HEAD = 52
const TRUNK = { wide: 20, tall: 60, r: 60 }
const HAND = 38
const ARM = 23
const FLOOR = 570

/** Longest time between two moves of a hand that keeps going, in seconds: a mouse or finger can report less often than the screen draws. */
const PAUSE = 0.06

/** Where the hand of a new figure waits. */
export const restingHand = (side: Side): Point => ({ x: side ? 860 : 420, y: 450 })

/** Keeps a hand within arm's length of the shoulder. */
export function reach(side: Side, hand: Point): Point {
  const x = side ? 990 : 290
  const far = Math.hypot(hand.x - x, hand.y - FLOOR)
  const most = 420
  return far > most ? { x: x + ((hand.x - x) / far) * most, y: FLOOR + ((hand.y - FLOOR) / far) * most } : { x: hand.x, y: hand.y }
}

/** One posture: everything follows from the place of the hand. */
interface Posture {
  hand: Point
  shoulder: Point
  elbow: Point
  /** Middle of the head and trunk, and how far the figure ducks. */
  x: number
  dip: number
}

function distanceToLine(x: number, y: number, a: Point, b: Point): number {
  const ux = b.x - a.x
  const uy = b.y - a.y
  const t = clamp(((x - a.x) * ux + (y - a.y) * uy) / (ux * ux + uy * uy + 1e-6), 0, 1)
  const dx = x - a.x - ux * t
  const dy = y - a.y - uy * t
  return Math.sqrt(dx * dx + dy * dy)
}

// Distances to the edge, below 0 inside.
function toTrunk({ x: middle, dip }: Posture, x: number, y: number): number {
  const dx = x - middle
  const dy = y - 470 - dip
  const head = Math.sqrt(dx * dx + dy * dy) - HEAD
  const qx = Math.abs(dx) - TRUNK.wide
  const qy = Math.abs(y - 655 - dip) - TRUNK.tall
  const ox = Math.max(0, qx)
  const oy = Math.max(0, qy)
  return Math.min(head, Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - TRUNK.r)
}
function toArm({ hand, shoulder, elbow }: Posture, x: number, y: number): number {
  const dx = x - hand.x
  const dy = y - hand.y
  return Math.min(Math.sqrt(dx * dx + dy * dy) - HAND, distanceToLine(x, y, shoulder, elbow) - ARM, distanceToLine(x, y, elbow, hand) - ARM)
}
const toEdge = (posture: Posture, x: number, y: number) => Math.min(toTrunk(posture, x, y), toArm(posture, x, y))

/** A cut-out person with one reaching arm, for the mouse and the computer. */
export class FigureSolid implements Solid {
  readonly headRise = Infinity
  readonly trembles = false
  seen = false
  private readonly side: Side
  private now: Posture
  /** The posture a sixtieth of a second ago, and one that follows slowly: speed and recent movement are read from them. */
  private before: Posture
  private slow: Posture
  private vx = 0
  private vy = 0
  /** Seconds since the hand moved, and between its last two moves. */
  private since = Infinity
  private pace = 0

  constructor(side: Side) {
    this.side = side
    this.now = this.before = this.slow = this.posture(restingHand(side))
  }

  /** The body leans a quarter of the way toward the hand and ducks when the hand goes low. */
  private posture(hand: Point): Posture {
    const base = this.side ? 1040 : 240
    const x = base + (hand.x - base) * 0.25
    const dip = clamp((hand.y - 600) / 100, 0, 1) * 90
    const shoulder = { x: x + (this.side ? -50 : 50), y: FLOOR + dip }
    const middle = (shoulder.x + hand.x) / 2
    const elbow = { x: middle, y: (shoulder.y + hand.y) / 4 + (Math.max(FLOOR, hand.y) + 30) / 2 }
    return { hand, shoulder, elbow, x, dip }
  }

  set(hand: Point, seconds: number): void {
    if (!(seconds > 0)) return
    if (!this.seen) {
      this.seen = true
      this.now = this.slow = this.posture(hand)
      this.vx = this.vy = 0
    }
    const { hand: was } = this.now
    this.since += seconds
    if (hand.x !== was.x || hand.y !== was.y) {
      this.pace = this.since < PAUSE ? this.since : seconds
      this.since = 0
    }
    // Between two moves it is still going
    if (!this.since || this.since > 0.99 * this.pace) {
      const time = this.since ? seconds : this.pace
      this.vx += ((hand.x - was.x) / time - this.vx) * 0.7
      this.vy += ((hand.y - was.y) / time - this.vy) * 0.7
    }
    const k = 1 - Math.exp(-seconds / TUNE.calmFor)
    const slow = this.slow.hand
    this.now = this.posture({ x: hand.x, y: hand.y })
    this.slow = this.posture({ x: slow.x + (hand.x - slow.x) * k, y: slow.y + (hand.y - slow.y) * k })
    this.before = this.posture({ x: hand.x - this.vx / 60, y: hand.y - this.vy / 60 })
  }

  get fast(): boolean {
    return this.seen && Math.hypot(this.vx, this.vy) > TUNE.fast
  }
  get front(): Point | null {
    return this.fast ? this.now.hand : null
  }
  level(x: number, y: number): number {
    const { hand, x: middle, dip } = this.now
    // Far from the body, which is nearly always, the answer is quick
    if (!this.seen || y < Math.min(418 + dip, hand.y - HAND) - 30 || x < Math.min(middle - 80, hand.x - HAND) - 30 || x > Math.max(middle + 80, hand.x + HAND) + 30) return 0
    return clamp(0.5 - toEdge(this.now, x, y) / SOFT, 0, 1)
  }
  touch(x: number, y: number): Touch {
    const { now } = this
    const distance = toEdge(now, x, y)
    const level = this.seen ? clamp(0.5 - distance / SOFT, 0, 1) : 0
    const nx = toEdge(now, x + 2, y) - toEdge(now, x - 2, y)
    const ny = toEdge(now, x, y + 2) - toEdge(now, x, y - 2)
    const length = Math.hypot(nx, ny)
    if (length < 0.01 || !this.seen) return { level, ...NOWHERE }
    return {
      level,
      nx: nx / length,
      ny: ny / length,
      slope: 1 / SOFT,
      edge: (toEdge(this.before, x, y) - distance) * 60,
      moved: Math.abs(toEdge(this.slow, x, y) - distance),
    }
  }
  motion(x: number, y: number): Point {
    if (this.onArm(x, y)) return { x: this.vx, y: this.vy }
    const { nx, ny, edge } = this.touch(x, y)
    return { x: nx * edge, y: ny * edge }
  }
  /** A hand this wide does not jump over a spark. */
  swept(): null {
    return null
  }
  nearest(x: number, y: number, far: number): Point | null {
    if (!this.seen) return null
    let px = x
    let py = y
    for (let i = 0; i < 2; i++) {
      const { nx, ny } = this.touch(px, py)
      const distance = toEdge(this.now, px, py)
      px -= nx * distance
      py -= ny * distance
    }
    return Math.hypot(px - x, py - y) <= far ? { x: px, y: py } : null
  }
  onArm(x: number, y: number): boolean {
    return toArm(this.now, x, y) < toTrunk(this.now, x, y)
  }
  head(): Point | null {
    return this.seen ? { x: this.now.x, y: 470 - HEAD + this.now.dip } : null
  }

  drawn(): Body {
    const { hand, shoulder, elbow, x, dip } = this.now
    const width = 2 * (TRUNK.wide + TRUNK.r)
    const height = 2 * (TRUNK.tall + TRUNK.r)
    const figure: Figure = {
      head: { x, y: 470 + dip, r: HEAD },
      torso: { x: x - width / 2, y: 655 + dip - height / 2, width, height, r: TRUNK.r },
      arm: [shoulder, elbow, hand],
      armWidth: 2 * ARM,
      handRadius: HAND,
    }
    return this.seen ? { kind: 'figure', figure } : null
  }
  mask(): Mask | null {
    if (!this.seen) return null
    const mask = new Uint8Array(GRID.length)
    for (let row = 0; row < GRID.height; row++) {
      for (let column = 0; column < GRID.width; column++) {
        if (this.level((column + 0.5) * GRID.cell, (row + 0.5) * GRID.cell) > 0.5) mask[row * GRID.width + column] = 255
      }
    }
    return mask
  }
}
