import { SIDES } from '../contracts'

/** The raised hand of one person, from where the head and the hands are over time. Any unit works: everything is measured in head radii. */

/** One picture of a person. A hand is null when it is not seen away from the body. `cut` means the arm leaves the picture at the top. */
export interface Posture {
  head: { x: number; y: number; r: number }
  /** The radius the head should have for the size of the body. A hood or thick hair makes the head look larger, a coat the body: the smaller one counts. */
  unit?: number
  /** By place on the screen: left, right. */
  hands: readonly [Hand | null, Hand | null]
  /** Nothing is right above the head: no clasped hands and no child. */
  clear: boolean
  /** What rises beside the head on each side, as `Figure.rising` finds it: a hand held up in any natural way. `arm` is false when it does not go on down to the shoulder. */
  rises?: readonly [Rise | null, Rise | null]
}
export interface Hand {
  x: number
  y: number
  cut: boolean
}
/** The top of something that rises beside the head. */
export interface Rise {
  x: number
  y: number
  arm: boolean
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
/** The same for what rises beside the head. People hold it less still, and the trembling of a camera's outline is averaged over `CALM` seconds first. */
const WAVE_RISE = 1.25 // of the head that is seen: `unit` is smaller for people further back, whose small wave would count as a large one
/** Hands that move on both sides are somebody who talks with them. */
const WAVE_TALK = 1
const DROP_RISE = 0.7
/** Seconds that hold a whole swing of a wave. A shorter look sees only a part of it, and too little of that part near the turn. */
const SWING = 0.8
/** Between two swings a waving hand looks still for a moment, so it stays waving for this many seconds. */
const WAVED = 0.4
/** Two hands that come down together by this much are cheering. Trembling moves each on its own. */
const DROP_BOTH = 0.3
const CALM = 0.13
/** No hand moves this many head radii in one picture and this many in a second: the forearm was not found in that picture. */
const LEAP = 1
const LEAP_SPEED = 25
/** A steady hand that is not found for up to this many seconds was up all the time. */
const LOST = 0.2
/** Two tops closer than this many head radii are one hand. */
const SAME = 0.8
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

/** The average of the last moments. */
class Calm {
  private readonly seen: { at: number; value: number }[] = []
  of(at: number, value: number): number {
    const { seen } = this
    seen.push({ at, value })
    while (at - seen[0]!.at > CALM) seen.shift()
    return seen.reduce((sum, one) => sum + one.value, 0) / seen.length
  }
  clear(): void {
    this.seen.length = 0
  }
}

/**
 * Two people shoulder to shoulder can share the arm that one of them raises: then its hand is cut in two, or both see the same edge. It belongs to the one
 * whose head is nearer to it. Two hands side by side are at least a hand apart.
 */
export function share(postures: readonly (Posture | null)[]): void {
  for (const left of postures)
    for (const right of postures) {
      const [a, b] = [left?.rises?.[1], right?.rises?.[0]]
      if (!left || !right || !a || !b || left.head.x >= right.head.x || Math.hypot(a.x - b.x, a.y - b.y) > SAME * Math.min(left.head.r, right.head.r)) continue
      const middle = (a.x + b.x) / 2
      if (middle - left.head.x < right.head.x - middle) right.rises = [null, right.rises![1]]
      else left.rises = [left.rises![0], null]
    }
}

/** One side of the head: whether something is held up there. */
class Beside {
  /** What is wrong now, or empty when a hand is held up. */
  why = 'no hand'
  /** Its calm height, for comparing both hands. */
  y = 0
  /** Not found in this picture, but it was there just now. */
  missed = false
  private last: Rise | null = null
  private gone = 0
  private waved = -Infinity
  private readonly calm = [new Calm(), new Calm()] as const
  private readonly across = new Travel(SWING)
  private readonly height = new Travel(PUMP)

  update(rise: Rise | null, head: { x: number; y: number }, r: number, time: number, seconds: number, most: number): void {
    const { last } = this
    // Measured from the head, so leaning is not waving
    const at = rise && { x: (rise.x - head.x) / r, y: (rise.y - head.y) / r, arm: rise.arm }
    const leap = at && last ? Math.hypot(at.x - last.x, at.y - last.y) : 0
    if (!at || (leap > LEAP && leap > LEAP_SPEED * seconds)) {
      this.gone += seconds
      this.missed = last !== null && this.gone <= LOST
      this.why = 'no hand'
      if (!this.missed) this.clear()
      return
    }
    this.gone = 0
    this.missed = false
    this.last = at
    const moved = this.across.add(time, this.calm[0].of(time, at.x))
    this.y = this.calm[1].of(time, at.y)
    this.height.add(time, this.y)
    if (moved >= most) this.waved = time
    this.why = time - this.waved < WAVED ? 'waving' : this.height.risen > DROP_RISE ? 'coming down' : ''
  }
  clear(): void {
    this.why = 'no hand'
    this.missed = false
    this.last = null
    this.gone = 0
    this.waved = -Infinity
    for (const one of [...this.calm, this.across, this.height]) one.clear()
  }
}

export class Raise {
  /** 0 to 1. Stays 1 while the hands stay up. */
  value = 0
  /** How it is filling now. */
  by: 'both' | 'one' | null = null
  /** The rule that stops it now, or empty. */
  why = ''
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
  private readonly beside = [new Beside(), new Beside()] as const
  private readonly together = new Travel(PUMP)
  /** The value when a steady hand was last seen, and the seconds since then in which it was only not found. */
  private held = 0
  private missing = Infinity

  /** Takes in one picture, or null when the head was not seen, and returns the progress. */
  update(posture: Posture | null, seconds: number): number {
    this.time += seconds
    if (this.kept) {
      this.kept = false
      return this.value
    }
    if (!posture) this.why = 'no head'
    const by = posture && this.read(posture, seconds)
    if (by) for (const k of SIDES) this.made[k] = by === 'both' || this.lastUp[k] === this.time || !this.beside[k].why
    if (this.used) {
      this.down = by ? 0 : this.down + seconds
      if (this.down > REST) this.used = false
      this.by = null
      this.why = 'used, hands down first'
      this.missing = Infinity
      return (this.value = 0)
    }
    const lost = !posture || this.made.some((made, k) => made && (posture.rises ? this.beside[k as 0 | 1].missed : posture.hands[k] === null))
    const missed = !by && this.steady > STEADY && lost
    // A steady hand that was away for a few pictures was up all the time
    if (missed) [this.held, this.missing] = [this.value, 0]
    if (!by) this.missing = lost ? this.missing + seconds : Infinity
    else {
      if (this.missing <= LOST + 1e-6) this.value = Math.max(this.value, this.held + this.missing / (by === 'both' ? BOTH : ONE))
      this.missing = Infinity
    }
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
    this.missing = Infinity
    this.body.clear()
    this.lastUp.fill(-Infinity)
    for (const one of [...this.travel, ...this.height, ...this.place, ...this.beside, this.together]) one.clear()
  }

  private read(posture: Posture, seconds: number): 'both' | 'one' | null {
    const { head, unit, rises, clear } = posture
    const r = Math.min(head.r, unit ?? head.r)
    const walking = this.body.add(this.time, head.x) / r > WALK
    if (rises) for (const k of SIDES) this.beside[k].update(rises[k], head, r, this.time, seconds, rises[0] && rises[1] ? WAVE_TALK : (WAVE_RISE * head.r) / r)
    if (rises?.[0] && rises[1]) this.together.add(this.time, (this.beside[0].y + this.beside[1].y) / 2)
    else this.together.clear()
    const reached = this.reach(posture, r, walking)
    this.why = ''
    if (reached || !rises) return reached
    if (walking) this.why = 'walking'
    else if (this.together.risen > DROP_BOTH) this.why = 'both hands coming down'
    else {
      // With something above the head, such as a child on the shoulders, only an arm from the own shoulder counts
      const reasons = this.beside.map(({ why }, k) => why || (clear || rises[k]!.arm ? '' : 'something above the head'))
      if (reasons.includes('')) return 'one'
      this.why = reasons.find((why) => why !== 'no hand') ?? 'no hand'
    }
    return null
  }

  /** Hands that are clearly above the head. */
  private reach({ head, hands, clear }: Posture, r: number, walking: boolean): 'both' | 'one' | null {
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
