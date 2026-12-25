/** A drawn player in front of a simulated camera: what they really do, and the pictures the camera part gets of it. Nobody here is a recording. */
import { GRID, type PerSide, type Point } from '../../src/contracts'
import { createRng, type Rng } from '../../src/core/rng'

export type Place = 'laptop' | 'booth'
/** All in pixels of the camera picture, 1280 by 720, and seconds. */
interface Setup {
  /** Middle and neck, and how large: 1 is a player at the booth. */
  x: number
  neck: number
  size: number
  /** Seconds between two pictures, from and to. */
  gap: [number, number]
  /** Seconds from a picture to its outline. */
  late: number
  /** How far an edge shakes from picture to picture, from one end to the other. */
  shake: [number, number]
  chair: boolean
  /** Pieces and whole players that are lost, per second. */
  holes: number
  gone: number
}
export const SETUPS: Record<Place, Setup> = {
  laptop: { x: 570, neck: 285, size: 2.5, gap: [1 / 28, 1 / 17], late: 0.045, shake: [4, 12], chair: true, holes: 1.5, gone: 1 / 15 },
  booth: { x: 560, neck: 300, size: 1, gap: [0.032, 0.0347], late: 0.035, shake: [2, 4], chair: false, holes: 0.3, gone: 0 },
}

/** Where the hands are and how far the body leans, from the place of the setup. */
export interface Pose {
  lean: Point
  hands: PerSide<Point>
  /** How much larger each arm looks because it reaches toward the camera. 1 without it. */
  near?: PerSide<number>
}
export type Act = (time: number) => Pose
export const HAND = 27
export const ARM = 21

export const shoulder = ({ x, neck, size }: Setup, { lean }: Pose, side: 0 | 1): Point => ({ x: x + lean.x + (side ? 58 : -58) * size, y: neck + lean.y + 32 * size })
export const headOf = ({ x, neck, size }: Setup, { lean }: Pose): Point => ({ x: x + lean.x, y: neck + lean.y - 82 * size })
/** Arms down, or resting low beside the body. */
export const rest = ({ x, neck, size }: Setup): PerSide<Point> => [{ x: x - 105 * size, y: neck + 170 * size }, { x: x + 105 * size, y: neck + 170 * size }]

function piece(px: number, py: number, ax: number, ay: number, bx: number, by: number, r: number): number {
  const [dx, dy] = [bx - ax, by - ay]
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  const [ex, ey] = [px - ax - dx * t, py - ay - dy * t]
  return Math.sqrt(ex * ex + ey * ey) - r
}

export class Camera {
  readonly setup: Setup
  /** Switches off everything that is wrong with the picture. */
  clean = false
  private readonly random: Rng
  private readonly chair: PerSide<{ seen: boolean; until: number }> = [{ seen: false, until: 1 }, { seen: true, until: 2 }]
  private hole: { at: Point; r: number; left: number } | null = null
  private lost = 0
  /** Shake of the edges: one value every 64 pixels. */
  private readonly waves = new Float32Array(22 * 13)

  constructor(place: Place, seed: number) {
    this.setup = SETUPS[place]
    this.random = createRng(seed)
  }

  /** Seconds until the next picture. */
  gap(): number {
    const [from, to] = this.setup.gap
    return from + (to - from) * this.random()
  }

  take(time: number, gap: number, pose: Pose): Float32Array {
    const { setup, random, waves } = this
    const { x, neck, size, shake } = setup
    const body = new Float32Array(GRID.length)
    const [nx, ny] = [x + pose.lean.x, neck + pose.lean.y]
    const strong = this.clean ? 0 : (shake[0] + (shake[1] - shake[0]) * random()) / 2
    for (let k = 0; k < waves.length; k++) waves[k] = (random() * 2 - 1) * strong
    if (!this.clean) this.goWrong(time, gap, pose)
    if (this.lost > 0) return body
    const head = headOf(setup, pose)
    const chairs = setup.chair && !this.clean ? this.chair.map(({ seen }) => seen) : [false, false]
    const arms = ([0, 1] as const).map((side) => [shoulder(setup, pose, side), pose.hands[side], size * (pose.near?.[side] ?? 1)] as const)
    for (let i = 0; i < GRID.length; i++) {
      const px = ((i % GRID.width) + 0.5) * GRID.cell
      const py = (Math.floor(i / GRID.width) + 0.5) * GRID.cell
      let far = Math.min(
        piece(px, py, head.x, head.y, head.x, head.y, 48 * size),
        piece(px, py, nx, ny - 40 * size, nx, ny + 10 * size, 20 * size),
        piece(px, py, nx, ny + 70 * size, nx, ny + 220 * size, 76 * size),
        piece(px, py, nx - 34 * size, ny + 250 * size, nx - 34 * size, ny + 640 * size, 28 * size),
        piece(px, py, nx + 34 * size, ny + 250 * size, nx + 34 * size, ny + 640 * size, 28 * size),
      )
      for (const [from, to, wide] of arms) far = Math.min(far, piece(px, py, from.x, from.y, to.x, to.y, ARM * wide), piece(px, py, to.x, to.y, to.x, to.y, HAND * wide))
      // The chair stands still, whatever the player does
      if (chairs[0]) far = Math.min(far, piece(px, py, x - 225, neck + 100, x - 225, 760, 55))
      if (chairs[1]) far = Math.min(far, piece(px, py, x + 225, neck + 100, x + 225, 760, 55))
      if (this.hole) far = Math.max(far, this.hole.r - Math.hypot(px - this.hole.at.x, py - this.hole.at.y))
      if (far > 30) continue
      body[i] = Math.min(1, Math.max(0, 0.5 - (far + this.wave(px, py)) / 14))
    }
    return body
  }

  private wave(x: number, y: number): number {
    const [u, v] = [x / 64, y / 64]
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const [fx, fy] = [u - i, v - j]
    const at = (a: number, b: number) => this.waves[b * 22 + a]!
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
  }

  private goWrong(time: number, gap: number, pose: Pose): void {
    const { random, setup } = this
    for (const one of this.chair)
      if (time > one.until) {
        one.seen = !one.seen
        one.until = time + 0.2 + 1.6 * random()
      }
    if (this.hole && --this.hole.left <= 0) this.hole = null
    if (!this.hole && random() < setup.holes * gap) {
      const side = random() < 0.5 ? 0 : 1
      const [from, to] = [shoulder(setup, pose, side), pose.hands[side]]
      const part = 0.25 + 0.85 * random()
      this.hole = { at: { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, r: (18 + 14 * random()) * setup.size, left: 1 + Math.floor(random() * 3) }
    }
    this.lost--
    if (this.lost <= 0 && random() < setup.gone * gap) this.lost = 2 + Math.floor(random() * 3)
  }
}

/** Moves gently from 0 to 1 as an arm does. */
export const ease = (share: number): number => {
  const t = Math.min(1, Math.max(0, share))
  return t * t * t * (10 - 15 * t + 6 * t * t)
}
export const between = (a: Point, b: Point, share: number): Point => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share })
