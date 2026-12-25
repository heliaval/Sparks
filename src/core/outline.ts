import { GRID, type Body, type Mask, type Point } from '../contracts'
import { NOWHERE, SOFT, type Head, type Solid, type Touch } from './solid'
import { clamp, TUNE } from './tune'

const { width: W, height: H, cell: CELL, length: N } = GRID

/** Cells of the edge that must move fast for a moving arm. Fewer is flicker. */
const FAST_CELLS = 8
/** Seconds without a new picture after which nothing counts as moving, and the longest that a movement is carried on between pictures. */
const STALE = 0.25
const CARRY = 1 / 30
/** Smallest body in cells. */
const LEAST = 120
/** Distances further from the edge than this are all the same. */
const FAR = 120
/** The head cannot rise by more than this unless the whole body does, so a hand above the head is not a head. */
const HAND_ABOVE = 24
/** Seconds after which it is one after all, such as after bending down. */
const HAND_LASTS = 2
/** A trunk is thicker than an arm or hand: its middle is at least this many head radii from the edge. Half as wide as people are, and clearly wider than a hand. */
const TRUNK = 1.1
/** Everything this near a trunk's middle belongs to it, in the same measure. More than `TRUNK`, for the shoulders. */
const SHOULDERS = 1.4
/** The head reaches this far from its middle, and without help its radius is this part of the trunk's half width. */
const HEAD = 1.15
const HEAD_OF_TRUNK = 0.6

type Grid = Float32Array<ArrayBuffer>
const grid = (): Grid => new Float32Array(N)
const across = grid()
const toOther = grid()

/** Columns and rows, the ends not included. */
interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
const WHOLE: Box = { left: 0, top: 0, right: W, bottom: H }
const NONE: Box = { left: W, top: H, right: 0, bottom: 0 }

/** Evens out over the cell itself and its neighbours. */
function soften(from: Grid, to: Grid, { left, top, right, bottom }: Box): Grid {
  for (let y = Math.max(0, top - 1); y < Math.min(H, bottom + 1); y++) {
    const row = y * W
    for (let x = left; x < right; x++) across[row + x] = (from[row + (x > 0 ? x - 1 : 0)]! + from[row + x]! + from[row + (x < W - 1 ? x + 1 : x)]!) / 3
  }
  for (let y = top; y < bottom; y++) {
    const row = y * W
    const up = y > 0 ? row - W : row
    const down = y < H - 1 ? row + W : row
    for (let x = left; x < right; x++) to[row + x] = (across[up + x]! + across[row + x]! + across[down + x]!) / 3
  }
  return to
}

/** Steps to a neighbour beside and across a corner that give the straightest distances. */
const SIDE = 0.955 * CELL
const CORNER = 1.369 * CELL
/** Cells around a body in which distances are below `FAR`, and one more for each softening. */
const AROUND = Math.ceil(FAR / SIDE) + 3
/** For every cell of the box that is inside or outside: how far the nearest cell of the other kind is, written to `to` with a sign. */
function measure(mask: Mask, inside: boolean, to: Grid, { left, top, right, bottom }: Box): void {
  const d = toOther
  for (let y = top; y < bottom; y++) for (let i = y * W + left; i < y * W + right; i++) d[i] = mask[i]! >= 128 === inside ? FAR : 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = y * W + x
      let least = d[i]!
      if (!least) continue
      let other = x > left ? d[i - 1]! + SIDE : FAR
      if (other < least) least = other
      if (y > top) {
        other = d[i - W]! + SIDE
        if (other < least) least = other
        if (x > left && (other = d[i - W - 1]! + CORNER) < least) least = other
        if (x < right - 1 && (other = d[i - W + 1]! + CORNER) < least) least = other
      }
      d[i] = least
    }
  }
  for (let y = bottom - 1; y >= top; y--) {
    for (let x = right - 1; x >= left; x--) {
      const i = y * W + x
      let least = d[i]!
      if (!least) continue
      let other = x < right - 1 ? d[i + 1]! + SIDE : FAR
      if (other < least) least = other
      if (y < bottom - 1) {
        other = d[i + W]! + SIDE
        if (other < least) least = other
        if (x < right - 1 && (other = d[i + W + 1]! + CORNER) < least) least = other
        if (x > left && (other = d[i + W - 1]! + CORNER) < least) least = other
      }
      d[i] = least
      to[i] = inside ? CELL / 2 - least : least - CELL / 2
    }
  }
}

/** Between the four cells around a place. */
function at(from: Grid, x: number, y: number): number {
  const cx = clamp(x / CELL - 0.5, 0, W - 1.001)
  const cy = clamp(y / CELL - 0.5, 0, H - 1.001)
  const i = Math.floor(cx)
  const j = Math.floor(cy)
  const u = cx - i
  const v = cy - j
  const cell = j * W + i
  return (from[cell]! * (1 - u) + from[cell + 1]! * u) * (1 - v) + (from[cell + W]! * (1 - u) + from[cell + W + 1]! * u) * v
}

/** A person as the camera sees them. Keeps its own copy of the mask. */
export class OutlineSolid implements Solid {
  readonly headRise = 150
  seen = false
  fast = false
  front: Point | null = null
  private readonly own = new Uint8Array(N)
  private known = false
  /**
   * Distance to the edge from every cell, below 0 inside, as for a figure. Unlike a blurred mask it tells how fast a hand is, however fast.
   * Then its change per second, and the distances followed slowly.
   */
  private shape = grid()
  private readonly change = grid()
  private readonly slow = grid()
  /** The distances of the newest picture before they are evened out, which makes thin parts thinner. */
  private readonly raw = grid()
  private readonly half = grid()
  private spare = grid()
  /** Everywhere this body has been since it came, with its surroundings. */
  private box: Box = { ...NONE }
  private fresh = true
  private age = 0
  /** Seconds since the picture, up to `CARRY`: a moving edge is carried on until the next one. */
  private carry = 0
  private top: Point | null = null
  private headR = 0
  private trusted: { top: number; body: number } | null = null
  private doubted = 0

  /** Takes a new picture, `seconds` after the last one. `head` is there when the camera part found it. */
  set(mask: Mask, seconds: number, head: Head | null = null): void {
    if (!(seconds > 0)) return
    // Further out every distance is the same and stays the same, so after the first picture only the surroundings of the body are worked out.
    const body = this.find(mask)
    const box = this.fresh ? WHOLE : this.box
    measure(mask, false, this.raw, box)
    measure(mask, true, this.raw, body)
    const next = soften(soften(this.raw, this.half, box), this.spare, box)
    if (this.fresh) {
      // A new outline is not a movement
      this.fresh = false
      this.shape.set(next)
      this.slow.set(next)
      this.change.fill(0)
    }
    const { shape, change, slow, raw } = this
    // The same smoothing at any picture rate
    const toSlow = 1 - Math.exp(-seconds / TUNE.calmFor)
    const toChange = 1 - 0.3 ** (seconds * 30)
    let deepest = 0
    for (let y = box.top; y < box.bottom; y++) {
      for (let i = y * W + box.left; i < y * W + box.right; i++) {
        const value = next[i]!
        deepest = Math.min(deepest, raw[i]!)
        change[i]! += ((value - shape[i]!) / seconds - change[i]!) * toChange
        slow[i]! += (value - slow[i]!) * toSlow
      }
    }
    this.spare = shape
    this.shape = next
    this.own.set(mask)
    this.seen = true
    this.age = this.carry = 0
    this.findFront()
    this.headR = head?.r ?? -deepest * HEAD_OF_TRUNK
    this.findHead(head && { x: head.x, y: head.y }, seconds)
  }

  /** The cells the body is in now, and one around it. Lets `box` grow to hold them. */
  private find(mask: Mask): Box {
    const now = { ...NONE }
    for (let y = 0; y < H; y++) {
      const row = y * W
      let from = 0
      while (from < W && mask[row + from]! < 128) from++
      if (from === W) continue
      let to = W
      while (mask[row + to - 1]! < 128) to--
      now.left = Math.min(now.left, Math.max(0, from - 1))
      now.right = Math.max(now.right, Math.min(W, to + 1))
      now.top = Math.min(now.top, Math.max(0, y - 1))
      now.bottom = Math.min(H, y + 2)
    }
    if (now.right) {
      const { box } = this
      box.left = Math.min(box.left, Math.max(0, now.left - AROUND))
      box.right = Math.max(box.right, Math.min(W, now.right + AROUND))
      box.top = Math.min(box.top, Math.max(0, now.top - AROUND))
      box.bottom = Math.max(box.bottom, Math.min(H, now.bottom + AROUND))
    }
    return now
  }

  /** Call when no new picture came. */
  wait(seconds: number): void {
    this.age += seconds
    this.carry = Math.min(CARRY, this.age)
    if (this.age < STALE || !this.fast) return
    this.change.fill(0)
    this.fast = false
    this.front = null
  }

  /** Nobody is there. The last mask is kept for a pose. */
  clear(): void {
    if (!this.seen) return
    this.seen = this.fast = false
    this.fresh = true
    this.top = this.trusted = this.front = null
    for (const distances of [this.shape, this.slow]) distances.fill(FAR)
    this.change.fill(0)
    this.box = { ...NONE }
  }

  /** The part of the edge that moves outward fast is the front of the hand. */
  private findFront(): void {
    const { shape, change } = this
    let count = 0
    let ahead = 0
    let sumX = 0
    let sumY = 0
    const { left, top, right, bottom } = this.box
    for (let y = Math.max(1, top); y < Math.min(H - 1, bottom); y++) {
      for (let cell = y * W + Math.max(1, left); cell < y * W + Math.min(W - 1, right); cell++) {
        if (Math.abs(shape[cell]!) < CELL && Math.abs(change[cell]!) > TUNE.fast) {
          count++
          if (change[cell]! > 0) continue
          ahead++
          sumX += cell - y * W
          sumY += y
        }
      }
    }
    this.fast = count >= FAST_CELLS
    this.front = this.fast && ahead ? { x: (sumX / ahead + 0.5) * CELL, y: (sumY / ahead + 0.5) * CELL } : null
  }

  /**
   * Without help from the camera part: the top of the outline near the body's middle, at least 6 cells wide so a finger does not count.
   * It may only rise together with the body.
   */
  private findHead(given: Point | null, seconds: number): void {
    const { own } = this
    let count = 0
    let sumX = 0
    let sumY = 0
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x++) {
        if (own[y * W + x]! < 128) continue
        count++
        sumX += x
        sumY += y
      }
    }
    if (count * 2 >= LEAST) this.known = true
    if (given || count * 2 < LEAST) {
      this.top = given
      return
    }
    const middle = sumX / count
    const body = (sumY / count) * CELL
    const from = Math.max(0, Math.round(middle - 7.5))
    const to = Math.min(W - 1, Math.round(middle + 7.5))
    this.top = null
    for (let y = 0; y < H && !this.top; y++) {
      let width = 0
      let sum = 0
      for (let x = from; x <= to; x++) {
        if (own[y * W + x]! < 128) continue
        width++
        sum += x
      }
      if (width >= 6) this.top = { x: (sum / width + 0.5) * CELL, y: y * CELL }
    }
    if (!this.top) return
    const expected: number = this.trusted ? this.trusted.top + body - this.trusted.body : this.top.y
    this.doubted = this.top.y < expected - HAND_ABOVE ? this.doubted + seconds : 0
    if (this.doubted > 0 && this.doubted < HAND_LASTS) this.top = { x: (middle + 0.5) * CELL, y: expected }
    else this.trusted = { top: this.top.y, body }
  }

  private distance(x: number, y: number): number {
    return at(this.shape, x, y) + (this.fast ? at(this.change, x, y) * this.carry : 0)
  }
  level(x: number, y: number): number {
    return this.seen ? clamp(0.5 - this.distance(x, y) / SOFT, 0, 1) : 0
  }
  touch(x: number, y: number): Touch {
    const { shape } = this
    const distance = this.distance(x, y)
    const level = this.seen ? clamp(0.5 - distance / SOFT, 0, 1) : 0
    const nx = at(shape, x + CELL, y) - at(shape, x - CELL, y)
    const ny = at(shape, x, y + CELL) - at(shape, x, y - CELL)
    const length = Math.hypot(nx, ny)
    // In the middle of a limb no side is nearer than the other
    if (length < 0.2 * CELL || !this.seen) return { level, ...NOWHERE }
    return { level, nx: nx / length, ny: ny / length, slope: 1 / SOFT, edge: -at(this.change, x, y), moved: Math.abs(distance - at(this.slow, x, y)) }
  }
  nearest(x: number, y: number, far: number): Point | null {
    const inside = this.distance(x, y) <= 0
    const column = clamp(Math.floor(x / CELL), 0, W - 1)
    const row = clamp(Math.floor(y / CELL), 0, H - 1)
    const cells = Math.ceil(far / CELL)
    let best = Infinity
    let px = 0
    let py = 0
    for (let j = Math.max(0, row - cells); j <= Math.min(H - 1, row + cells); j++) {
      for (let i = Math.max(0, column - cells); i <= Math.min(W - 1, column + cells); i++) {
        if (this.shape[j * W + i]! <= 0 === inside) continue
        const cx = (i + 0.5) * CELL
        const cy = (j + 0.5) * CELL
        const distance = Math.hypot(cx - x, cy - y)
        if (distance < best) [best, px, py] = [distance, cx, cy]
      }
    }
    if (best > far + CELL) return null
    for (let i = 0; i < 2; i++) {
      const { nx, ny } = this.touch(px, py)
      const move = clamp(this.distance(px, py), -CELL, CELL)
      px -= nx * move
      py -= ny * move
    }
    return Math.hypot(px - x, py - y) <= far ? { x: px, y: py } : null
  }
  /** From the present shape alone: an arm may already be up in the first picture. */
  onArm(x: number, y: number, { nx, ny }: Touch): boolean {
    const { top, headR: r } = this
    const px = x - nx * 16
    const py = y - ny * 16
    if (top && Math.hypot(px - top.x, py - top.y - r) < r * HEAD) return false
    const far = r * SHOULDERS
    const cells = Math.ceil(far / CELL)
    const column = Math.floor(px / CELL)
    const row = Math.floor(py / CELL)
    for (let j = Math.max(0, row - cells); j <= Math.min(H - 1, row + cells); j++) {
      for (let i = Math.max(0, column - cells); i <= Math.min(W - 1, column + cells); i++) {
        if (this.raw[j * W + i]! < -r * TRUNK && Math.hypot((i + 0.5) * CELL - px, (j + 0.5) * CELL - py) < far) return false
      }
    }
    return true
  }
  head(): Point | null {
    return this.top
  }
  drawn(): Body {
    return this.seen ? { kind: 'mask', mask: this.own } : null
  }
  mask(): Mask | null {
    return this.known ? this.own : null
  }
}
