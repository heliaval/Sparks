import { describe, expect, test } from 'vitest'
import { GRID, type GameEvent, type PerSide, type Point, type RoundNumber, type Side } from '../contracts'
import { FigureSolid } from './figure'
import { Game } from './game'
import { OutlineSolid } from './outline'
import { TUNE } from './tune'

const FRAME = 1 / 60
const REST: PerSide<Point> = [{ x: 200, y: 600 }, { x: 1080, y: 600 }]

/** A round without falling sparks, in which a test moves the hands. */
function table(round: RoundNumber = 1, from = 5) {
  const bodies: PerSide<FigureSolid> = [new FigureSolid(0), new FigureSolid(1)]
  const game = new Game({ round, seed: 1, bodies })
  const spawn = TUNE.spawnEvery
  const events: GameEvent[] = []
  const hands: PerSide<Point> = [{ ...REST[0] }, { ...REST[1] }]
  function play(seconds: number, each?: (time: number) => void) {
    for (let time = 0; time < seconds - 1e-9; time += FRAME) {
      each?.(time)
      bodies[0].set(hands[0], FRAME)
      bodies[1].set(hands[1], FRAME)
      game.events = []
      game.advance(FRAME)
      events.push(...game.events)
    }
  }
  TUNE.spawnEvery = 1000
  play(from)
  game.sparks = []
  events.length = 0
  return { game, hands, events, play, end: () => (TUNE.spawnEvery = spawn), types: () => events.map(({ type }) => type) }
}
/** Swings the left hand through a place in a direction, reaching it after 0.1 s. */
const swing = ({ hands }: ReturnType<typeof table>, to: Point, [dx, dy]: [number, number], speed = 1000) => (time: number) => {
  const far = Math.min(0.2, time) * speed - 100
  hands[0] = { x: to.x + dx * far, y: to.y + dy * far }
}

describe('sparks', () => {
  test('a swat toward the own wall carries into the opening', () => {
    const t = table()
    t.hands[0] = { x: 620, y: 400 }
    t.play(0.3)
    t.game.spark(470, 390, 0, 0)
    t.play(1.6, swing(t, { x: 520, y: 400 }, [-1, 0]))
    t.end()
    expect(t.events.find(({ type }) => type === 'sparkScored')).toMatchObject({ side: 0, value: 1 })
    expect(t.game.score).toEqual([1, 0])
    expect(t.game.winner()).toBe(0)
  })

  test('a hard hit toward the rival becomes a throw, and a body stops it', () => {
    const t = table()
    t.hands[0] = { x: 440, y: 400 }
    t.hands[1] = { x: 860, y: 380 }
    t.play(0.3)
    t.game.spark(590, 385, 0, 0)
    t.play(0.8, swing(t, { x: 540, y: 390 }, [1, 0]))
    t.end()
    expect(t.types()).toContain('sparkThrown')
    expect(t.events.find(({ type }) => type === 'throwBlocked')).toMatchObject({ side: 1 })
  })

  test('on equal scores the last to score wins, and nobody without any score', () => {
    const { game, end } = table()
    end()
    expect(game.winner()).toBeNull()
    game.pay(0, 2)
    game.pay(1, 2)
    expect(game.winner()).toBe(1)
  })
})

describe('one swing is one hit', () => {
  /** A hand at rest beside a spark that hangs `above` its middle, then a swing home at this speed and back again at once. */
  function hit(speed: number, above = 0) {
    const t = table()
    t.hands[0] = { x: 640, y: 400 }
    t.play(0.3)
    const spark = t.game.spark(500, 400 - above, 0, 0)
    const ways: Point[] = []
    let before = { x: 0, y: 0 }
    const changes: number[] = []
    t.play(0.5, (time) => {
      const far = time < 200 / speed ? time * speed : Math.max(0, 200 - (time - 200 / speed) * speed)
      t.hands[0] = { x: 640 - far, y: 400 }
      ways.push({ x: spark.vx, y: spark.vy })
      if (Math.hypot(spark.vx - before.x, spark.vy - before.y) > 130) changes.push(time)
      before = { x: spark.vx, y: spark.vy }
    })
    t.end()
    return { ways, changes, at: ways.findIndex(({ x }) => x < -100) }
  }
  test('the hand coming back does not hit it again', () => {
    for (const speed of [700, 1000, 1500]) {
      const { ways, at } = hit(speed)
      expect(at, `${speed}`).toBeGreaterThan(0)
      for (const { x } of ways.slice(at, at + 12)) expect(x, `${speed}`).toBeLessThan(-300)
    }
  })
  test('it flies the way of the swing, also when it was met with the upper or lower part of the hand', () => {
    for (const above of [-24, 0, 24]) {
      const { ways, at } = hit(1000, above)
      const { x, y } = ways[at + 2]!
      expect(Math.abs(Math.atan2(y, -x)), `${above}`).toBeLessThan(0.6)
    }
  })
  test('a gentle swing carries and a wild one stays in view', () => {
    for (const speed of [500, 1000, 2500]) {
      const { ways, at } = hit(speed)
      const { x, y } = ways[at + 3]!
      expect(Math.hypot(x, y), `${speed}`).toBeGreaterThan(TUNE.swatSpeed * 0.95)
      expect(Math.hypot(x, y), `${speed}`).toBeLessThan(TUNE.swatMost * 1.05)
    }
  })
})

test('a body that appears over a spark lets it out softly', () => {
  const t = table()
  const spark = t.game.spark(400, 380, 0, 0)
  t.hands[0] = { x: 400, y: 392 }
  let before: Point | null = null
  t.play(0.4, () => {
    if (before && !spark.dead) expect(Math.hypot(spark.x - before.x, spark.y - before.y)).toBeLessThan(2 * TUNE.pushOut + Math.hypot(spark.vx, spark.vy) / 60 + 4)
    before = { x: spark.x, y: spark.y }
  })
  t.end()
})

test('a throw gathers speed instead of jumping to it', () => {
  const t = table()
  const spark = t.game.spark(630, 300, 300, 0)
  spark.strike = 0
  spark.strikeAt = t.game.time
  let speed = 300
  let most = 0
  t.play(0.4, () => {
    const now = Math.hypot(spark.vx, spark.vy)
    most = Math.max(most, now - speed)
    speed = now
  })
  t.end()
  expect(t.types()).toContain('sparkThrown')
  expect(most).toBeLessThan(130)
  expect(speed).toBeGreaterThan(TUNE.throwSpeed * 0.9)
})

describe('embers', () => {
  function caught() {
    const t = table()
    t.hands[0] = { x: 420, y: 420 }
    t.play(1)
    t.game.spark(420, 340, 0, 40)
    t.play(0.5)
    expect(t.types()).toEqual(['emberCaught'])
    return t
  }
  test('a still hand catches one, it grows, and a flick sends it home with its value', () => {
    const t = caught()
    t.play(TUNE.growAt[2]!)
    expect(t.game.embers[0]!.value).toBe(3)
    t.play(1.5, (time) => (t.hands[0] = { x: 420 - Math.min(0.2, time) * 1000, y: 420 }))
    t.end()
    expect(t.types()).toEqual(expect.arrayContaining(['emberGrown', 'emberLaunched', 'sparkScored']))
    expect(t.game.score).toEqual([3, 0])
  })
  test('it does not grow on a moving hand', () => {
    const t = caught()
    t.play(2, (time) => (t.hands[0] = { x: 420 + 60 * Math.sin(time * 5), y: 420 }))
    t.end()
    expect(t.game.embers[0]?.value).toBeLessThan(3)
  })
  test('it burns out in the end', () => {
    const t = caught()
    t.play(TUNE.burnAt)
    t.end()
    expect(t.types().at(-1)).toBe('emberBurned')
    expect(t.game.embers[0]).toBeNull()
  })
  test('a throw knocks it to the side of whoever threw', () => {
    const t = caught()
    const spark = t.game.spark(700, 330, -TUNE.throwSpeed, 0)
    spark.thrownBy = 1
    t.play(1.8)
    t.end()
    expect(t.events.find(({ type }) => type === 'emberKnocked')).toMatchObject({ side: 1 })
    expect(t.game.embers[0]).toBeNull()
    expect(Math.max(...t.game.sparks.map(({ x }) => x))).toBeGreaterThan(640)
  })
})

describe('crown', () => {
  function crowned() {
    const t = table(2)
    t.game.pay(0, 6)
    t.play(0.2)
    expect(t.types()).toEqual(['crownGained'])
    return t
  }
  const throwAt = (t: ReturnType<typeof table>) => {
    const crown = t.game.crownAt(0)!
    const spark = t.game.spark(620, crown.y, -TUNE.throwSpeed, 0)
    spark.thrownBy = 1
    spark.target = crown
  }
  test('only from round 2 on', () => {
    const t = table(1)
    t.game.pay(0, 9)
    t.play(0.5)
    t.end()
    expect(t.game.crown(0)).toBeNull()
  })
  test('a throw at it moves points, and it is safe for a moment', () => {
    const t = crowned()
    throwAt(t)
    t.play(1)
    t.end()
    expect(t.events.find(({ type }) => type === 'crownHit')).toMatchObject({ side: 1, value: 3 })
    expect(t.game.score).toEqual([3, 3])
    expect(t.game.safe[0]).toBeGreaterThan(0)
  })
  test('ducking lets the throw fly into the own opening', () => {
    const t = crowned()
    throwAt(t)
    t.hands[0] = { x: 300, y: 710 }
    t.play(1.5)
    t.end()
    expect(t.types()).not.toContain('crownHit')
    expect(t.game.score).toEqual([7, 0])
  })
})

describe('bomb', () => {
  test.each([[1, 0], [2, 0], [3, 1]] as const)('round %i drops %i', (round, count) => {
    const t = table(round, TUNE.bombFrom - 1)
    t.play(2)
    t.end()
    expect(t.types().filter((type) => type === 'bombDropped')).toHaveLength(count)
  })
  test.each([[300, 0, 1], [980, 1, 0]] as const)('over x = %i it pays the other side at the end', (x, over, paid) => {
    const t = table(3, TUNE.bombFrom + 1)
    t.hands[0] = { x: 100, y: 700 }
    t.hands[1] = { x: 1180, y: 700 }
    t.play(TUNE.round - t.game.time + 1, () => t.game.bomb && Object.assign(t.game.bomb, { x, y: 200, vx: 0, vy: 0 }))
    t.end()
    expect(t.game.time).toBe(TUNE.round)
    expect(t.types().slice(-2)).toEqual(['bombBurst', 'roundEnded'])
    expect(t.events.at(-2)).toMatchObject({ side: paid })
    expect(t.game.score[paid]).toBeGreaterThanOrEqual(TUNE.bombBase)
    expect(t.game.score[over]).toBe(0)
  })
})

test('waving without a rest wears an arm out, and rest brings it back', () => {
  const t = table()
  const other: Side = 1
  t.play(TUNE.tireIn + 0.2, (time) => (t.hands[0] = { x: 420 + 100 * Math.cos(time * 9), y: 400 + 100 * Math.sin(time * 9) }))
  expect(t.game.tired(0)).toBe(true)
  expect(t.game.tired(other)).toBe(false)
  t.end()
})

test('a spark on a part that holds still is not flung by a movement elsewhere in the outline', () => {
  const body = new FigureSolid(0)
  for (let k = 0; k < 60; k++) body.set({ x: 600, y: 450 }, 1 / 60)
  // As the camera shows it when the end of the same arm drops out
  body.motion = () => ({ x: -660, y: -70 })
  const game = new Game({ round: 1, seed: 1, bodies: [body, new FigureSolid(1)] })
  // Too near the middle to be caught
  const spark = game.spark(600, 404, 0, 60)
  for (let k = 0; k < 6; k++) game.advance(1 / 60)
  expect(Math.hypot(spark.vx, spark.vy)).toBeLessThan(200)
})

test('a spark that comes down on a camera player who holds still hops little, then slips off and falls past them', () => {
  const body = new OutlineSolid()
  const game = new Game({ round: 1, seed: 1, bodies: [body, new FigureSolid(1)] })
  const { width, cell } = GRID
  // An arm held out level up to near the middle, where nothing is caught. Its edge goes up and down by a cell
  const arm = (k: number) => new Uint8Array(GRID.length).map((_, i) => {
    const [x, y] = [(i % width) * cell, Math.floor(i / width) * cell]
    return (x > 200 && x < 340 && y > 330) || (x > 200 && x < 620 && y >= 400 - (k % 2) * cell && y < 460) ? 255 : 0
  })
  const spark = game.spark(600, 300, 0, 300)
  let up = 0
  let last = 0
  for (let k = 0; k < 240 && game.sparks.includes(spark); k++) {
    if (k % 2) body.wait(1 / 60)
    else body.set(arm(k / 2), 1 / 30)
    game.advance(1 / 60)
    up = Math.max(up, -spark.vy)
    last = spark.y
  }
  expect(up).toBeGreaterThan(80)
  expect(up).toBeLessThan(200)
  // It does not vanish on the arm
  expect(last).toBeGreaterThan(700)
})
