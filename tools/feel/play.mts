/**
 * Plays rounds with a drawn player who meets one spark after another, and counts what feels wrong. The engine runs as in the game, 60 pictures a second.
 * Each spark is put on a way that meets the swing where the player sees their hand, so it is known what should happen.
 */
import { STAGE, type Point } from '../../src/contracts'
import { createEngine } from '../../src/core/engine'
import type { LiveSpark } from '../../src/core/game'
import { createRng } from '../../src/core/rng'
import { TUNE } from '../../src/core/tune'
import { Between } from '../../src/render/between'
import { personShape } from '../../src/render/figure'
import { between, ease, HAND, rest, SETUPS, type Place, type Pose } from './people.mts'
import { drawnHand, onStage, Watch, type Framing } from './watch.mts'

const KINDS = ['swat home', 'swat across', 'push up', 'slow sweep', 'catch', 'two hands', 'hold still', 'nobody moves'] as const
type Kind = (typeof KINDS)[number]
const SWINGS: readonly Kind[] = ['swat home', 'swat across', 'push up', 'two hands']
/** Seconds of one try and when its movement is in the middle. */
const EACH = 1.6
const MEET = 0.75
/** A change of speed in one picture that is seen, in pixels a second. */
const SEEN = 130

export interface Play {
  /** Shares of the tries in which hand and spark clearly meet. */
  missedSwings: number
  missedSlow: number
  rightWay: number
  twice: number
  caught: number
  /** Speed after a swat, the slowest and fastest tenth. */
  slowest: number
  fastest: number
  /** Each minute of play. */
  noCause: number
  crossing: number
  jumps: number
  flung: number
  jitter: number
  stuck: number
  swallowed: number
  holes: number
  /** The hand on the screen at 60 pictures a second: steps while it moves, 0 is even, and the share of pictures in which it stands still. */
  uneven: number
  stands: number
  /** Milliseconds from the hand to the screen. */
  late: number
}

interface Try {
  kind: Kind
  from: number
  way: Point
  pose: (time: number) => Pose
}

function plan(kind: Kind, from: number, place: Place, scale: number, random: () => number): Try {
  const setup = SETUPS[place]
  const { x, neck, size } = setup
  const at = (dx: number, dy: number): Point => ({ x: x + dx * size, y: neck + dy * size })
  const low = rest(setup)
  const lean = { x: 0, y: 0 }
  /** Sparks are caught on the own half only, so a hand is held no further out than there. */
  const hold = Math.min(130, 160 / (size * scale))
  const long = 0.2 + 0.14 * random()
  const high = -40 + 60 * random()
  const [a, b, seconds] = ((): [Point, Point, number] => {
    switch (kind) {
      case 'swat home': return [at(215, high), at(100, high - 25), long]
      case 'swat across': return [at(110, high), at(215, high - 25), long]
      case 'push up': case 'two hands': return [at(150, 90), at(155, -45), long + 0.05]
      case 'slow sweep': return [at(110, 20), at(205, 0), 1]
      case 'catch': return [at(hold - 20, 80), at(hold, 15), 0.35]
      default: return [at(hold, 10), at(hold, 10), 1]
    }
  })()
  // Whoever catches is there before the spark
  const middle = MEET - (kind === 'catch' ? 0.35 : 0)
  const pose = (time: number): Pose => {
    if (kind === 'nobody moves') return { lean, hands: low }
    const t = time - from
    const come = ease(t / 0.25)
    const go = ease((t - 1.3) / 0.28)
    const hand = between(between(between(low[1], a, come), b, ease((t - middle) / seconds + 0.5)), low[1], go)
    return { lean, hands: [kind === 'two hands' ? { x: 2 * x - hand.x, y: hand.y } : low[0], hand] }
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { kind, from, pose, way: { x: (b.x - a.x) / length, y: (b.y - a.y) / length } }
}

/** Whether a place is in the drawn shape, or how far it is from it. Below 0 is inside. */
function beside(line: ArrayLike<number>, x: number, y: number): number {
  let near = Infinity
  let inside = false
  for (let i = 0, j = line.length - 2; i < line.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [line[j]!, line[j + 1]!, line[i]!, line[i + 1]!]
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    near = Math.min(near, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2)
    if (ay > y !== by > y && x < ax + ((y - ay) / dy) * dx) inside = !inside
  }
  return inside ? -Math.sqrt(near) : Math.sqrt(near)
}
const part = (list: readonly number[], share: number) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] ?? NaN

export function play(place: Place, seeds: number, clean = false): Play {
  const count = { met: 0, missed: 0, slowMet: 0, slowMissed: 0, right: 0, swung: 0, twice: 0, catches: 0, caught: 0, noCause: 0, crossing: 0, jumps: 0, flung: 0, jitter: 0, stuck: 0, swallowed: 0, holes: 0 }
  const speeds: number[] = []
  const steps: number[] = []
  const lates: number[] = []
  const tries = Math.floor((TUNE.round - 0.5) / EACH)
  for (let seed = 1; seed <= seeds; seed++) round(seed)
  const minutes = (seeds * tries * EACH) / 60
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length
  return {
    missedSwings: count.missed / count.met,
    missedSlow: count.slowMissed / count.slowMet,
    rightWay: count.right / count.swung,
    twice: count.twice / count.met,
    caught: count.caught / count.catches,
    slowest: part(speeds, 0.1),
    fastest: part(speeds, 0.9),
    noCause: count.noCause / minutes,
    crossing: count.crossing / minutes,
    jumps: count.jumps / minutes,
    flung: count.flung / minutes,
    jitter: count.jitter / minutes,
    stuck: count.stuck / minutes,
    swallowed: count.swallowed / minutes,
    holes: count.holes / minutes,
    uneven: Math.sqrt(steps.reduce((sum, one) => sum + (one - mean) ** 2, 0) / steps.length),
    stands: steps.filter((one) => one < 0.1).length / steps.length,
    late: part(lates, 0.5),
  }

  function round(seed: number): void {
  const setup = SETUPS[place]
  const random = createRng(seed * 77 + 5)
  const watch = new Watch(place, seed, () => ({ lean: { x: 0, y: 0 }, hands: rest(setup) }))
  watch.camera.clean = clean
  watch.enter()
  const engine = createEngine({ round: 1, mode: 'camera', players: ['person', 'person'], skill: 0, seed })
  /** What the drawing makes of it between two pictures of the camera. Older copies have none. */
  const between = (Between as unknown) ? new Between() : null
  const start = watch.now
  for (let n = 0; n < tries; n++) {
    const from = start + n * EACH
    const now = plan(KINDS[(n + seed) % KINDS.length]!, from, place, watch.shown!.framing.scale, random)
    const { kind } = now
    watch.act = now.pose
    /** Where the player sees their hand, and when: as late as the figure on the screen. */
    const framing: Framing = { ...watch.shown!.framing }
    const late = setup.late + (setup.gap[0] + setup.gap[1]) / 4
    const handAt = (time: number, side: 0 | 1 = 1) => onStage(framing, now.pose(time - late).hands[side])
    const reach = HAND * setup.size * framing.scale
    const meets = from + MEET + late
    const goal = handAt(meets)
    const spots: Point[] = kind === 'two hands' ? [handAt(meets, 0), goal] : [goal]
    if (kind === 'nobody moves') spots[0] = { x: 330 + (random() - 0.5) * 420 * framing.scale * setup.size * 0.5, y: 420 }
    let mine: { spark: LiveSpark; before: Point; hits: { time: number; way: Point; cause: boolean }[]; met: boolean; turns: number; gone: boolean; at: Point; free: (time: number) => Point }[] = []
    let drawn: Point | null = null
    let truth: Point | null = null
    let caught = 0
    const path: { time: number; x: number; y: number }[] = []
    for (let frame = 1; frame <= Math.round(EACH * 60); frame++) {
      // Now and then a picture of the screen is late
      const time = from + frame / 60
      if (random() < 0.03 && frame < EACH * 60) continue
      const seconds = time - watch.now
      watch.until(time)
      const { frame: seen } = watch.shown!
      const events = engine.step(seconds, seen)
      const sparks = engine.snapshot().sparks as LiveSpark[]
      const person = seen.people[0]
      const line = person && between ? between.see(person, personShape(person), seen.time).shape.lines![0]! : person?.outline
      if (!mine.length && time - from > 0.1) {
        // The way of a falling spark, back from where it is met
        const left = meets - time
        mine = spots.map((spot) => {
          const spark = { id: 100_000 + n, x: spot.x + (random() - 0.5) * 0.7 * reach, y: spot.y - (kind === 'hold still' || kind === 'catch' || kind === 'nobody moves' ? reach : 0) - 60 * left - 210 * left * left, vx: 0, vy: 60, r: 11, value: 1, thrownBy: null, by: null, swatted: false, strike: null, strikeAt: 0, target: null, hitBy: null, hitAt: -9, since: 0, freeOf: null, free: 0, noCatch: 0, stuck: 0, dead: false } as LiveSpark
          sparks.push(spark)
          const from = { x: spark.x, y: spark.y }
          /** Where it would be if nobody touched it. */
          const free = (at: number): Point => ({ x: from.x, y: from.y + 60 * (at - time) + 210 * Math.max(0, at - time) ** 2 })
          return { spark, free, before: { x: 0, y: 60 }, hits: [], met: false, turns: 0, gone: false, at: { x: spark.x, y: spark.y } }
        })
      }
      // Others are not part of the try
      for (const spark of sparks) if (spark.id < 100_000 && !mine.some((one) => one.spark === spark)) spark.y = STAGE.height + 90
      caught += events.filter((event) => event.type === 'emberCaught').length
      if (!seen.masks[0].includes(255)) count.holes += seconds
      const place = line ? drawnHand(line, watch.camera, watch.shown!, 1) : null
      const right = handAt(time)
      if (truth && SWINGS.includes(kind)) {
        const far = Math.hypot(right.x - truth.x, right.y - truth.y)
        if (far > 5 && drawn && place && Math.abs(time - meets) < 0.2) steps.push(Math.hypot(place.x - drawn.x, place.y - drawn.y) / far)
      }
      if (place && kind === 'swat across') path.push({ time, ...place })
      truth = right
      if (place) drawn = place
      for (const one of mine) {
        const { spark, before } = one
        for (const side of kind === 'two hands' ? ([0, 1] as const) : ([1] as const)) {
          // The hand is swept over the time between two pictures of the screen
          for (let k = 0; k < 4; k++) {
            const then = time - (k / 4) * seconds
            const [hand, free] = [handAt(then, side), one.free(then)]
            if (Math.hypot(free.x - hand.x, free.y - hand.y) < reach + 0.3 * spark.r) one.met = true
          }
        }
        const alive = sparks.includes(spark) && !spark.dead
        if (one.gone) continue
        if (!alive) {
          one.gone = true
          const scored = events.some(({ type }) => type === 'sparkScored' || type === 'emberCaught')
          if (!scored && spark.y < STAGE.height) count.swallowed++
          continue
        }
        const far = line ? beside(line, spark.x, spark.y) : Infinity
        if (far < -14) count.stuck += seconds
        const change = { x: spark.vx - before.x, y: spark.vy - before.y - TUNE.gravity * seconds }
        // Further than its speed before and after can take it
        const [byX, byY] = [((before.x + spark.vx) / 2) * seconds, ((before.y + spark.vy) / 2) * seconds]
        if (Math.hypot(spark.x - one.at.x - byX, spark.y - one.at.y - byY) - (Math.hypot(spark.vx - before.x, spark.vy - before.y) / 2) * seconds > 8) count.jumps++
        const much = Math.hypot(change.x, change.y)
        const wall = spark.x < 40 || spark.x > STAGE.width - 40
        if (much > SEEN && !wall && time > from + 0.2) {
          const cause = Math.min(far, line ? beside(line, one.at.x, one.at.y) : Infinity) < spark.r + 12 + 0.5 * Math.hypot(spark.vx, spark.vy) * seconds
          if (events.some(({ type }) => type === 'sparkThrown')) count.crossing++
          else if (!cause && spark.y > -20) count.noCause++
          const quick = Math.hypot(handAt(time).x - handAt(time - 0.05).x, handAt(time).y - handAt(time - 0.05).y) / 0.05
          if ((kind === 'nobody moves' || kind === 'hold still' || kind === 'catch') && quick < 60 && Math.hypot(spark.vx, spark.vy) > Math.hypot(before.x, before.y) + 60) count.flung++
          const last = one.hits.at(-1)
          if (last && time - last.time < 0.3 && last.way.x * change.x + last.way.y * change.y < 0) count.jitter++
          one.hits.push({ time, way: change, cause })
        }
        one.before = { x: spark.vx, y: spark.vy }
        one.at = { x: spark.x, y: spark.y }
        if (SWINGS.includes(kind) && one.hits[0] && one.turns === 0 && time - one.hits[0].time > 0.08) {
          one.turns = 1
          const speed = Math.hypot(spark.vx, spark.vy)
          speeds.push(speed)
          count.swung++
          const way = { x: spark === mine[0]!.spark && kind === 'two hands' ? -now.way.x : now.way.x, y: now.way.y }
          if ((spark.vx * way.x + spark.vy * way.y) / (speed || 1) > 0.5) count.right++
        }
      }
    }
    for (const one of mine) {
      const hit = one.hits.length > 0 || caught > 0
      if (SWINGS.includes(kind) && one.met) {
        count.met++
        if (!hit) count.missed++
      }
      if (kind === 'slow sweep' && one.met) {
        count.slowMet++
        if (!hit) count.slowMissed++
      }
      if (SWINGS.includes(kind) && one.met && one.hits.some((hit, k) => k > 0 && hit.time - one.hits[k - 1]!.time > 0.03 && hit.time - one.hits[k - 1]!.time < 0.3)) count.twice++
    }
    if (kind === 'catch' || kind === 'hold still') {
      count.catches++
      if (caught) count.caught++
    }
    // The delay of the swing that goes sideways
    const swing = path.filter(({ time }) => Math.abs(time - meets) < 0.25)
    if (swing.length > 8) {
      let [least, best] = [Infinity, 0]
      for (let more = -0.1; more < 0.15; more += 0.005) {
        const off = swing.reduce((sum, { time, x }) => sum + (x - handAt(time - more).x) ** 2, 0)
        if (off < least) [least, best] = [off, more]
      }
      lates.push(1000 * (best + late))
    }
  }
  }
}
