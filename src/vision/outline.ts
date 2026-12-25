/**
 * One person as a clean line and a few places on the body.
 * The model says only where a body is. Everything here is read from that shape: the head from the narrowing at the neck, the hands from the ends of long thin parts.
 */
import { GAP_POINTS, GRID, OUTLINE_POINTS, type Mask, type Outline } from '../contracts'
import type { Hand, Posture } from './raise'

const { width: W, height: H, length: N, cell: CELL } = GRID
/** The grid with two extra cells around it. The inner ring repeats the edge, so a line leaves the picture instead of running along its border. */
const PW = W + 4
const PH = H + 4
const INSIDE = 127.5

/** Seconds in which small changes of an edge are averaged. A cell that changes by more than `JUMP` follows at once. */
const CALM = 0.09
const JUMP = 90
/** Stage pixels between points while smoothing, and how often each point is averaged with its neighbors. */
const FINE = 5
const PASSES = 4
const MOST_FINE = 1400

/** All in head radii. A limb is a part no wider than `THIN` for at least `LONG` from its tip. */
const THIN = 1.75
const LONG = 2
const SURE = 3.4
/** The middle of the torso is at most this far below the head. Further means a child on the shoulders of someone. */
const TALL = 8.5
/** Radius of a head as a share of half the width of a torso, and the least share of the head that was seen. */
const NARROW = 0.63
const LEAST = 0.65
/** Hands hang at most this far below the head. Below are the feet. */
const REACH = 7.5

/** A head at the top of the picture ends within one radius of its middle, a hat within 1.8. What reaches the top further out is a raised arm. */
const PAST_HEAD = 2

/** Seconds after which a head that is not seen is looked for from scratch. */
const FORGET = 0.4

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/* ---------- Tracing ---------- */

/** Crossings of all lines of one shape, one line after the other, in stage pixels. */
const traced = new Float32Array(N * 4)
const visited = new Uint8Array(PW * PH)
const fineX = new Float32Array(MOST_FINE)
const fineY = new Float32Array(MOST_FINE)
const nextX = new Float32Array(MOST_FINE)
const nextY = new Float32Array(MOST_FINE)
interface Loop {
  from: number
  to: number
  /** Positive around a body, negative around a hole in it. */
  area: number
}
/** Steps over the edges of a square: top, right, bottom, left. */
const OVER = [-PW, 1, PW, -1] as const

/** Walks around every edge of the shape with the body on the right hand: around a body clockwise on the screen. */
function trace(field: Float32Array, x0: number, x1: number, y0: number, y1: number): Loop[] {
  const loops: Loop[] = []
  let end = 0
  for (let y = y0; y <= y1; y++) visited.fill(0, y * PW + x0, y * PW + x1 + 1)
  const cross = (cell: number, edge: number) => {
    const a = edge === 1 ? cell + 1 : edge === 2 ? cell + PW : cell
    const b = edge === 0 ? cell + 1 : edge === 3 ? cell + PW : cell + PW + 1
    const share = (INSIDE - field[a]!) / (field[b]! - field[a]!)
    const [x, y] = [(cell % PW) - 1.5 + (edge === 1 ? 1 : 0), Math.floor(cell / PW) - 1.5 + (edge === 2 ? 1 : 0)]
    traced[end++] = (edge === 0 || edge === 2 ? x + share : x) * CELL
    traced[end++] = (edge === 1 || edge === 3 ? y + share : y) * CELL
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const start = y * PW + x
      // Every line crosses the top of some square from the body to the outside
      if (!(field[start]! > INSIDE && field[start + 1]! <= INSIDE) || visited[start]! & 1) continue
      const from = end
      let [cell, entry] = [start, 0]
      do {
        visited[cell]! |= 1 << entry
        cross(cell, entry)
        const [a, b, c, d] = [field[cell]!, field[cell + 1]!, field[cell + PW + 1]!, field[cell + PW]!]
        // Corners clockwise. The line leaves where the next corner clockwise is inside again.
        const corner = [a > INSIDE, b > INSIDE, c > INSIDE, d > INSIDE]
        const out = (edge: number) => !corner[edge]! && corner[(edge + 1) & 3]!
        const both = (corner[0] === corner[2]) && (corner[1] === corner[3])
        let exit = (entry + 1) & 3
        if (both) exit = (a + b + c + d) / 4 > INSIDE ? (entry + 1) & 3 : (entry + 3) & 3
        else while (!out(exit)) exit = (exit + 1) & 3
        cell += OVER[exit]!
        entry = (exit + 2) & 3
      } while ((cell !== start || entry !== 0) && end < traced.length - 2)
      let area = 0
      for (let i = from, j = end - 2; i < end; j = i, i += 2) area += traced[j]! * traced[i + 1]! - traced[i]! * traced[j + 1]!
      loops.push({ from, to: end, area: area / 2 })
      if (end > traced.length - 4000) return loops
    }
  return loops
}

/** Spreads points evenly over a line and smooths them. Returns how many are in `fineX` and `fineY`. */
function smooth({ from, to }: Loop): number {
  let length = 0
  for (let i = from, j = to - 2; i < to; j = i, i += 2) length += Math.hypot(traced[i]! - traced[j]!, traced[i + 1]! - traced[j + 1]!)
  const count = clamp(Math.round(length / FINE), 24, MOST_FINE)
  spread(traced, from, to, length, count, fineX, fineY)
  for (let pass = 0; pass < PASSES; pass++) {
    for (let i = 0; i < count; i++) {
      const [a, b] = [i ? i - 1 : count - 1, i + 1 < count ? i + 1 : 0]
      nextX[i] = (fineX[a]! + 2 * fineX[i]! + fineX[b]!) / 4
      nextY[i] = (fineY[a]! + 2 * fineY[i]! + fineY[b]!) / 4
    }
    fineX.set(nextX.subarray(0, count))
    fineY.set(nextY.subarray(0, count))
  }
  return count
}
function spread(line: Float32Array, from: number, to: number, length: number, count: number, xs: Float32Array, ys: Float32Array): void {
  const step = length / count
  let k = 0
  let walked = 0
  for (let i = from; i < to && k < count; i += 2) {
    const j = i + 2 < to ? i + 2 : from
    const [dx, dy] = [line[j]! - line[i]!, line[j + 1]! - line[i + 1]!]
    const piece = Math.hypot(dx, dy)
    while (k < count && k * step <= walked + piece) {
      const t = piece ? (k * step - walked) / piece : 0
      xs[k] = line[i]! + dx * t
      ys[k++] = line[i + 1]! + dy * t
    }
    walked += piece
  }
  for (; k < count; k++) [xs[k], ys[k]] = [line[from]!, line[from + 1]!]
}
/** Writes the smoothed line as `out.length / 2` even points from the point `first` on. */
function settle(count: number, first: number, out: Outline): void {
  const points = out.length / 2
  for (let k = 0; k < points; k++) {
    const at = first + (k * count) / points
    const i = Math.floor(at)
    const t = at - i
    const [a, b] = [i % count, (i + 1) % count]
    out[k * 2] = fineX[a]! + (fineX[b]! - fineX[a]!) * t
    out[k * 2 + 1] = fineY[a]! + (fineY[b]! - fineY[a]!) * t
  }
}

/* ---------- A person ---------- */

export interface Place {
  x: number
  y: number
  confidence: number
}
interface Circle {
  x: number
  y: number
  r: number
}
interface Tip extends Hand {
  confidence: number
}

export class Figure {
  readonly outline: Outline = new Float32Array(OUTLINE_POINTS * 2)
  readonly gaps: readonly [Outline, Outline] = [new Float32Array(GAP_POINTS * 2), new Float32Array(GAP_POINTS * 2)]
  gapCount = 0
  /** False until the first line was found. */
  drawn = false
  readonly head = { x: 0, y: 0, r: 0, confidence: 0 }
  readonly shoulders: readonly [Place, Place] = [
    { x: 0, y: 0, confidence: 0 },
    { x: 0, y: 0, confidence: 0 },
  ]
  readonly hands: readonly [Place, Place] = [
    { x: 0, y: 0, confidence: 0 },
    { x: 0, y: 0, confidence: 0 },
  ]
  /** For the gesture. Null when no head was found. */
  posture: Posture | null = null

  private readonly field = new Float32Array(PW * PH)
  /** Half the width of the shape below the head, on the narrower side. A hanging arm or a bag widens only one. */
  private slim = Infinity
  /** Shoulders from the middle, in head radii, from pictures in which they were seen. */
  private wide = 1.7
  /** Seconds since the head was last seen, and where the torso was in the last picture. */
  private lost = Infinity
  private torso = 0
  /** Where the outline starts, beside the middle of the torso. */
  private start = 0
  /** Seconds in which a better head was seen elsewhere. */
  private doubt = 0

  reset(): void {
    this.drawn = false
    this.gapCount = 0
    this.field.fill(0)
    this.head.r = this.head.confidence = 0
    for (const place of [...this.shoulders, ...this.hands]) place.confidence = 0
    this.wide = 1.7
    this.lost = Infinity
    this.start = 0
    this.posture = null
  }

  /** `mask` is this person alone, `x` and `y` the middle of the torso and `r` half its width, in cells. `seen` is a head that stands out in the shape. */
  update(mask: Mask, x: number, y: number, r: number, seconds: number, seen?: Circle): void {
    const box = this.blend(mask, seconds)
    if (!box) return void (this.posture = null)
    const loops = trace(this.field, ...box)
    let body: Loop | null = null
    for (const loop of loops) if (loop.area > (body?.area ?? 0)) body = loop
    if (!body) return void (this.posture = null)
    this.findHead(mask, x, y, r, seconds, seen)
    const headR = this.head.r || r * CELL * 0.5

    this.gapCount = 0
    for (const hole of loops.filter((loop) => loop.area < -0.5 * headR * headR).sort((a, b) => a.area - b.area).slice(0, 2)) settle(smooth(hole), 0, this.gaps[this.gapCount++]!)

    const count = smooth(body)
    // Starts below the torso and near the last start, so the points stay in place while the arms move
    const under = (x + 0.5) * CELL + clamp(this.start, -r * CELL, r * CELL)
    let first = 0
    let best = -Infinity
    for (let i = 0; i < count; i++) {
      const low = fineY[i]! - 0.7 * Math.abs(fineX[i]! - under)
      if (low > best) [best, first] = [low, i]
    }
    this.start = fineX[first]! - (x + 0.5) * CELL
    settle(count, first, this.outline)
    this.drawn = true
    this.findShoulders(mask)
    this.findHands(mask, count, first, seconds)
    const { head } = this
    const unit = clamp(Math.min(r * CELL, this.slim) * NARROW, LEAST * head.r, head.r)
    this.posture = head.confidence > 0.2 ? { head, unit, hands: [this.tips[0], this.tips[1]], clear: this.clearAbove(mask) && (y + 0.5) * CELL - head.y < TALL * head.r } : null
  }

  /** Follows the mask: calm where little changes, at once where a body arrives or leaves. Returns the squares to look at. */
  private blend(mask: Mask, seconds: number): [number, number, number, number] | null {
    const { field } = this
    const calm = this.drawn ? 1 - Math.exp(-seconds / CALM) : 1
    let [x0, x1, y0, y1]: number[] = [W, -1, H, -1]
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0, p = (y + 2) * PW + 2; x < W; x++, i++, p++) {
        const now = field[p]!
        const off = mask[i]! - now
        if (off === 0 && now === 0) continue
        const next = off > JUMP || off < -JUMP ? mask[i]! : now + off * calm
        field[p] = next < 1 ? 0 : next
        if (next <= INSIDE) continue
        if (x < x0!) x0 = x
        if (x > x1!) x1 = x
        if (y < y0!) y0 = y
        if (y > y1!) y1 = y
      }
    if (x1! < 0) return null
    // Repeats the border once outside the picture
    for (let x = 2; x < W + 2; x++) {
      field[PW + x] = field[2 * PW + x]!
      field[(H + 2) * PW + x] = field[(H + 1) * PW + x]!
    }
    for (let y = 1; y < H + 3; y++) {
      field[y * PW + 1] = field[y * PW + 2]!
      field[y * PW + W + 2] = field[y * PW + W + 1]!
    }
    return [Math.max(0, x0! - 1), Math.min(PW - 2, x1! + 3), Math.max(0, y0! - 1), Math.min(PH - 2, y1! + 3)]
  }

  /**
   * Looks for the head where it was, then above the torso. Raised arms beside the head can hide its shape:
   * then the best place for a circle of its size near the last one counts, and for a moment the last place itself.
   */
  private findHead(mask: Mask, x: number, y: number, r: number, seconds: number, seen?: Circle): void {
    const { head } = this
    this.lost += seconds
    const [hx, hy, hr] = [head.x / CELL - 0.5 + x - this.torso, head.y / CELL - 0.5, head.r / CELL]
    // Never as low as the middle of the torso
    const known = this.lost < FORGET && hy + hr * 0.5 < y
    this.torso = x
    const usual = (seen: Circle) => seen.r > r * 0.22 && seen.r < r * 1.05 && seen.r > 1 && Math.abs(seen.x - x) < r * 1.6 + 2
    const near = known ? this.headAbove(mask, hx, hy + hr * 0.5, r) : null
    const same = near && usual(near) && Math.hypot(near.x - hx, near.y - hy) < hr * 1.2 + 1 && near.r > hr * 0.75 && near.r < hr * 1.2
    const above = same || !seen ? null : this.headAbove(mask, seen.x, seen.y + seen.r * 0.5, r)
    // Straight above it may be an arm
    const shown = seen && above && Math.hypot(above.x - seen.x, above.y - seen.y) > seen.r * 0.7 ? seen : (above ?? seen)
    const other = same ? null : (shown ?? this.headAbove(mask, x, y, r))
    const armsUp = this.tips.some((tip) => tip !== null && tip.y < head.y + 1.5 * head.r)
    if (same) this.setHead(near, 0.95, armsUp ? 0 : Math.min(1, seconds * 3), seconds)
    else {
      // A head clearly further up for a while means the last place was wrong, and a larger one that it was found in part only, unless it is a raised arm that touches it
      const higher = other !== null && usual(other) && other.y < hy - hr
      const larger = !armsUp && other !== null && usual(other) && other.r > hr * 1.4
      this.doubt = !higher && !larger ? 0 : higher && !armsUp ? FORGET : this.doubt + seconds
      const again = known && this.doubt < FORGET ? this.refind(mask, hx, hy, hr) : null
      if (again) this.setHead({ ...again, r: hr }, 0.6, 0, seconds)
      else if (other && usual(other)) this.setHead(other, 0.7, 1, Infinity)
      else if (known) {
        this.setHead({ x: hx, y: hy, r: hr }, 0.25, 0, Infinity)
        return
      } else {
        // Only the top is known, as with someone half in the picture
        const top = this.topAbove(mask, x, y)
        this.setHead({ x, y: top + r * 0.5, r: r * 0.5 }, 0.2, 1, Infinity)
        return
      }
    }
    this.lost = 0
  }

  private setHead(seen: Circle, confidence: number, size: number, seconds: number): void {
    const { head } = this
    head.r += (seen.r * CELL - head.r) * size
    follow(head, (seen.x + 0.5) * CELL, (seen.y + 0.5) * CELL, head.r, seconds)
    head.confidence = confidence
  }

  /** The highest row that can be reached straight up from here inside the body. */
  private topAbove(mask: Mask, x: number, y: number): number {
    const column = clamp(Math.round(x), 0, W - 1)
    let top = clamp(Math.round(y), 0, H - 1)
    for (let tries = 0; tries < 6 && mask[top * W + column]! < 128; tries++) top = Math.min(H - 1, top + 1)
    while (top > 0 && mask[(top - 1) * W + column]! >= 128) top--
    return top
  }

  /** Goes up to the top, then down again until the shape narrows, which is the neck, or widens a lot, which are the shoulders. */
  private headAbove(mask: Mask, x: number, y: number, r: number): Circle | null {
    const own = (cx: number, row: number) => cx >= 0 && cx < W && mask[row * W + cx]! >= 128
    const across = (c: number, row: number) => {
      let [left, right] = [c, c]
      while (own(left - 1, row)) left--
      while (own(right + 1, row)) right++
      return right - left + 1
    }
    const top = this.topAbove(mask, x, y)
    let [middle, widest, sum, rows] = [clamp(Math.round(x), 0, W - 1), 0, 0, 0]
    for (let row = top; row < Math.min(H, top + r * 2.2 + 2); row++) {
      let c = Math.round(middle)
      if (!own(c, row)) c = own(c - 1, row) ? c - 1 : own(c + 1, row) ? c + 1 : -1
      if (c < 0) return null
      let [left, right] = [c, c]
      while (own(left - 1, row)) left--
      while (own(right + 1, row)) right++
      // Edges between two cells, from how full the cells beside are
      const edge = (cx: number) => (cx < 0 || cx >= W ? 0 : mask[row * W + cx]! / 255)
      const width = right - left + 1 + edge(left - 1) + edge(right + 1)
      const deep = row - top
      const neck = widest > 0 && width < widest * 0.88 && deep >= widest * 0.5
      // Shoulders without a neck, as with long hair or a hood
      const shoulders = widest > 0 && deep > 2 && width > Math.max(widest * 1.45, widest + 2)
      // The brim of a hat is wide for a few rows only
      if (shoulders) {
        let brim = false
        for (let below = row + 1; below < Math.min(H, row + 2 + widest * 0.5) && !brim; below++) brim = own(c, below) && across(c, below) <= widest * 1.2
        if (brim) {
          rows++
          sum += middle
          continue
        }
      }
      if (neck || (shoulders && deep > widest * 0.8)) return { x: sum / rows, y: top + widest * 0.55, r: widest / 2 }
      if (shoulders) return null
      widest = Math.max(widest, width)
      middle = (left + right) / 2
      sum += middle
      rows++
    }
    return null
  }

  /** The place near the last one where a circle of the head's size fits best. */
  private refind(mask: Mask, hx: number, hy: number, hr: number): { x: number; y: number } | null {
    const reach = Math.ceil(hr * 0.9 + 1)
    const ring = 12
    let best = -Infinity
    let place = null
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        let score = -0.6 * Math.hypot(dx, dy) / hr
        for (let k = 0; k < ring; k++) {
          const [c, s] = [Math.cos((k / ring) * 2 * Math.PI), Math.sin((k / ring) * 2 * Math.PI)]
          const at = (far: number) => {
            const [cx, cy] = [Math.round(hx + dx + c * far), Math.round(hy + dy + s * far)]
            return cx >= 0 && cx < W && cy >= 0 && cy < H && mask[cy * W + cx]! >= 128
          }
          // Inside filled, outside empty except below, where the neck is
          if (at(hr * 0.75)) score += 2 / ring
          if (s < 0.5 && !at(hr * 1.3)) score += 1 / ring
        }
        if (score > best) [best, place] = [score, { x: hx + dx, y: hy + dy }]
      }
    return best > 2.3 ? place : null
  }

  /** Where the shape is as wide as shoulders, two head radii below the head. With raised arms there is no such place, and the last width is used. */
  private findShoulders(mask: Mask): void {
    const { head, shoulders } = this
    const row = Math.round((head.y + head.r * 2.3) / CELL - 0.5)
    const c = clamp(Math.round(head.x / CELL - 0.5), 0, W - 1)
    const ends = [0, 0]
    if (row < H && mask[row * W + c]! >= 128)
      for (const side of [0, 1]) {
        const step = side ? 1 : -1
        let end = c
        while (end + step >= 0 && end + step < W && mask[row * W + end + step]! >= 128) end += step
        ends[side] = (Math.abs(end - c) * CELL) / head.r
      }
    this.slim = Math.min(...ends) * head.r || Infinity
    // Arms that are out make the shape wider than any shoulders
    const seen = Math.min(ends[0]!, ends[1]!) > 1 && Math.max(ends[0]!, ends[1]!) < 3
    if (seen && head.confidence > 0.9) this.wide += (clamp((ends[0]! + ends[1]!) / 2 - 0.35, 1.1, 2.2) - this.wide) * 0.1
    for (const side of [0, 1] as const) {
      const place = shoulders[side]
      place.x = head.x + (side ? 1 : -1) * this.wide * head.r
      place.y = head.y + 2.2 * head.r
      place.confidence = row >= H ? 0 : head.confidence * (seen ? 0.7 : 0.4)
    }
  }

  private readonly tips: [Tip | null, Tip | null] = [null, null]

  /**
   * Hands are the ends of long thin parts of the outline that are not the head.
   * Going clockwise from below, the arm on the left of the screen comes before the head and the other after it, also when arms cross.
   */
  private findHands(mask: Mask, count: number, first: number, seconds: number): void {
    const { head, hands, tips } = this
    tips[0] = tips[1] = null
    const R = head.r
    let length = 0
    for (let i = 0; i < count; i++) length += Math.hypot(fineX[i]! - fineX[(i + 1) % count]!, fineY[i]! - fineY[(i + 1) % count]!)
    const step = length / count
    const wrap = (i: number) => ((i % count) + count) % count
    const most = Math.min(Math.floor(count / 2) - 1, Math.ceil((SURE * R) / step))
    let crown = 0
    let nearest = Infinity
    for (let i = 0; i < count; i++) {
      const far = Math.hypot(fineX[i]! - head.x, fineY[i]! - head.y + R)
      if (far < nearest) [nearest, crown] = [far, i]
    }
    // How far one can go from here in both directions before the two sides are further apart than a limb is wide
    const reach = nextX
    for (let i = 0; i < count; i++) {
      let k = 1
      while (k < most && Math.hypot(fineX[wrap(i + k)]! - fineX[wrap(i - k)]!, fineY[wrap(i + k)]! - fineY[wrap(i - k)]!) < THIN * R) k++
      // Among equals the point at the very end wins: there the sides are closest
      const half = Math.max(1, Math.round((0.7 * R) / step))
      reach[i] = k * step - 0.3 * Math.hypot(fineX[wrap(i + half)]! - fineX[wrap(i - half)]!, fineY[wrap(i + half)]! - fineY[wrap(i - half)]!)
    }
    const order = (i: number) => wrap(i - first)
    const best = [0, 0]
    const window = Math.max(1, Math.round((1.2 * R) / step))
    for (let i = 0; i < count; i++) {
      if (reach[i]! < (LONG - 0.5) * R) continue
      let top = true
      for (let k = 1; k <= window && top; k++) top = reach[i]! > reach[wrap(i - k)]! && reach[i]! >= reach[wrap(i + k)]!
      if (!top) continue
      const half = Math.round((0.75 * R) / step)
      const [a, b] = [wrap(i - half), wrap(i + half)]
      const [x, y] = [(fineX[a]! + fineX[b]!) / 2, (fineY[a]! + fineY[b]!) / 2]
      // Someone so tall that the head reaches the top cannot hold a hand visibly above it
      const cut = fineY[i]! < (head.y - R < 2 * CELL ? 2 * CELL : 4)
      // A notch between arm and head is as narrow as a limb, but bends the other way
      if ((fineX[i]! - fineX[a]!) * (fineY[b]! - fineY[i]!) - (fineY[i]! - fineY[a]!) * (fineX[b]! - fineX[i]!) <= 0) continue
      if (Math.hypot(x - head.x, y - head.y) < 1.35 * R || fineY[i]! > Math.min(H * CELL - 4, head.y + REACH * R) || fineX[i]! < -4 || fineX[i]! > W * CELL + 4) continue
      const side = order(i) < order(crown) ? 0 : 1
      const confidence = clamp((reach[i]! / R - LONG + 0.8) / (SURE - LONG), 0.3, 0.95) * (cut ? 0.5 : 1)
      // Of two likely ends the one that was the hand just now, so it does not jump back and forth
      const last = hands[side]
      // A hand held up counts more than a bag or a box beside the body
      const raised = y < head.y - R ? 0.5 : 0
      const score = confidence + raised + (last.confidence > 0 && Math.hypot(x - last.x, y - last.y) < 1.2 * R ? 0.4 : 0)
      if (score > best[side]!) {
        best[side] = score
        tips[side] = { x, y, cut, confidence }
      }
    }
    for (const side of [0, 1] as const) {
      const [place, tip] = [hands[side], tips[side]]
      if (!tip) {
        tips[side] = this.cutArm(mask, side)
        place.confidence = Math.max(0, place.confidence - seconds * 6)
        continue
      }
      follow(place, tip.x, tip.y, R, place.confidence > 0 ? seconds : Infinity)
      place.confidence = tip.confidence
    }
  }

  /**
   * Of somebody so tall or near that the head reaches the top, a raised arm leaves the picture right beside it, and the model often fills the gap between
   * both: there is no thin part any more. The hand is then above the end of the top row.
   */
  private cutArm(mask: Mask, side: 0 | 1): Tip | null {
    const { x, y, r, confidence } = this.head
    if (y - r >= 2 * CELL || confidence < 0.5) return null
    /** How far the top row goes on to the left or to the right. */
    const reach = (step: number) => {
      let end = clamp(Math.round(x / CELL - 0.5), 0, W - 1)
      while (end + step >= 0 && end + step < W && mask[W + end + step]! >= 128) end += step
      return Math.abs((end + 0.5) * CELL - x)
    }
    const step = side ? 1 : -1
    // Far on both sides is a head that came much nearer since the last picture
    return reach(step) < PAST_HEAD * r || reach(-step) >= PAST_HEAD * r ? null : { x: x + step * (reach(step) - 0.4 * r), y: 4, cut: true, confidence: 0.3 }
  }

  /** Whether the space right above the head is empty. */
  private clearAbove(mask: Mask): boolean {
    const { x, y, r } = this.head
    let [filled, all] = [0, 0]
    for (let row = Math.max(0, Math.round((y - 2.7 * r) / CELL)); row < (y - 1.6 * r) / CELL; row++)
      for (let c = Math.max(0, Math.round((x - 0.5 * r) / CELL - 0.5)); c <= Math.min(W - 1, (x + 0.5 * r) / CELL - 0.5); c++) {
        all++
        if (mask[row * W + c]! >= 128) filled++
      }
    return filled <= all * 0.25
  }
}

/** Moves a place toward where it was seen: calm for small differences, at once for large ones. */
function follow(place: { x: number; y: number }, x: number, y: number, r: number, seconds: number): void {
  const far = Math.hypot(x - place.x, y - place.y) / r
  const k = seconds === Infinity ? 1 : 1 - Math.exp((-seconds / 0.1) * (1 + 40 * far * far))
  place.x += (x - place.x) * k
  place.y += (y - place.y) * k
}
