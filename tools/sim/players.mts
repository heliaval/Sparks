/** Scripted players for the balance check. They have human-like limits and show balance, not fun. */
import type { Point, Side } from '../../src/contracts.ts'
import { Arm, computerStyle, ORDINARY, ScriptedPlayer, type HandPlayer, type Style } from '../../src/core/computer'
import type { Game } from '../../src/core/game'
import type { Rng } from '../../src/core/rng'
import { TUNE } from '../../src/core/tune'

/** Someone who has never played: slow, inexact, and only scores. */
const novice: Style = { ...ORDINARY, react: 0.4, speed: 800, err: 40, rest: 0.8, hold: 0, throwEmber: 0, throwCrown: 0, duck: 0, bomb: 'ignore' }
const middle = (key: 'react' | 'speed' | 'err' | 'rest') => (ORDINARY[key] + novice[key]) / 2

export const STYLES = {
  /** Uses all parts and holds to 3. */
  ordinary: ORDINARY,
  novice,
  /** A novice who tries what the tutorials show. */
  visitor: { ...novice, hold: 2, holdChance: 0.3, throwCrown: 0.4, bomb: 'timed', bombErr: 0.5 },
  /** Halfway between ordinary and novice, but uses all parts: the ordinary player is clearly better. */
  learner: { ...ORDINARY, react: middle('react'), speed: middle('speed'), err: middle('err'), rest: middle('rest') },
  thrower: { ...ORDINARY, hold: 0, throwAny: 1, throwCrown: 1 },
  never: { ...ORDINARY, hold: 0 },
  /** Never holds and never throws. */
  calm: { ...ORDINARY, hold: 0, throwEmber: 0, throwCrown: 0 },
  hold3: { ...ORDINARY, holdChance: 1 },
  hold5: { ...ORDINARY, hold: 5, holdChance: 1 },
  noAim: { ...ORDINARY, throwEmber: 0, throwCrown: 0 },
  neverDuck: { ...ORDINARY, duck: 0 },
  alwaysDuck: { ...ORDINARY, duck: 1 },
  ignorer: { ...ORDINARY, bomb: 'ignore' },
  constant: { ...ORDINARY, bomb: 'constant' },
  /** Stays behind on purpose for two thirds of the round, robbing the crown. */
  trailer: { ...ORDINARY, trail: 20 },
} satisfies Record<string, Style>

/** Where a hand goes that never looks at the game. */
type Path = (time: number, random: Rng) => [number, number]

const turn = (hz: number, time: number) => 2 * Math.PI * hz * time
const ring = (way: number) => (hz: number) => (time: number): [number, number] => [540 + 130 * Math.cos(turn(hz, time)), 400 - way * 130 * Math.sin(turn(hz, time))]
const line = (dx: number, dy: number, x = 540, y = 400) => (hz: number) => (time: number): [number, number] => [x + dx * Math.sin(turn(hz, time)), y + dy * Math.sin(turn(hz, time))]
const SHAPES: Record<string, (hz: number) => (time: number) => [number, number]> = {
  circle: ring(1),
  circleBack: ring(-1),
  swipe: line(130, 0),
  swipeRising: line(120, 70),
  swipeUpright: line(0, 130),
}
export const SPEEDS = [0.8, 1.2, 1.8]
/** Seconds of moving and of resting. */
export const PACES = [
  [1, 0.4],
  [0.6, 0.3],
  [0.3, 0.3],
  [0.3, 0.6],
  [0.2, 0.5],
] as const

export const MINDLESS: Record<string, () => Path> = {
  parkLow: () => () => [680, 480],
  parkHigh: () => () => [600, 300],
  parkMid: () => () => [640, 380],
  wave: () => flail(0.45, 0),
}
const paced = (path: (time: number) => [number, number], on: number, off: number) => (time: number) =>
  // It stops where it is, and goes on from there
  path(Math.floor(time / (on + off)) * on + Math.min(on, time % (on + off)))
/** Nobody repeats a movement exactly: the whole path drifts by up to about 45 pixels. */
const loose = (path: Path): Path => {
  let shift: [number, number] = [0, 0]
  let until = 0
  let to = shift
  return (time, random) => {
    if (time >= until) {
      until = time + 0.4 + 0.4 * random()
      to = [90 * (random() - 0.5), 90 * (random() - 0.5)]
    }
    shift = [shift[0] + (to[0] - shift[0]) * 0.06, shift[1] + (to[1] - shift[1]) * 0.06]
    const [x, y] = path(time, random)
    return [x + shift[0], y + shift[1]]
  }
}
for (const [name, shape] of Object.entries(SHAPES)) {
  for (const hz of SPEEDS) {
    MINDLESS[`${name} ${hz} nonstop`] = () => shape(hz)
    for (const [on, off] of PACES) MINDLESS[`${name} ${hz} ${on}/${off}`] = () => paced(shape(hz), on, off)
  }
}
for (const [on, off] of PACES) {
  MINDLESS[`flail ${on}/${off}`] = () => flail(on, off)
  for (const hz of SPEEDS) MINDLESS[`loose circle ${hz} ${on}/${off}`] = () => loose(paced(ring(1)(hz), on, off))
}
for (const on of [0.15, 0.25]) {
  for (const off of [0.4, 0.7, 1]) {
    for (const height of [330, 400]) {
      // One fast stroke home, then back so slowly that it does not count as moving
      const far = Math.min(260, 280 * off)
      const chop = (time: number): [number, number] => {
        const at = time % (on + off)
        return [660 - far * (at < on ? at / on : 1 - (at - on) / off), height]
      }
      MINDLESS[`chop ${height} ${on}/${off}`] = () => chop
      MINDLESS[`loose chop ${height} ${on}/${off}`] = () => loose(chop)
    }
  }
}
/** Heights that a fan goes through in turn. */
const FAN = [250, 460, 330, 520, 290, 400, 370, 490, 270, 430]
/**
 * Kinds of mindless hands with their numbers written out, so a search can try any:
 * `ellipse x y width height turns on off` has sizes from the middle, and a height below 0 for the other way round.
 * `drift x y width height turns` wanders slowly. `fan from to heights lift rest speed` strikes home at one height after another, resting in between.
 */
const FAMILIES: Record<string, (...numbers: number[]) => { path: Path; speed?: number }> = {
  ellipse: (x, y, width, height, hz, on, off) => ({ path: loose(paced((time) => [x + width * Math.cos(turn(hz, time)), y - height * Math.sin(turn(hz, time))], on, off)) }),
  drift: (x, y, width, height, hz) => ({ path: (time) => [x + width * Math.sin(turn(hz, time)), y + height * Math.sin(turn(1.37 * hz, time))], speed: 600 }),
  fan(from, to, heights, lift, rest, speed) {
    const stroke = (from - to) / speed + 0.1
    const back = (from - to) / 1000 + 0.1
    return {
      path(time) {
        const every = stroke + back + rest
        const y = FAN[Math.floor(time / every) % heights]!
        return time % every < stroke ? [to, y + lift] : [from, FAN[(Math.floor(time / every) + 1) % heights]!]
      },
      speed,
    }
  },
}
function family(name: string): ReturnType<(typeof FAMILIES)[string]> | null {
  const [kind, ...numbers] = name.split(' ')
  return FAMILIES[kind!]?.(...numbers.map(Number)) ?? null
}
/** A hand of this kind with random numbers. */
export function randomHand(kind: 'ellipse' | 'drift' | 'fan', random: Rng): string {
  const between = (low: number, high: number, digits = 0) => (low + (high - low) * random()).toFixed(digits)
  const numbers = {
    ellipse: () => [between(440, 640), between(280, 480), between(40, 200), between(-160, 200), between(0.5, 2.2, 2), between(0.1, 1, 2), between(0, 1, 2)],
    drift: () => [between(480, 640), between(240, 420), between(0, 110), between(0, 110), between(0.05, 0.9, 2)],
    fan: () => [between(610, 670), between(300, 480), between(4, 10), between(-120, 60), between(0.2, 1.3, 2), between(700, 2000)],
  }
  return [kind, ...numbers[kind]()].join(' ')
}
/** The best hands of earlier searches. */
export const FOUND = ['drift 623 306 106 54 0.87', 'drift 635 398 63 105 0.74', 'fan 660 479 5 -52 1.26 1706', 'fan 660 451 5 -51 0.43 1819', 'fan 660 472 6 16 1.09 1481', 'fan 660 380 5 -96 1.01 703']
/** To a new random place, then a rest. */
function flail(on: number, off: number): Path {
  let until = 0
  let to: [number, number] = [440, 440]
  return (time, random) => {
    if (time >= until) {
      until = time + on * (0.7 + 0.6 * random()) + off
      to = [300 + random() * 380, 230 + random() * 330]
    }
    return to
  }
}

class MindlessPlayer implements HandPlayer {
  private readonly arm = new Arm()
  private readonly start: number
  private time = 0
  private readonly side: Side
  private readonly path: Path
  private readonly speed: number
  private readonly random: Rng
  constructor(side: Side, path: Path, random: Rng, speed = ORDINARY.speed) {
    this.side = side
    this.path = path
    this.speed = speed
    this.random = random
    this.start = random() * 6
  }
  update(seconds: number): void {
    this.time += seconds
    this.arm.move(...this.path(this.time + this.start, this.random), this.speed, seconds)
  }
  hand(): Point {
    return { x: this.side ? 1280 - this.arm.x : this.arm.x, y: this.arm.y }
  }
}

/** `name` is a style, a mindless hand, `computer`, or `computer 0.8` for another strength. */
export function createPlayer(name: string, game: Game, side: Side, seed: number, random: Rng): HandPlayer {
  const written = family(name)
  if (written) return new MindlessPlayer(side, written.path, random, written.speed)
  const path = MINDLESS[name]?.()
  if (path) return new MindlessPlayer(side, path, random)
  const [kind, skill] = name.split(' ')
  const style = kind === 'computer' ? computerStyle(Number(skill ?? TUNE.skill)) : (STYLES[name as keyof typeof STYLES] as Style | undefined)
  if (!style) throw new Error(`no player called ${name}`)
  // Ordinary people differ a little in how fast they react
  const react = style.react === ORDINARY.react ? 0.2 + 0.1 * random() : style.react
  return new ScriptedPlayer(game, side, { ...style, react }, seed)
}
