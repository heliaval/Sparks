/**
 * A camera gives fewer pictures than the screen shows, so a figure that waits for each new one moves in jerks. Here one person goes from the
 * shape on the screen to the newest one in two pictures of the screen. Most of the way comes at once, so a fast hand is hardly later, and it never
 * goes past the newest shape.
 */
import { SIDES, type Person, type Point } from '../contracts'
import type { Shape } from './figure'

/** How much of the way is left in each picture of the screen after a new shape. A second step is smoother, but a hand that turns back is seen 17 ms later. */
const LEFT = [0.3] as const
/** A point that goes further than this, in stage pixels, is a part that came or went: nothing is in between then. */
const FAR = 130
/** Hands and head have to go this far, in stage pixels. Less is a line that trembles, and every picture in between would make the figure shimmer. */
const MOVES = 12
/** Hands are looked for this near, in head radii. */
const NEAR = 1.4

type Seen = Pick<Person, 'id' | 'outline' | 'head' | 'hands' | 'shoulders'>

/** The point of the line at the end of an arm, or -1. */
function tipOf({ outline, head, hands, shoulders }: Seen, side: 0 | 1): number {
  const [hand, from] = [hands[side], shoulders[side]]
  if (!(hand.confidence > 0) || !(head.r > 0)) return -1
  const [dx, dy] = [hand.x - from.x, hand.y - from.y]
  let [best, most] = [-1, -Infinity]
  for (let i = 0; i < outline.length; i += 2) {
    const [x, y] = [outline[i]! - hand.x, outline[i + 1]! - hand.y]
    if (Math.abs(x) > NEAR * head.r || Math.abs(y) > NEAR * head.r) continue
    const far = x * dx + y * dy
    if (far > most) [best, most] = [i / 2, far]
  }
  return best
}

export class Between {
  private id = -1
  private time = NaN
  private step = 0
  /** The line on the screen and its hands, and how far it was from the newest one when that came. */
  private line = new Float32Array(0)
  private off = new Float32Array(0)
  private tips: [number, number] = [-1, -1]
  private readonly places: Point[] = [0, 1, 2].map(() => ({ x: 0, y: 0 }))
  private readonly placesOff: Point[] = [0, 1, 2].map(() => ({ x: 0, y: 0 }))

  /** Call once for every picture of the screen. `time` tells one shape from the next and `shape` is what to draw. */
  see(person: Seen, shape: Shape, time: number): { shape: Shape; time: number } {
    if (time !== this.time || person.id !== this.id) {
      this.step = this.start(person) ? 0 : LEFT.length
      this.id = person.id
      this.time = time
    } else if (this.step < LEFT.length) this.step++
    const left = LEFT[this.step] ?? 0
    const { outline } = person
    const { line, off, places, placesOff } = this
    for (let i = 0; i < line.length; i++) line[i] = outline[i]! + off[i]! * left
    ;[person.head, ...person.hands].forEach((at, k) => {
      places[k]!.x = at.x + placesOff[k]!.x * left
      places[k]!.y = at.y + placesOff[k]!.y * left
    })
    if (!left) return { shape, time }
    return {
      shape: {
        ...shape,
        lines: [line, ...(shape.lines ?? []).slice(1)],
        head: shape.head && { ...shape.head, ...places[0]! },
        hands: SIDES.map((side) => ({ ...places[side + 1]!, confidence: person.hands[side].confidence })),
      },
      time: time - 1 + this.step / 8,
    }
  }

  /** Notes how far the line on the screen is from the new one, point by point, with the ends of the arms on each other. Returns false when they do not match. */
  private start(person: Seen): boolean {
    const { outline } = person
    const count = outline.length / 2
    const tips: [number, number] = [tipOf(person, 0), tipOf(person, 1)]
    const before = this.tips
    this.tips = tips
    const known = person.id === this.id && this.line.length === outline.length
    if (!known) {
      this.line = new Float32Array(outline.length)
      this.off = new Float32Array(outline.length)
      return false
    }
    // The line passes the left arm first
    const marks: [now: number, was: number][] = [[0, 0]]
    for (const side of SIDES) {
      const [now, was] = [tips[side], before[side]]
      const last = marks.at(-1)!
      if (now > last[0] && was > last[1]) marks.push([now, was])
    }
    marks.push([count, count])
    let fits = true
    for (let k = 0; k + 1 < marks.length; k++) {
      const [[from, fromWas], [to, toWas]] = [marks[k]!, marks[k + 1]!]
      const pace = (toWas - fromWas) / (to - from)
      for (let i = from; i < to; i++) {
        const at = fromWas + (i - from) * pace
        const a = Math.min(count - 1, Math.floor(at))
        const b = (a + 1) % count
        const t = at - a
        const x = this.line[a * 2]! * (1 - t) + this.line[b * 2]! * t - outline[i * 2]!
        const y = this.line[a * 2 + 1]! * (1 - t) + this.line[b * 2 + 1]! * t - outline[i * 2 + 1]!
        this.off[i * 2] = x
        this.off[i * 2 + 1] = y
        if (x * x + y * y > FAR * FAR) fits = false
      }
    }
    ;[person.head, ...person.hands].forEach((at, k) => {
      const off = this.placesOff[k]!
      // Hands and head go with the line
      off.x = this.places[k]!.x - at.x
      off.y = this.places[k]!.y - at.y
      if (Math.hypot(off.x, off.y) > FAR) off.x = off.y = 0
    })
    return fits && this.placesOff.some(({ x, y }) => Math.hypot(x, y) > MOVES)
  }
}
