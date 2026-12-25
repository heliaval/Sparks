import type { Point, Side } from '../contracts'
import { clamp, TUNE } from './tune'

interface Sample extends Point {
  /** Direction of movement, and how far it came since the sample before. */
  ux: number
  uy: number
  far: number
  /** Which swing it belongs to. Swings are counted, so pauses do not hide a habit. */
  swing: number
}

/**
 * Tells a hand that swings home the same way again and again from one that follows the sparks.
 * Sparks never fall in the same place, so a player's swings differ. A blind hand repeats itself.
 */
export class Habit {
  /** The present swing repeats earlier ones. */
  worn = false
  private readonly home: number
  private samples: Sample[] = []
  private last: (Point & { at: number }) | null = null
  private swing = 0
  private time = 0
  /** 0 is a new way, 1 a worn one. */
  private level = 0

  constructor(side: Side) {
    this.home = side ? 1 : -1
  }

  /** Call for every place of a moving hand, and with null while it rests. */
  follow(hand: Point | null, seconds: number): void {
    this.time += seconds
    const { last } = this
    if (!hand || !last) {
      this.last = hand && { ...hand, at: this.time }
      if (!hand) this.endSwing()
      return
    }
    const far = Math.hypot(hand.x - last.x, hand.y - last.y)
    if (far < 1) return
    // A camera shows a new place less often than this is called
    const passed = this.time - last.at
    this.last = { ...hand, at: this.time }
    const now: Sample = { x: hand.x, y: hand.y, ux: (hand.x - last.x) / far, uy: (hand.y - last.y) / far, far, swing: this.swing }
    if (now.ux * this.home < TUNE.strikeToward) {
      this.endSwing()
      return
    }
    const repeats = this.passes(now) >= TUNE.habitPasses
    this.level = Math.min(1, Math.max(0, this.level + (repeats ? passed / TUNE.habitIn : -passed / TUNE.habitOut)))
    if (this.level === 1) this.worn = true
    else if (this.level === 0) this.worn = false
    this.samples.push(now)
  }

  private endSwing(): void {
    if (this.samples.at(-1)?.swing !== this.swing) return
    this.swing++
    const oldest = this.swing - TUNE.habitSwings
    this.samples = this.samples.filter(({ swing }) => swing >= oldest)
  }

  /** How many earlier swings came through here in the same direction. */
  private passes({ x, y, ux, uy, swing }: Sample): number {
    let count = 0
    let counted = -1
    for (const sample of this.samples) {
      if (sample.swing === swing) break
      if (sample.swing === counted || sample.ux * ux + sample.uy * uy < TUNE.habitSame) continue
      // Distance to the line the hand went along, because a fast hand leaves wide gaps between two pictures
      const back = clamp((sample.x - x) * sample.ux + (sample.y - y) * sample.uy, 0, sample.far)
      if (Math.hypot(sample.x - sample.ux * back - x, sample.y - sample.uy * back - y) > TUNE.habitNear) continue
      count++
      counted = sample.swing
    }
    return count
  }
}
