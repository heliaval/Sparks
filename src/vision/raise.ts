import { SIDES } from '../contracts'

/** The hands-up gesture of one person, from where the head and the hands are over time. Any unit works: everything is measured in head radii. */

/** One picture of a person. A hand is null when it is not seen away from the body. `cut` means the arm leaves the picture at the top. */
export interface Posture {
  head: { x: number; y: number; r: number }
  /** The radius the head should have for the size of the body. A hood or thick hair makes the head look larger, a coat the body: the smaller one counts. */
  unit?: number
  /** By place on the screen: left, right. */
  hands: readonly [Hand | null, Hand | null]
  /** Nothing is right above the head: no clasped hands and no child. */
  clear: boolean
}
export interface Hand {
  x: number
  y: number
  cut: boolean
}

/** Seconds to fill with both hands and with one, and to drain. */
const BOTH = 0.6
const ONE = 1.2
const DRAIN = 0.5
/** A hand that was there for this many seconds and is not found in one picture is hardly ever down: that picture drains slowly. */
const STEADY = 0.1
const MISSED = 2
/** How far above the top of the head the middle of a hand must be. One hand must be clearly up, since a phone or a scratch is not. */
const BOTH_HIGH = 0.1
const ONE_HIGH = 0.45
/** Both hands must be this far apart, and one hand this far beside the middle of the head. Closer is a stretch. */
const APART = 1.6
/** Anything closer to the middle than this is hair, a hat or what is behind the head. */
const ABOVE = 0.5
const BESIDE = 1.1
/** A hand that moves sideways further than this within `WINDOW` seconds is waving. A head that does is walking. */
const WAVE_ONE = 0.6
const WAVE_BOTH = 0.9
const WALK = 1.5
const WINDOW = 0.45
/** Hands that come down by more than this within `PUMP` seconds are cheering. On the way up they only rise. */
const DROP = 0.4
const PUMP = 0.7
/** Seconds the hands must be down before a used gesture counts again. */
const REST = 0.3

/** How far a value moved within the last moments. */
class Travel {
  /** The largest way up since then: from a value to a higher one after it. */
  risen = 0
  private readonly seen: { at: number; value: number }[] = []
  private readonly window: number
  constructor(window: number) {
    this.window = window
  }
  add(at: number, value: number): number {
    const { seen } = this
    seen.push({ at, value })
    while (at - seen[0]!.at > this.window) seen.shift()
    let [low, high] = [value, value]
    let least = Infinity
    this.risen = 0
    for (const one of seen) {
      ;[low, high] = [Math.min(low, one.value), Math.max(high, one.value)]
      least = Math.min(least, one.value)
      this.risen = Math.max(this.risen, one.value - least)
    }
    return high - low
  }
  clear(): void {
    this.risen = 0
    this.seen.length = 0
  }
}

/** The middle one of the last three values, so a single picture in which something is found elsewhere does not count. */
class Middle {
  private a = NaN
  private b = NaN
  of(value: number): number {
    const { a, b } = this
    this.a = b
    this.b = value
    return Number.isNaN(a) ? value : Math.max(Math.min(a, b), Math.min(Math.max(a, b), value))
  }
  clear(): void {
    this.a = this.b = NaN
  }
}

export class Raise {
  /** 0 to 1. Stays 1 while the hands stay up. */
  value = 0
  /** How it is filling now. */
  by: 'both' | 'one' | null = null
  private used = false
  private kept = false
  private down = 0
  /** Seconds the gesture was seen without a break, and the hands that made it. */
  private steady = 0
  private readonly made = [false, false]
  private time = 0
  private readonly body = new Travel(WINDOW)
  private readonly travel = [new Travel(WINDOW), new Travel(WINDOW)] as const
  private readonly place = [new Middle(), new Middle()] as const
  private readonly height = [new Travel(PUMP), new Travel(PUMP)] as const
  private readonly lastUp = [-Infinity, -Infinity]

  /** Takes in one picture, or null when the head was not seen, and returns the progress. */
  update(posture: Posture | null, seconds: number): number {
    this.time += seconds
    if (this.kept) {
      this.kept = false
      return this.value
    }
    const by = posture && this.read(posture)
    if (by) for (const k of SIDES) this.made[k] = by === 'both' || this.lastUp[k] === this.time
    if (this.used) {
      this.down = by ? 0 : this.down + seconds
      if (this.down > REST) this.used = false
      this.by = null
      return (this.value = 0)
    }
    const missed = !by && this.steady > STEADY && (!posture || this.made.some((made, k) => made && posture.hands[k] === null))
    this.steady = by ? this.steady + seconds : 0
    this.value = Math.min(1, Math.max(0, this.value + (by ? seconds / (by === 'both' ? BOTH : ONE) : -seconds / (missed ? MISSED : DRAIN))))
    // Many small steps do not add up to exactly 1
    if (this.value > 0.9999) this.value = 1
    this.by = by ?? (this.value ? this.by : null)
    return this.value
  }

  /** Shows a full gesture for one more picture, also when the hands come down in it. */
  keep(): void {
    this.kept = true
  }

  /** The gesture did its work: a full one counts again only after the hands were down. */
  use(): void {
    if (this.value < 1) return
    this.value = 0
    this.by = null
    this.used = true
    this.down = 0
  }

  reset(): void {
    this.value = 0
    this.by = null
    this.used = this.kept = false
    this.steady = 0
    this.body.clear()
    this.lastUp.fill(-Infinity)
    for (const one of [...this.travel, ...this.height, ...this.place]) one.clear()
  }

  private read({ head, unit, hands, clear }: Posture): 'both' | 'one' | null {
    const r = Math.min(head.r, unit ?? head.r)
    const walking = this.body.add(this.time, head.x) / r > WALK
    const [left, right] = hands.map((hand, k) => {
      const height = hand ? (head.y - r - hand.y) / r : -Infinity
      const up = hand !== null && Math.abs(hand.x - head.x) > ABOVE * r && (hand.cut || height > BOTH_HIGH)
      // Only movement up there counts, not the way up
      if (!up) {
        this.travel[k]!.clear()
        this.place[k]!.clear()
      }
      // Cheering hands can come down to the face. What happens before a hand is up is not cheering.
      if (up) this.lastUp[k] = this.time
      if (this.time - this.lastUp[k]! > PUMP) this.height[k]!.clear()
      else if (hand && hand.y < head.y + r) this.height[k]!.add(this.time, hand.cut ? 0 : hand.y)
      return {
        x: hand ? (hand.x - head.x) / r : 0,
        up,
        high: hand !== null && (hand.cut || height > ONE_HIGH),
        moved: up ? this.travel[k]!.add(this.time, this.place[k]!.of(hand.x - head.x)) / r : 0,
        dropped: up && this.height[k]!.risen > DROP * r,
      }
    }) as [Up, Up]
    if (walking || !clear || left.dropped || right.dropped) return null
    if (left.up && right.up) return right.x - left.x > APART && left.x < 0 && right.x > 0 && Math.max(left.moved, right.moved) < WAVE_BOTH ? 'both' : null
    const one = left.up ? left : right
    return one.high && Math.abs(one.x) > BESIDE && one.moved < WAVE_ONE ? 'one' : null
  }
}
interface Up {
  x: number
  up: boolean
  high: boolean
  moved: number
  dropped: boolean
}
