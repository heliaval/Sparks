/** Generated moving people: round pieces, turned into the picture the model would give, then through the app's own outline finder. */
import { GRID, type VisionFrame } from '../../src/contracts.ts'
import { standing, type Arm, type Stance } from '../../src/render/bodies.ts'
import type { Piece } from '../../src/render/figure.ts'
import { Players } from '../../src/vision/players.ts'

export interface CastMember extends Stance {
  /** Spread fingers and tufts of hair, which the drawing must not show. */
  rough?: boolean
}

function pieces(member: CastMember): Piece[] {
  const { x, y, s, arms } = member
  const all = [...standing(member).pieces!]
  if (member.rough) {
    for (const [, [hx, hy]] of arms) for (let k = -2; k <= 2; k++) all.push([x + hx * s, y + hy * s, x + (hx + k * 17) * s, y + (hy - 62 + Math.abs(k) * 7) * s, 6 * s, 5 * s])
    for (let k = -3; k <= 3; k++) all.push([x + k * 9 * s, y - 45 * s, x + k * 15 * s, y - (78 - Math.abs(k) * 5) * s, 5 * s, 3 * s])
  }
  return all
}

/** How sure the model would be per cell. `shake` moves the edge by about that many stage pixels, differently in every picture. */
export function draw(cast: readonly CastMember[], shake: number, seed: number): Float32Array {
  const body = new Float32Array(GRID.length)
  const noise = (x: number, y: number) => {
    const at = (i: number, j: number) => {
      const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
      return v - Math.floor(v) - 0.5
    }
    const [i, j, fx, fy] = [Math.floor(x), Math.floor(y), x % 1, y % 1]
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
  }
  for (const member of cast)
    for (const [ax, ay, bx, by, ra, rb] of pieces(member)) {
      const r = Math.max(ra, rb) + 12
      const [dx, dy] = [bx - ax, by - ay]
      for (let j = Math.max(0, Math.floor((Math.min(ay, by) - r) / GRID.cell)); j < Math.min(GRID.height, (Math.max(ay, by) + r) / GRID.cell); j++)
        for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - r) / GRID.cell)); i < Math.min(GRID.width, (Math.max(ax, bx) + r) / GRID.cell); i++) {
          const [px, py] = [(i + 0.5) * GRID.cell, (j + 0.5) * GRID.cell]
          const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
          const far = Math.hypot(px - ax - dx * t, py - ay - dy * t) - ra - (rb - ra) * t + (shake ? noise(i / 2.5, j / 2.5) * 2 * shake : 0)
          const k = j * GRID.width + i
          body[k] = Math.max(body[k]!, Math.min(1, Math.max(0, 0.5 - far / 12)))
        }
    }
  return body
}

/** A camera for tests: 30 pictures a second of whatever cast it is given. */
export class CastCamera {
  private readonly players = new Players()
  private readonly masks: [Uint8Array, Uint8Array] = [new Uint8Array(GRID.length), new Uint8Array(GRID.length)]
  private count = 0

  see(cast: readonly CastMember[], mode: 1 | 2 | 'all', shake = 0): VisionFrame {
    const present = this.players.update(draw(cast, shake, ++this.count), 1 / 30, mode, this.masks)
    return { time: (this.count * 1000) / 30, status: 'ready', room: 'learned', masks: this.masks, present: [...present], people: this.players.people, hand: null }
  }
}

export const mix = (a: Arm, b: Arm, p: number): Arm => [0, 1].map((k) => [0, 1].map((n) => a[k]![n]! + (b[k]![n]! - a[k]![n]!) * p)) as unknown as Arm
export const DOWN: [Arm, Arm] = [
  [[-112, 230], [-104, 340]],
  [[112, 230], [106, 340]],
]
export const ASK: [Arm, Arm] = [DOWN[0], [[140, 78], [130, -40]]]
export const THROW: [Arm, Arm] = [
  [[-148, 126], [-178, 30]],
  [[132, 170], [176, 74]],
]
export const REACH: [Arm, Arm] = [
  [[-136, 150], [-206, 62]],
  [[124, 214], [164, 122]],
]
