/** Compares a picture with the empty room. Works alone when the model cannot run, and sharpens the model's edges when it can. */
import { GRID, type Person } from '../contracts'

const N = GRID.length
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** The empty room: per cell the mean red, green and blue, then how much the cell flickers. It never leaves the worker. */
export type RoomPicture = Float32Array

/** Averages a few pictures of the empty room. */
export function averageRoom(pictures: readonly Uint8ClampedArray[]): RoomPicture {
  const room = new Float32Array(N * 4)
  for (let i = 0; i < N * 4; i += 4) {
    let spread = 0
    for (let k = 0; k < 3; k++) {
      let sum = 0
      let squares = 0
      for (const picture of pictures) {
        const v = picture[i + k]!
        sum += v
        squares += v * v
      }
      const mean = sum / pictures.length
      room[i + k] = mean
      spread = Math.max(spread, squares / pictures.length - mean * mean)
    }
    room[i + 3] = Math.sqrt(Math.max(0, spread))
  }
  return room
}

/** Share of cells that differ between two pictures: somebody moved. */
export function movement(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let moved = 0
  for (let i = 0; i < N * 4; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 75) moved++
  return moved / N
}

export interface Comparison {
  /** Per cell 0 (like the empty room) to 1 (clearly something else). */
  different: Float32Array
  /** Share of the cells without a body that no longer match. High when the camera moved. */
  mismatch: number
}

const different = new Float32Array(N)
const LEVELS = 256
const counts = new Uint32Array(LEVELS)

/** The usual ratio between the room and the picture, so automatic exposure does not count as a change. A median, so a body cannot skew it. */
function gain(picture: Uint8ClampedArray, room: RoomPicture, body: Float32Array | null, k: number): number {
  counts.fill(0)
  let total = 0
  for (let i = 0; i < N; i += 3) {
    const now = picture[i * 4 + k]!
    const before = room[i * 4 + k]!
    if ((body && body[i]! > 0.3) || now < 8 || now > 250 || before < 8 || before > 250) continue
    // Ratios from 1/8 to 8 on a logarithmic scale
    counts[clamp(Math.round((Math.log2(before / now) / 6 + 0.5) * (LEVELS - 1)), 0, LEVELS - 1)]!++
    total++
  }
  if (total < 150) return 1
  let level = 0
  for (let seen = counts[0]!; seen < total / 2; seen += counts[level]!) level++
  return 2 ** ((level / (LEVELS - 1) - 0.5) * 6)
}

/**
 * Compares a picture with the room, and lets the room follow slow changes of light where no body is.
 * `body` is how sure the last picture was of a body in each cell, or null when unknown.
 */
export function compare(picture: Uint8ClampedArray, room: RoomPicture, body: Float32Array | null): Comparison {
  const [gr, gg, gb] = [gain(picture, room, body, 0), gain(picture, room, body, 1), gain(picture, room, body, 2)]
  // A brightened dark picture has brightened noise too
  const noise = Math.max(1, gr, gg, gb)
  let free = 0
  let wrong = 0
  // One by one: as lists in brackets this takes twice as long, a millisecond more for every picture
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const r = picture[p]! * gr
    const g = picture[p + 1]! * gg
    const b = picture[p + 2]! * gb
    const R = room[p]!
    const G = room[p + 1]!
    const B = room[p + 2]!
    const limit = (18 + 3 * room[p + 3]!) * noise
    const off = Math.max(Math.abs(r - R), Math.abs(g - G), Math.abs(b - B))
    let value = clamp(off / limit - 0.5, 0, 1)
    const sum = r + g + b + 1
    const Sum = R + G + B + 1
    const ratio = sum / Sum
    // A soft shadow darkens the wall without changing its color
    if (ratio > 0.7 && ratio < 1 && Math.abs(r / sum - R / Sum) + Math.abs(g / sum - G / Sum) < 0.025) value = Math.min(value, 0.3)
    different[i] = value
    if (body && body[i]! > 0.1) continue
    free++
    if (value > 0.5) wrong++
    else {
      room[p]! += (r - R) * 0.02
      room[p + 1]! += (g - G) * 0.02
      room[p + 2]! += (b - B) * 0.02
    }
  }
  return { different, mismatch: free ? wrong / free : 0 }
}

const queue = new Int32Array(N)
const near = new Uint8Array(N)

/**
 * Finishes bodies the model lost in part, mostly raised arms: from what it found on through cells that differ clearly from the empty room.
 * Only as far as arms reach, and only if little is missing: when something large stands behind, the model knows better.
 */
export function finish(body: Float32Array, different: Float32Array, people: readonly Pick<Person, 'head'>[]): void {
  const { width: W, height: H, cell: CELL } = GRID
  near.fill(0)
  for (const { head } of people) {
    if (head.confidence < 0.5) continue
    const [x0, x1] = [head.x - 5 * head.r, head.x + 5 * head.r].map((v) => clamp(Math.round(v / CELL), 0, W)) as [number, number]
    const [y0, y1] = [head.y - 5 * head.r, head.y + 14 * head.r].map((v) => clamp(Math.round(v / CELL), 0, H)) as [number, number]
    for (let y = y0; y < y1; y++) near.fill(1, y * W + x0, y * W + x1)
  }
  let end = 0
  for (let i = 0; i < N; i++) if (near[i] && body[i]! > 0.55) queue[end++] = i
  const from = end
  for (let at = 0; at < end; at++) {
    const i = queue[at]!
    const x = i % W
    const add = (j: number) => {
      if (near[j] !== 1 || body[j]! > 0.55 || different[j]! < 0.7) return
      near[j] = 2
      queue[end++] = j
    }
    if (x > 0) add(i - 1)
    if (x < W - 1) add(i + 1)
    if (i >= W) add(i - W)
    if (i < N - W) add(i + W)
  }
  if (end < from * 2) for (let at = from; at < end; at++) body[queue[at]!] = different[queue[at]!]!
}

/** Share of the free cells that no longer match when the camera was pushed. */
export const MOVED = 0.12
/** Seconds a free cell must look the same to be known, and look different to be learned again. */
const KNOWN = 0.7
const CHANGED = 3
/** Difference between two neighboring cells of the room, red, green and blue together, that counts as an edge. */
const EDGE = 40

/**
 * What is behind people: the learned room, or learned cell by cell wherever nobody stands, for a hall that is never empty.
 * Something new that stays, such as a banner or a chair, becomes part of it after some seconds. A cell where something keeps moving stays unknown
 * and never counts as different.
 */
export class Backdrop {
  readonly picture: RoomPicture = new Float32Array(N * 4)
  private readonly steady = new Float32Array(N)
  private readonly off = new Float32Array(N)
  private reopened = false

  /** Starts from the empty room. */
  learn(room: RoomPicture): void {
    this.picture.set(room)
    this.steady.fill(1)
    this.off.fill(0)
  }

  /** `body` is what the model found in this picture. */
  look(pixels: Uint8ClampedArray, body: Float32Array, seconds: number): Comparison {
    const { picture, steady, off } = this
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      if (steady[i]! >= KNOWN) continue
      const change = Math.abs(pixels[p]! - picture[p]!) + Math.abs(pixels[p + 1]! - picture[p + 1]!) + Math.abs(pixels[p + 2]! - picture[p + 2]!)
      steady[i] = body[i]! > 0.1 || change > 45 ? 0 : steady[i]! + seconds
      for (let k = 0; k < 3; k++) picture[p + k] = pixels[p + k]!
      picture[p + 3] = 0
    }
    const comparison = compare(pixels, picture, body)
    if (this.reopened) {
      this.reopened = false
      if (comparison.mismatch > MOVED) {
        this.reset()
        return this.look(pixels, body, seconds)
      }
    }
    for (let i = 0; i < N; i++) {
      off[i] = different[i]! > 0.5 && body[i]! <= 0.1 ? off[i]! + seconds : 0
      if (off[i]! > CHANGED) steady[i] = off[i] = 0
    }
    return comparison
  }

  /**
   * The model takes edges of a poster or a shelf near a head for hair or hands. Where such an edge still looks exactly as it did without anybody,
   * nobody can be in front of it. A plain wall proves nothing, since clothes can have its color.
   */
  clear(body: Float32Array, different: Float32Array): void {
    const { picture, steady } = this
    const { width: W, height: H } = GRID
    const edge = (i: number, j: number) => Math.abs(picture[i * 4]! - picture[j * 4]!) + Math.abs(picture[i * 4 + 1]! - picture[j * 4 + 1]!) + Math.abs(picture[i * 4 + 2]! - picture[j * 4 + 2]!) > EDGE
    for (let y = 1; y < H - 1; y++)
      for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
        if (body[i]! < 0.2 || different[i]! > 0.35 || !(edge(i, i - 1) || edge(i, i + 1) || edge(i, i - W) || edge(i, i + W))) continue
        let same = true
        for (let row = i - W; row <= i + W && same; row += W) for (let j = row - 1; j <= row + 1 && same; j++) same = steady[j]! >= KNOWN && different[j]! <= 0.35
        if (same) body[i] = 0
      }
  }

  /** The camera was gone: what is known counts on if the next picture still shows it. An arm that goes up right then must not become part of what is behind it. */
  reopen(): void {
    this.reopened = true
  }

  reset(): void {
    this.steady.fill(0)
    this.off.fill(0)
  }
}
