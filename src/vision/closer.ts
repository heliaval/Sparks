/**
 * A second, closer look at one part of the picture in the home view.
 * The model sees the whole picture small and loses people far away and raised hands. One more run on a part of it finds them.
 */
import { GRID, STAGE, type Person } from '../contracts'

const { width: W, height: H, length: N } = GRID
/** A part of the stage, in shares of its width and height. */
export interface Part {
  x: number
  y: number
  width: number
  height: number
  /** Made for someone far away. */
  far?: boolean
}
/** The height of heads in three overlapping parts, small enough to find someone three times as far away as a player. */
const SWEEP: readonly Part[] = [0, 0.32, 0.64].map((x) => ({ x, y: 0.08, width: 0.36, height: 0.45 }))
/** People smaller than this are looked at more often. */
const SMALL = 0.7
/** Seconds an answer is kept, and how much a cell may change until then. */
const KEEP = 0.5
const KEEP_MOVING = 0.11
const SAME = 48

export class Closer {
  private readonly found = new Float32Array(N)
  private readonly until = new Float64Array(N)
  /** Until when an answer counts although the picture changed: for small people, who are lost otherwise while they walk. */
  private readonly loose = new Float64Array(N)
  private readonly before = new Uint8ClampedArray(N * 4)
  private time = 0
  private turn = 0
  private sweep = 0
  private person = 0

  /** Where to look next: a person and a part of the room in turn. Someone small or with a hand up comes before others. */
  next(people: readonly Person[]): Part {
    const wanting = people.filter(({ size, raise, head, hands }) => size < SMALL || raise > 0 || hands.some((hand) => hand.confidence > 0 && hand.y < head.y + head.r))
    const list = wanting.length ? wanting : people
    this.turn++
    // Forearms count while somebody raises a hand, so with several people each still gets a look before the last one is forgotten
    if (!list.length || this.turn % (people.some(({ raise }) => raise > 0) ? 4 : 2) === 0) return SWEEP[this.sweep++ % SWEEP.length]!
    const { head, size } = list[this.person++ % list.length]!
    // Someone small from hands to feet, someone near from hands to chest. Two sizes in turn, since the model may miss a hand at one of them.
    const far = size < SMALL
    const width = Math.min(0.75, Math.max(0.2, ((far ? 26 : 11.5) * head.r * (this.person % 2 ? 1 : 1.25)) / STAGE.width))
    const height = Math.min(1, width * 1.25)
    const inside = (v: number, size: number) => Math.min(1 - size, Math.max(0, v))
    return { x: inside(head.x / STAGE.width - width / 2, width), y: inside((head.y - 4.4 * head.r) / STAGE.height, height), width, height, far }
  }

  /** Keeps the answer for one part: `sure` holds the alpha of the whole grid, filled only there. */
  keep(sure: Uint8ClampedArray, pixels: Uint8ClampedArray, { x, y, width, height, far }: Part): void {
    // The outermost cells of a part mix with what is outside
    const [x0, x1] = [x > 0 ? Math.ceil(x * W) + 1 : 0, x + width < 0.999 ? Math.floor((x + width) * W) - 1 : W]
    const [y0, y1] = [y > 0 ? Math.ceil(y * H) + 1 : 0, y + height < 0.999 ? Math.floor((y + height) * H) - 1 : H]
    for (let row = y0; row < y1; row++)
      for (let i = row * W + x0; i < row * W + x1; i++) {
        this.found[i] = sure[i * 4 + 3]! / 255
        this.until[i] = this.time + KEEP
        this.loose[i] = far ? this.time + KEEP_MOVING : 0
        for (let k = i * 4; k < i * 4 + 3; k++) this.before[k] = pixels[k]!
      }
  }

  /** Adds what closer looks found, where the picture is still the same and does not look like the empty room. */
  addTo(body: Float32Array, pixels: Uint8ClampedArray, seconds: number, different: Float32Array | null): void {
    this.time += seconds
    const { found, until, loose, before, time } = this
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      if (found[i]! <= body[i]! || until[i]! < time || (different && different[i]! < 0.15)) continue
      if (loose[i]! > time || Math.abs(pixels[p]! - before[p]!) + Math.abs(pixels[p + 1]! - before[p + 1]!) + Math.abs(pixels[p + 2]! - before[p + 2]!) < SAME) body[i] = found[i]!
    }
  }

  reset(): void {
    this.until.fill(0)
    this.loose.fill(0)
  }
}
