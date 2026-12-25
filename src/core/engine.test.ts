import { describe, expect, test } from 'vitest'
import { GRID, ROUND_SECONDS, type GameEvent, type Mask, type Person, type RoundNumber, type RoundOptions, type VisionFrame } from '../contracts'
import { person } from '../data/people.fixture'
import { createEngine, topOfHead } from './engine'
import { FigureSolid } from './figure'

const EMPTY: Mask = new Uint8Array(GRID.length)
const FRAME: VisionFrame = { time: 0, status: 'ready', room: 'learned', masks: [EMPTY, EMPTY], present: [false, false], people: [], hand: null }
const options = (more: Partial<RoundOptions> = {}): RoundOptions => ({ round: 3, mode: 'camera', players: ['computer', 'computer'], skill: 0.7, seed: 5, ...more })

function finish(engine: ReturnType<typeof createEngine>, frame: (tick: number) => VisionFrame = () => FRAME) {
  const events: GameEvent[] = []
  let ticks = 0
  while (!engine.snapshot().over && ticks < 10_000) events.push(...engine.step(1 / 60, frame(ticks++)))
  return { events, ticks }
}

describe('a whole round', () => {
  const engine = createEngine(options())
  const { events, ticks } = finish(engine)
  const outcome = engine.outcome()!

  test('lasts its time, ends once, and does nothing afterwards', () => {
    expect(ticks).toBe(ROUND_SECONDS * 60)
    expect(events.at(-1)!.type).toBe('roundEnded')
    expect(events.filter(({ type }) => type === 'roundEnded')).toHaveLength(1)
    expect(engine.step(1, FRAME)).toEqual([])
    expect(engine.snapshot()).toMatchObject({ over: true, secondsLeft: 0, time: ROUND_SECONDS })
  })
  test('events add up to the score', () => {
    const score = [0, 0]
    for (const event of events) {
      if (event.type === 'sparkScored' || (event.type === 'bombBurst' && event.side !== null)) score[event.side!]! += event.value
      if (event.type === 'crownHit') {
        score[event.side]! += event.value
        score[1 - event.side]! -= event.value
      }
    }
    expect(score).toEqual(outcome.score)
    expect(Math.min(...score)).toBeGreaterThan(0)
  })
  test('has a winner and a best moment for both', () => {
    const [left, right] = outcome.score
    if (left === right) expect(outcome.winner).not.toBeNull()
    else expect(outcome.winner).toBe(left > right ? 0 : 1)
    for (const pose of outcome.poses) expect(pose!.points.length).toBeGreaterThan(20)
  })
  test('the same seed gives the same round, another one does not', () => {
    const again = createEngine(options())
    expect(finish(again).events).toEqual(events)
    expect(again.outcome()).toEqual(outcome)
    const other = createEngine(options({ seed: 6 }))
    expect(finish(other).events).not.toEqual(events)
  })
})

test('a slow computer plays the same game in the same time', () => {
  const points = (seconds: number) => {
    let sum = 0
    for (let seed = 0; seed < 8; seed++) {
      const engine = createEngine(options({ round: 1, seed }))
      let time = 0
      for (; !engine.snapshot().over; time += seconds) engine.step(seconds, FRAME)
      expect(Math.abs(time - ROUND_SECONDS)).toBeLessThan(0.11)
      sum += engine.outcome()!.score[0] + engine.outcome()!.score[1]
    }
    return sum
  }
  // With bodies that jumped from step to step it was little more than half
  const rate = points(0.0999) / points(1 / 60)
  expect(rate).toBeGreaterThan(0.8)
  expect(rate).toBeLessThan(1.25)
})

test.each([1, 2, 3] as const)('round %i has only its own parts', (round: RoundNumber) => {
  const seen = new Set<string>()
  for (const seed of [1, 2, 3]) for (const { type } of finish(createEngine(options({ round, seed }))).events) seen.add(type)
  expect(seen).toContain('emberCaught')
  expect(seen).toContain('sparkThrown')
  expect(seen.has('crownGained')).toBe(round > 1)
  expect(seen.has('bombBurst')).toBe(round > 2)
})

describe('the mouse', () => {
  const mouse = () => createEngine(options({ mode: 'mouse', players: ['person', 'computer'] }))
  const handAt = (engine: ReturnType<typeof createEngine>) => {
    const body = engine.snapshot().bodies[0]
    return body?.kind === 'figure' ? body.figure.arm[2] : null
  }
  test('moves the left hand, never further than an arm reaches', () => {
    const engine = mouse()
    engine.step(1 / 60, { ...FRAME, hand: { x: 500, y: 300 } })
    expect(handAt(engine)).toEqual({ x: 500, y: 300 })
    engine.step(1 / 60, { ...FRAME, hand: { x: 1280, y: 0 } })
    const { x, y } = handAt(engine)!
    expect(Math.hypot(x - 290, y - 570)).toBeCloseTo(420)
  })
  test('a hand that arrives less often than the screen draws is as fast as it really is', () => {
    // 900 pixels a second, seen in every picture or in every third
    const push = (every: number) => {
      const body = new FigureSolid(0)
      const speeds: number[] = []
      for (let k = 0; k < 24; k++) {
        body.set({ x: 300 + 15 * (k - (k % every)), y: 400 }, 1 / 60)
        if (k > 12) speeds.push(body.motion(300 + 15 * (k - (k % every)), 400).x)
      }
      return speeds
    }
    for (const speed of [...push(1), ...push(3)]) expect(Math.abs(speed - 900)).toBeLessThan(60)
  })
  test('and it stops when no move comes any more', () => {
    const body = new FigureSolid(0)
    for (let k = 0; k <= 6; k++) body.set({ x: 300 + 45 * k, y: 400 }, 1 / 60)
    for (let k = 0; k < 6; k++) body.set({ x: 570, y: 400 }, 1 / 60)
    expect(body.fast).toBe(false)
  })
  test('waits without a hand and ignores a broken one', () => {
    const engine = mouse()
    engine.step(1 / 60, FRAME)
    expect(handAt(engine)).toEqual({ x: 420, y: 450 })
    engine.step(1 / 60, { ...FRAME, hand: { x: NaN, y: 3 } })
    expect(handAt(engine)).toEqual({ x: 420, y: 450 })
  })
})

describe('the camera', () => {
  const standing = person(300, 330, 0.8, [{ x: 180, y: 560 }, { x: 460, y: 420 }])
  const frame = (tick: number, more: Partial<VisionFrame> = {}): VisionFrame => ({ ...FRAME, time: tick * 16, masks: [standing, EMPTY], present: [true, false], ...more })
  const camera = () => createEngine(options({ round: 2, players: ['person', 'computer'] }))

  test('a person is drawn from a copy of the mask, and as nobody when out of view', () => {
    const engine = camera()
    const mask = standing.slice()
    engine.step(1 / 60, frame(1, { masks: [mask, EMPTY] }))
    mask.fill(0)
    expect(engine.snapshot().bodies[0]).toEqual({ kind: 'mask', mask: standing })
    engine.step(1 / 60, frame(2, { present: [false, false] }))
    expect(engine.snapshot().bodies[0]).toBeNull()
  })
  test.each([
    ['up from the first picture', () => true as boolean],
    ['up, and out of view for 0.1 s', (time: number) => time < 0.5 || time > 0.6],
    ['up, and out of view for 2 s', (time: number) => time < 0.5 || time > 2.5],
  ])('a still hand catches embers when it is %s', (_, present) => {
    const hand = person(300, 330, 0.8, [{ x: 180, y: 560 }, { x: 480, y: 400 }])
    let rounds = 0
    for (let seed = 0; seed < 6; seed++) {
      const engine = createEngine(options({ round: 1, players: ['person', 'computer'], seed }))
      let caught = false
      // Ten seconds are enough, at 30 pictures a second
      for (let tick = 0; tick < 600 && !caught; tick++) {
        const events = engine.step(1 / 60, frame(tick, { time: (tick >> 1) * 33, masks: [hand, EMPTY], present: [present(tick / 60), false] }))
        caught = events.some((event) => event.type === 'emberCaught' && event.side === 0 && event.at > 2.5)
      }
      if (caught) rounds++
    }
    expect(rounds).toBeGreaterThanOrEqual(3)
  })
  test('a round goes on without the person, and a still one has a pose at the end', () => {
    const engine = camera()
    finish(engine, (tick) => frame(tick, { present: [tick < 900, false] }))
    expect(engine.outcome()!.poses[0]).not.toBeNull()
  })
  test('nobody was ever seen: no pose, and the computer wins', () => {
    const engine = camera()
    finish(engine)
    expect(engine.outcome()).toMatchObject({ winner: 1, poses: [null, expect.anything()] })
  })
  test('the head comes from the camera part when it is sure', () => {
    const seen = (side: 0 | 1 | null, confidence: number) => ({ side, head: { x: 333, y: 300, r: 40, confidence } }) as unknown as Person
    expect(topOfHead(frame(1, { people: [seen(null, 1), seen(0, 0.9)] }), 0)).toEqual({ x: 333, y: 260, r: 40 })
    expect(topOfHead(frame(1, { people: [seen(0, 0.1), seen(1, 0.9)] }), 0)).toBeNull()
  })
  test('the computer takes over and gives back', () => {
    const engine = camera()
    for (let i = 0; i < 60; i++) engine.step(1 / 60, frame(i))
    engine.setPlayer(0, 'computer')
    engine.step(1 / 60, frame(61))
    expect(engine.snapshot().bodies[0]?.kind).toBe('figure')
    engine.setPlayer(0, 'person')
    engine.step(1 / 60, frame(62))
    expect(engine.snapshot().bodies[0]?.kind).toBe('mask')
    engine.setPlayer(0, 'computer')
    finish(engine)
    expect(engine.outcome()!.players).toEqual(['computer', 'computer'])
  })
  test('odd steps are safe', () => {
    const engine = camera()
    for (const seconds of [0, -1, NaN, 5]) engine.step(seconds, frame(1))
    expect(engine.snapshot().time).toBeCloseTo(0.1)
  })
})
