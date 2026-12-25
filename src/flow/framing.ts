/** Keeps a player of a round for two in their half of the stage and at the size the game is made for. See docs/framing.md. */
import { STAGE, type Landmark, type Side } from '../contracts'
import { HOMES, REACH } from '../wide'

const { width: W, height: H } = STAGE

/** Radius and height of the head of somebody at the booth. */
const HEAD_R = 50
const HEAD_Y = 244
/** How much the size of the head counts. The rest is how high it is, which tells a child from a tall person. */
const BY_SIZE = 0.75
const [SMALLEST, LARGEST] = [0.55, 1.4]
/** Steps and sizes up to here are left alone, and others too until they last. */
const FREE = 144
const FREE_SIZE = 0.16
const LASTS = 1
/** A head that stands over the side of the window is brought in from this step on. */
const CUT = 24
/** Seconds in which most of a correction is done, and in which it starts. */
const SLOW = 0.6
const START = 0.6
/** Stage pixels per second at most. The rules feel this movement: it must stay well under the speed at which an arm counts as moving. */
const FASTEST = 150
/** The same after two players changed sides. */
const FASTEST_OVER = 700
/** Seconds in which the size is evened out. */
const EVEN = 0.4

export class PairFraming {
  /** The place in the camera picture that is brought to `home`, how much larger, and how much lower. */
  x: number
  scale = 1
  drop = 0
  home: number
  private side: Side
  private size: number | null = null
  private off = 0
  private moving = false
  private fastest = FASTEST
  /** Seconds since a correction began. */
  private age = 0

  /** Starts as the camera sees them, and with a correction at once if they are far off. */
  constructor(side: Side) {
    this.side = side
    this.x = this.home = HOMES[side]
    this.off = LASTS
  }

  /** The player stands on the other side now, and goes there from where they are shown. */
  change(side: Side): void {
    const home = HOMES[side]
    this.x += (home - this.home) / this.scale
    this.side = side
    this.home = home
    this.moving = true
    this.fastest = FASTEST_OVER
    this.age = 0
  }

  update(head: (Landmark & { r: number }) | undefined, seconds: number): void {
    // A head that is not seen is a guess
    if (!head || head.confidence < 0.5 || !head.r) return
    const { x, y, r } = head
    const size = BY_SIZE * Math.log(HEAD_R / r) + (1 - BY_SIZE) * Math.log((H - HEAD_Y) / Math.max(1, H - y))
    this.size = this.size === null ? size : this.size + (size - this.size) * (1 - Math.exp(-seconds / EVEN))
    const scale = Math.min(LARGEST, Math.max(SMALLEST, Math.exp(this.size)))
    const goal = this.goal(x, r, scale)
    // How far from where they should be they are shown now
    const shown = this.home + (x - this.x) * this.scale
    const wanted = this.home + (x - goal) * scale
    const far = Math.abs(shown - wanted)
    const cut = (this.side ? W - shown : shown) < r * this.scale && (this.side ? shown - wanted : wanted - shown) > CUT
    const away = cut || far > FREE || Math.abs(Math.log(scale / this.scale)) > FREE_SIZE
    this.off = away ? this.off + seconds : 0
    if (this.off > LASTS && !this.moving) {
      this.moving = true
      this.age = 0
    }
    if (!this.moving) return
    this.age += seconds
    const part = Math.min(1 - Math.exp(-seconds / SLOW), (this.fastest * seconds) / (far || 1)) * Math.min(1, this.age / START)
    this.x += (goal - this.x) * part
    this.scale += (scale - this.scale) * part
    this.drop += (dropFor(y, scale) - this.drop) * part
    if (Math.abs(goal - this.x) > 6 || Math.abs(Math.log(scale / this.scale)) > 0.03) return
    this.moving = false
    this.fastest = FASTEST
  }

  /** The place to bring home. On the outer side the border of the camera picture stays out of view: it would show as a cut through the body. */
  private goal(x: number, r: number, scale: number): number {
    const { home, side } = this
    const room = Math.max(0, (side ? W - x : x) - REACH * r)
    return side ? Math.min(x, W - (W - 2 * room - home) / scale) : Math.max(x, (home - 2 * room) / scale)
  }

  /** As the camera sees them: nothing to do. */
  get plain(): boolean {
    return this.scale === 1 && this.drop === 0 && this.x === this.home
  }
  across(x: number): number {
    return this.home + (x - this.x) * this.scale
  }
  down(y: number): number {
    return H + this.drop - (H - y) * this.scale
  }
  /** Back from the stage to the camera picture. */
  from(x: number): number {
    return this.x + (x - this.home) / this.scale
  }
  above(y: number): number {
    return H - (H + this.drop - y) / this.scale
  }
}

/** How much lower somebody stands who was made larger: the head goes no higher than it was, or than that of others. There is a crown above it. */
const dropFor = (y: number, scale: number) => Math.max(0, Math.min(HEAD_Y, y) - H + (H - y) * scale)
