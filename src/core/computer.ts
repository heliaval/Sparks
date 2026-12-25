import { STAGE, otherSide, type Point, type Side } from '../contracts'
import { reach, restingHand } from './figure'
import type { Game, LiveSpark } from './game'
import { createRng, type Rng } from './rng'
import { clamp, TUNE } from './tune'

/** How a scripted player plays. The computer is one, and so are the players of the balance check. */
export interface Style {
  /** Seconds before it notices a change, and before it ducks. */
  react: number
  duckDelay?: number
  /** Hand speed, aiming error in pixels, and seconds of rest after a swing. */
  speed: number
  err: number
  rest: number
  /** Holds embers to this value (0: never), or for a time between two numbers of seconds. */
  hold: number
  holdTime?: readonly [number, number]
  holdChance: number
  /** Throws at embers from this value (0: never), at crowns with this chance, and at nothing with this chance. */
  throwEmber: number
  throwCrown: number
  throwAny: number
  duck: number
  bomb: 'timed' | 'constant' | 'ignore'
  /** Seconds before the end at which it shoves, and by how much it misjudges that. */
  bombLead: number
  bombErr: number
  /** Only attacks the crown, and scores nothing, for this many seconds. */
  trail?: number
}

/** An ordinary player who knows all parts. */
export const ORDINARY: Style = {
  react: 0.25, speed: 1150, err: 20, rest: 0.35, hold: 3, holdChance: 0.5, throwEmber: 1, throwCrown: 0.5, throwAny: 0, duck: 0.5, bomb: 'timed', bombErr: 0.3, bombLead: 0.95,
}

/** The computer at a strength from 0 to 1. */
export function computerStyle(skill: number): Style {
  const s = clamp(skill, 0, 1)
  return {
    ...ORDINARY,
    react: 0.42 - 0.22 * s,
    speed: 650 + 650 * s,
    err: 46 - 34 * s,
    rest: 1.1 - 0.9 * s,
    holdTime: [2, 4],
    throwEmber: 3,
    throwCrown: 0.3 + 0.3 * s,
    duckDelay: 0.35,
    bombErr: 0.6 - 0.4 * s,
  }
}

type Direction = [number, number]
type Act = 'rest' | 'think' | 'go' | 'swing' | 'draw' | 'hold' | 'duck' | 'bomb'

interface Plan {
  kind: 'score' | 'throw' | 'catch'
  spark: LiveSpark
  /** `since` of the spark when planned: a change means it was hit by something. */
  since: number
  /** When and where to meet it, and the aiming error. */
  at: number
  x: number
  y: number
  missX: number
  missY: number
  direction: Direction
}

/** How far from the spark a swing begins. */
const WIND_UP = 74
const HOME: Direction = [-1, -0.22]

/** Something that moves a hand. */
export interface HandPlayer {
  update(seconds: number): void
  /** Where the hand is, on the stage. */
  hand(): Point
}

/** A hand with limited speed and a short ramp, like an arm. It lives in its own frame: own wall at x = 0, rival to the right. */
export class Arm {
  x = restingHand(0).x
  y = restingHand(0).y
  private vx = 0
  private vy = 0
  move(x: number, y: number, speed: number, seconds: number): void {
    const dx = x - this.x
    const dy = y - this.y
    const far = Math.hypot(dx, dy) || 1
    const wanted = Math.min(speed, far / Math.max(seconds, 0.05))
    const k = 1 - Math.exp(-seconds / 0.035)
    this.vx += ((dx / far) * wanted - this.vx) * k
    this.vy += ((dy / far) * wanted - this.vy) * k
    const at = reach(0, { x: this.x + this.vx * seconds, y: this.y + this.vy * seconds })
    this.x = at.x
    this.y = at.y
  }
}

/** Plays by the same rules as a person: it sees changes late, misses, and has one arm. */
export class ScriptedPlayer implements HandPlayer {
  private readonly game: Game
  private readonly side: Side
  private readonly style: Style
  private readonly arm = new Arm()
  private readonly random: Rng
  private readonly shoveAt: number
  private act: Act = 'rest'
  private until = 0.3
  private plan: Plan | null = null
  private direction: Direction = HOME
  private holdAt: Point = { x: 0, y: 0 }
  private release = 0
  private noticed: LiveSpark | null = null
  private bombNear = false
  private bombNearSince = 0

  constructor(game: Game, side: Side, style: Style, seed: number) {
    this.game = game
    this.side = side
    this.style = style
    this.random = createRng(seed * 7919 + side)
    this.shoveAt = style.bombLead + (this.random() < 0.5 ? -1 : 1) * style.bombErr * (0.5 + this.random() * 0.5)
  }

  hand(): Point {
    return { x: this.mirror(this.arm.x), y: this.arm.y }
  }
  private mirror(x: number): number {
    return this.side ? STAGE.width - x : x
  }
  private begin(act: Act, seconds: number): void {
    this.act = act
    this.until = this.game.time + seconds
  }

  update(seconds: number): void {
    const { game, style, side, arm } = this
    const { time } = game
    const ember = game.embers[side]
    this.noticeThrows()
    const incoming = game.sparks.some((spark) => spark.thrownBy === otherSide(side) && time - spark.since > style.react)
    if (this.act === 'duck') {
      arm.move(400, 710, style.speed, seconds)
      if (time > this.until) this.begin('rest', 0.1)
    } else if (this.act === 'swing') {
      arm.move(arm.x + this.direction[0] * 400, arm.y + this.direction[1] * 400, style.speed, seconds)
      if (time > this.until) this.begin('rest', style.rest * (0.7 + 0.6 * this.random()))
    } else if (this.act === 'draw') {
      // Back a little, then a flick
      arm.move(arm.x - this.direction[0] * 60, arm.y + 10, 190, seconds)
      if (time > this.until || incoming) this.begin('swing', 0.2)
    } else if (ember && this.act !== 'bomb') this.holdEmber(incoming, seconds)
    else {
      if (this.act === 'hold') this.begin('rest', style.react)
      if (this.playBomb(seconds)) return
      if (this.act === 'rest') {
        arm.move(440, 440, style.speed * 0.4, seconds)
        if (time > this.until) this.act = 'think'
      } else if (this.act === 'go' && this.plan) this.follow(this.plan, seconds)
      else this.think(seconds)
    }
  }

  /** Ducks under a throw at its crown. It does not notice every one. */
  private noticeThrows(): void {
    const { game, style, side } = this
    if (!style.duck || !game.crowned[side] || game.safe[side] || this.act === 'duck' || game.embers[side]) return
    for (const spark of game.sparks) {
      if (spark.thrownBy !== otherSide(side) || this.noticed === spark || game.time - spark.since <= (style.duckDelay ?? style.react)) continue
      this.noticed = spark
      if (this.random() < style.duck) this.begin('duck', 0.55)
    }
  }

  private holdEmber(incoming: boolean, seconds: number): void {
    const { game, style, side, arm } = this
    const ember = game.embers[side]!
    const far = Math.hypot(this.mirror(ember.x) - arm.x, ember.y + 38 - arm.y)
    if (far > 60) {
      // It sits somewhere else on the body: knock it off with the hand
      if (far >= 100) return arm.move(this.mirror(ember.x) + 60, ember.y, style.speed, seconds)
      this.direction = [-1, -0.2]
      return this.begin('swing', 0.15)
    }
    if (this.act !== 'hold') {
      this.begin('hold', 9)
      this.holdAt = { x: arm.x, y: arm.y }
      const [least, most] = style.holdTime ?? [0, 0]
      this.release = style.holdTime ? least + this.random() * (most - least) : TUNE.growAt[Math.max(0, style.hold - 1)]! + style.react * (0.5 + this.random())
    }
    arm.move(this.holdAt.x, this.holdAt.y, 60, seconds)
    const held = style.holdTime ? game.time - ember.since : ember.age
    const last = game.secondsLeft < 1.6
    if (held <= this.release && !incoming && !last) return
    const rival = otherSide(side)
    const theirs = game.embers[rival]
    const worthIt = (style.throwEmber > 0 && theirs && theirs.value >= style.throwEmber && theirs.value > ember.value) || (game.crowned[rival] && ember.value >= 2 && this.random() < style.throwCrown)
    this.direction = worthIt && !last && !incoming ? this.aim(arm) : [-1, -0.12]
    this.begin('draw', incoming ? 0 : 0.3)
  }

  private follow(plan: Plan, seconds: number): void {
    const { game, style, arm } = this
    const { spark, direction } = plan
    const catching = plan.kind === 'catch'
    const late = game.time > plan.at + (catching ? 0.2 : 0.12)
    if (spark.dead || late || spark.since !== plan.since) return this.begin('rest', catching ? 0.05 : style.react * 0.5)
    if (catching) return arm.move(plan.x + plan.missX, plan.y + 30 + plan.missY, game.time < plan.at - 0.25 ? style.speed : 60, seconds)
    const left = Math.max(0, plan.at - game.time)
    const x = this.mirror(spark.x) + (this.side ? -spark.vx : spark.vx) * left
    const y = spark.y + spark.vy * left + (TUNE.gravity / 2) * left * left
    arm.move(x - direction[0] * WIND_UP + plan.missX, y - direction[1] * WIND_UP + plan.missY, style.speed, seconds)
    if (left >= 0.03) return
    this.direction = direction
    this.begin('swing', 0.17)
  }

  /** What is worth doing now. */
  private think(seconds: number): void {
    const { game, style, side, arm } = this
    const rival = otherSide(side)
    const theirs = game.embers[rival]
    const seesEmber = theirs && style.throwEmber > 0 && theirs.value >= style.throwEmber && game.time - theirs.since > style.react
    let kind: Plan['kind'] = 'score'
    if (style.trail && game.time < style.trail) {
      if (!game.crowned[rival]) return arm.move(440, 440, style.speed * 0.6, seconds)
      kind = 'throw'
    } else if ((style.throwAny && this.random() < style.throwAny) || seesEmber) kind = 'throw'
    else if (game.crowned[rival] && this.random() < style.throwCrown) kind = 'throw'
    else if ((style.hold || style.holdTime) && game.secondsLeft > 5 && game.has('ember') && this.random() < style.holdChance) kind = 'catch'
    if (kind === 'throw' && !game.has('throw')) kind = 'score'
    const direction = kind === 'throw' ? this.aim({ x: 560, y: 380 }) : kind === 'catch' ? ([0, -0.4] as Direction) : HOME
    let found = this.pick(direction, kind === 'catch')
    if (!found && kind === 'catch') {
      kind = 'score'
      found = this.pick(HOME, false)
    }
    if (!found) return arm.move(440, 440, style.speed * 0.5, seconds)
    const careful = kind === 'catch' ? 0.6 : 1
    this.plan = {
      ...found,
      kind,
      direction: kind === 'throw' ? this.aim(found) : kind === 'catch' ? direction : HOME,
      missX: this.random.gauss() * style.err * careful,
      missY: this.random.gauss() * style.err * careful,
    }
    this.act = 'go'
  }

  /** The spark it can get to soonest. */
  private pick([dx, dy]: Direction, catching: boolean): Pick<Plan, 'spark' | 'since' | 'at' | 'x' | 'y'> | null {
    const { game, style, arm } = this
    let best: ReturnType<ScriptedPlayer['pick']> = null
    let least = Infinity
    const right = catching ? 540 : dx > 0 ? 625 : 640
    for (const spark of game.sparks) {
      const vx = this.side ? -spark.vx : spark.vx
      if (game.time - spark.since < style.react || spark.thrownBy !== null || vx < -250 || (catching && spark.noCatch > 0)) continue
      for (let after = catching ? 0.4 : 0.12; after < 1; after += 0.08) {
        const x = this.mirror(spark.x) + vx * after
        const y = spark.y + spark.vy * after + (TUNE.gravity / 2) * after * after
        if (y > 560) break
        if (y < (catching ? 330 : 190) || x < 330 || x > right) continue
        const hx = x - dx * WIND_UP
        const hy = y - dy * WIND_UP
        const needed = Math.hypot(hx - arm.x, hy - arm.y) / style.speed + (catching ? 0.28 : 0.07)
        if (needed > after || Math.hypot(hx - 290, hy - 570) > 415) continue
        const cost = after - 0.35 * (spark.value - 1)
        if (cost < least) {
          least = cost
          best = { spark, since: spark.since, at: game.time + after, x, y }
        }
        break
      }
    }
    return best
  }

  /** Direction of a throw: at the ember, else over the rival's arm at the crown, else flat. */
  private aim(from: Point): Direction {
    const { game, side } = this
    const rival = otherSide(side)
    const ember = game.embers[rival]
    const crown = game.crownAt(rival)
    const atEmber = ember && (ember.value >= 2 || !crown)
    const target = atEmber ? { x: ember.x, y: ember.y - ember.r } : crown
    if (!target) return [0.97, -0.2]
    const over = atEmber ? 0 : 60 + 80 * this.random()
    const dx = this.mirror(target.x) - from.x
    const dy = target.y - over - from.y - 73 * ((this.mirror(target.x) - STAGE.middle) / 700) ** 2
    const far = Math.hypot(dx, dy)
    return [dx / far, dy / far]
  }

  /** Returns whether the bomb has all its attention. */
  private playBomb(seconds: number): boolean {
    const { game, style, arm } = this
    const { bomb } = game
    const leave = (rest: number) => {
      if (this.act === 'bomb') this.begin('rest', rest)
      return false
    }
    if (!bomb || style.bomb === 'ignore') return leave(0.1)
    const x = this.mirror(bomb.x)
    if (x < 690 !== this.bombNear) {
      this.bombNear = x < 690
      this.bombNearSince = game.time
    }
    // It takes a moment to notice the bomb coming back
    const near = this.bombNear && game.time - this.bombNearSince > style.react
    const waits = style.bomb === 'timed' ? bomb.secondsLeft > this.shoveAt + 0.9 : !near
    if (waits || game.time - TUNE.bombFrom < style.react + 0.3) return leave(0.05)
    this.act = 'bomb'
    const height = clamp(bomb.y + 15, 240, 590)
    if (!near) arm.move(500, clamp(bomb.y, 300, 560), style.speed, seconds)
    else if ((style.bomb === 'constant' || bomb.secondsLeft < this.shoveAt) && arm.x < x - 60 && Math.abs(arm.y - height) < 60) {
      arm.move(arm.x + 400, arm.y + clamp((bomb.y - arm.y) / 150, -0.5, 0.5) * 400, style.speed, seconds)
    } else if (arm.x > x - 60 && Math.hypot(arm.x - x, arm.y - bomb.y) < 190) {
      // Round it, not through it
      arm.move(arm.x - 200, bomb.y > 380 ? bomb.y - 190 : bomb.y + 190, style.speed, seconds)
    } else arm.move(Math.min(x - 120, 480), height, style.speed, seconds)
    return true
  }
}
