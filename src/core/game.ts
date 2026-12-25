import { SIDES, STAGE, otherSide, type Bomb, type Crown, type Ember, type GameEvent, type PerSide, type Point, type RoundNumber, type Side, type Spark } from '../contracts'
import { moveBomb } from './bomb'
import { holdEmbers } from './embers'
import { Habit } from './habit'
import { createRng, type Rng } from './rng'
import type { Solid } from './solid'
import { moveSpark, sweep } from './sparks'
import { clamp, MIDDLE, radiusOf, TUNE } from './tune'

/** A spark with everything the rules remember about it. */
export interface LiveSpark extends Spark {
  /** The side that touched it last. */
  by: Side | null
  /** That touch was a real swat, so it gets help toward the opening. */
  swatted: boolean
  /** Who struck it hard toward the rival, and when: it becomes a throw if it crosses the middle soon. */
  strike: Side | null
  strikeAt: number
  /** Where the rival's crown was when this became a throw. It flies there, so ducking helps. */
  target: Point | null
  /** Who hit it last with a swing, and when. */
  hitBy: Side | null
  hitAt: number
  /** Since when it flies the way it does now. Players need a moment to notice. */
  since: number
  /** Seconds in which it passes the side it came from, and in which it cannot be caught. */
  freeOf: Side | null
  free: number
  noCatch: number
  /** Seconds it has been stuck inside a body. */
  stuck: number
  dead: boolean
}

export interface LiveEmber extends Ember {
  /** Seconds of growth. It starts later for a spark that already had a value. */
  age: number
  startAge: number
  /** When it was caught. */
  since: number
  /** Follows it slowly: how far behind it is tells how much the ember moved lately. */
  slow: Point
  /** Seconds without a body under it. */
  lost: number
}

export interface LiveBomb extends Bomb {
  vx: number
  vy: number
  untilTick: number
  /** Seconds it has been held by a body, and in which it passes through after popping out. */
  held: number
  free: number
}

export type Part = 'throw' | 'ember' | 'crown' | 'bomb'
const FIRST_ROUND: Record<Part, RoundNumber> = { throw: 1, ember: 1, crown: 2, bomb: 3 }

type Happening<E = GameEvent> = E extends GameEvent ? Omit<E, 'at' | 'x' | 'y'> : never

/** The head as the crown follows it: smoothed, and without sudden jumps. */
interface HeadPlace extends Point {
  raw: Point
  /** Seconds it has been seen somewhere else entirely. */
  jumped: number
}

export interface GameOptions {
  round: RoundNumber
  seed: number
  bodies: PerSide<Solid>
  /** For the balance check: play without some parts. */
  without?: readonly Part[]
}

/** The rules of one round between two bodies. Whoever uses it moves the bodies first, then calls `advance`. */
export class Game {
  readonly bodies: PerSide<Solid>
  readonly random: Rng
  time = 0
  score: PerSide<number> = [0, 0]
  /** Who scored last. It decides a tie. */
  lastScorer: Side | null = null
  sparks: LiveSpark[] = []
  embers: PerSide<LiveEmber | null> = [null, null]
  bomb: LiveBomb | null = null
  bombDone = false
  crowned: PerSide<boolean> = [false, false]
  /** Seconds in which a crown cannot be hit again. */
  safe: PerSide<number> = [0, 0]
  goalY = TUNE.goalY[0]!
  /** Effort of each side from 0 to 1, and whether it is worn out. */
  effort: PerSide<number> = [0, 0]
  private readonly worn: PerSide<boolean> = [false, false]
  private readonly habits: PerSide<Habit> = [new Habit(0), new Habit(1)]
  /** When each side last swatted a spark home. */
  swatHomeAt: PerSide<number> = [-9, -9]
  events: GameEvent[] = []

  private readonly parts: ReadonlySet<Part>
  private readonly heads: PerSide<HeadPlace | null> = [null, null]
  /** Seconds each side has been out of view. */
  private readonly away: PerSide<number> = [0, 0]
  private goalWanted = this.goalY
  private untilSpawn = 0
  private steps = 0
  private unused = 0
  private ids = 0

  constructor({ round, seed, bodies, without = [] }: GameOptions) {
    this.bodies = bodies
    this.random = createRng(seed)
    this.parts = new Set((Object.keys(FIRST_ROUND) as Part[]).filter((part) => FIRST_ROUND[part] <= round && !without.includes(part)))
  }

  /** The arm of this side gets no help and cannot throw. */
  tired(side: Side): boolean {
    return this.worn[side] || this.habits[side].worn
  }
  get over(): boolean {
    return this.time >= TUNE.round
  }
  get secondsLeft(): number {
    return TUNE.round - this.time
  }
  /** The parts of the round arrive one after another. */
  has(part: Part): boolean {
    const from = part === 'throw' ? TUNE.throwFrom : part === 'bomb' ? TUNE.bombFrom : 0
    return this.parts.has(part) && this.time >= from
  }

  /** Moves the round on in steps of equal length, so the speed of the computer does not change the rules. */
  advance(seconds: number): void {
    if (!(seconds > 0) || this.over) return
    this.tire(seconds)
    this.followHeads(seconds)
    for (const spark of this.sparks) sweep(this, spark)
    this.unused = Math.min(0.1, this.unused + seconds)
    while (this.unused >= TUNE.step - 1e-9 && !this.over) {
      this.unused -= TUNE.step
      this.step(TUNE.step)
    }
    if (this.over) this.say({ x: MIDDLE, y: STAGE.height / 2 }, { type: 'roundEnded', side: this.winner() })
  }

  /** The higher score; on a tie whoever scored last; null when nobody scored. */
  winner(): Side | null {
    const [left, right] = this.score
    return left === right ? this.lastScorer : left > right ? 0 : 1
  }

  say({ x, y }: Point, event: Happening): void {
    this.events.push({ ...event, at: this.time, x, y } as GameEvent)
  }
  pay(side: Side, points: number): void {
    this.score[side] += points
    this.lastScorer = side
  }

  spark(x: number, y: number, vx: number, vy: number, value = 1): LiveSpark {
    const spark: LiveSpark = {
      id: ++this.ids, x, y, vx, vy, value, r: radiusOf(value), thrownBy: null, by: null, swatted: false, strike: null, strikeAt: 0, target: null, hitBy: null, hitAt: -9,
      since: this.time, freeOf: null, free: 0, noCatch: 0, stuck: 0, dead: false,
    }
    this.sparks.push(spark)
    return spark
  }

  /** Where the crown of a side is, or null without one. */
  crownAt(side: Side): Point | null {
    const head = this.heads[side]
    return this.crowned[side] && head && this.away[side] < 1 ? { x: head.x, y: head.y - TUNE.crownUp } : null
  }
  crown(side: Side): Crown | null {
    const at = this.crownAt(side)
    return at && { ...at, safe: this.safe[side] > 0 }
  }

  /** Two things stop blind waving: moving without a rest, and swinging the same way again and again. */
  private tire(seconds: number): void {
    for (const side of SIDES) {
      const { fast } = this.bodies[side]
      this.effort[side] = clamp(this.effort[side] + (fast ? seconds / TUNE.tireIn : -seconds / TUNE.restIn), 0, 1)
      if (this.effort[side] === 1) this.worn[side] = true
      else if (this.effort[side] === 0) this.worn[side] = false
      this.habits[side].follow(this.bodies[side].front, seconds)
    }
  }

  private followHeads(seconds: number): void {
    for (const side of SIDES) {
      const body = this.bodies[side]
      const seen = body.head()
      if (!seen) {
        this.away[side] += seconds
        continue
      }
      const back = this.away[side] > 1
      this.away[side] = 0
      const head = this.heads[side]
      if (!head || back) {
        this.heads[side] = { ...seen, raw: { ...seen }, jumped: 0 }
        continue
      }
      // A sudden jump is a bad outline until it lasts
      if (Math.hypot(seen.x - head.raw.x, seen.y - head.raw.y) > 150 && (head.jumped += seconds) < 0.5) continue
      head.jumped = 0
      head.raw = { ...seen }
      const k = 1 - Math.exp(-seconds / TUNE.crownFollow)
      head.x += (seen.x - head.x) * k
      head.y += Math.max((seen.y - head.y) * k, -body.headRise * seconds)
    }
  }

  private step(seconds: number): void {
    // Counted, not added up, so a round has the same length for everyone
    this.time = ++this.steps * seconds
    this.moveOpening(seconds)
    this.untilSpawn -= seconds
    if (this.untilSpawn <= 0) {
      // Fewer sparks beside the bomb
      this.untilSpawn += TUNE.spawnEvery * (this.has('bomb') ? 2 : 1)
      this.spark(MIDDLE + (this.random() - 0.5) * TUNE.spawnSpread, -10, (this.random() - 0.5) * 110, 40)
    }
    if (this.steps % 2) holdEmbers(this, seconds * 2)
    for (const spark of this.sparks) moveSpark(this, spark, seconds)
    if (this.has('bomb')) moveBomb(this, seconds)
    this.sparks = this.sparks.filter((spark) => !spark.dead)
    // The end is no time for a new crown
    if (!this.over) for (const side of SIDES) this.giveCrown(side, seconds)
  }

  private moveOpening(seconds: number): void {
    const { goalY } = TUNE
    const wanted = goalY[Math.min(goalY.length - 1, Math.floor((this.time / TUNE.round) * goalY.length))]!
    if (wanted !== this.goalWanted) {
      this.goalWanted = wanted
      this.say({ x: MIDDLE, y: wanted }, { type: 'openingMoved' })
    }
    this.goalY += (wanted - this.goalY) * Math.min(1, seconds * 5)
  }

  private giveCrown(side: Side, seconds: number): void {
    this.safe[side] = Math.max(0, this.safe[side] - seconds)
    const lead = this.score[side] - this.score[otherSide(side)]
    const wears = this.has('crown') && lead >= (this.crowned[side] ? TUNE.crownKeep : TUNE.crownLead)
    if (wears === this.crowned[side]) return
    const before = this.crownAt(side)
    this.crowned[side] = wears
    this.say(before ?? this.crownAt(side) ?? { x: side ? 1040 : 240, y: 380 }, { type: wears ? 'crownGained' : 'crownLost', side })
  }
}
