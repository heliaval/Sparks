import { describe, expect, test } from 'vitest'
import { GRID, type Mask, type Point } from '../contracts'
import { person } from '../data/people.fixture'
import { Game } from './game'
import { OutlineSolid } from './outline'
import { TUNE } from './tune'

const FRAME = 1 / 30
const DOWN: Point = { x: 180, y: 560 }
const at = (hand: Point): Mask => person(300, 330, 0.8, [DOWN, hand])

describe('a hand above the head', () => {
  /** The hand goes from the side to right above the head and stays there. Returns how far the crown moved from its place. */
  function crownMoves(withHead: boolean): number {
    const body = new OutlineSolid()
    const game = new Game({ round: 2, seed: 1, bodies: [body, new OutlineSolid()] })
    game.score = [9, 0]
    game.lastScorer = 0
    const show = (hand: Point) => {
      body.set(at(hand), FRAME, withHead ? { x: 300, y: 284, r: 46 } : null)
      game.advance(FRAME)
    }
    for (let i = 0; i < 20; i++) show({ x: 440, y: 480 })
    const start = game.crownAt(0)!
    expect(start.y).toBeGreaterThan(220)
    let most = 0
    for (let i = 0; i < 45; i++) {
      const k = Math.min(1, i / 10)
      show({ x: 440 - 140 * k, y: 480 - 330 * k })
      const now = game.crownAt(0)!
      most = Math.max(most, Math.hypot(now.x - start.x, now.y - start.y))
    }
    return most
  }
  test('does not lift the crown when the camera part knows the head', () => expect(crownMoves(true)).toBeLessThan(2))
  test('hardly moves it without that', () => expect(crownMoves(false)).toBeLessThan(30))
})

test('the head follows someone who ducks and stands up again', () => {
  const body = new OutlineSolid()
  const standing = (y: number) => body.set(person(300, y, 0.8, [{ x: 180, y: y + 230 }, { x: 420, y: y + 230 }]), FRAME)
  standing(330)
  const start = body.head()!.y
  for (let i = 0; i <= 10; i++) standing(330 + i * 10)
  expect(body.head()!.y - start).toBeGreaterThan(80)
  for (let i = 0; i <= 10; i++) standing(430 - i * 10)
  expect(Math.abs(body.head()!.y - start)).toBeLessThan(30)
})

describe('what counts as an arm', () => {
  const HEAD = { x: 300, y: 284, r: 46 }
  const isArm = (body: OutlineSolid, { x, y }: Point) => {
    const top = body.nearest(x, y, 40)!
    return body.onArm(top.x, top.y, body.touch(top.x, top.y))
  }
  test.each([['with', HEAD], ['without', null]] as const)('a hand is, already in the first picture, and head and shoulders are not, %s help', (_, head) => {
    for (const hand of [{ x: 480, y: 400 }, { x: 440, y: 440 }, { x: 520, y: 350 }, { x: 420, y: 200 }]) {
      const body = new OutlineSolid()
      body.set(at(hand), FRAME, head)
      const name = `hand at ${hand.x}, ${hand.y}`
      expect(isArm(body, { x: hand.x, y: hand.y - 29 }), name).toBe(true)
      for (const x of [270, 300, 330]) expect(isArm(body, { x, y: 290 }), `head, ${name}`).toBe(false)
      for (const x of [225, 235, 245]) expect(isArm(body, { x, y: 430 }), `shoulder, ${name}`).toBe(false)
    }
  })
  test('it still is after the person was away', () => {
    const body = new OutlineSolid()
    const hand = { x: 480, y: 400 }
    for (let i = 0; i < 90; i++) body.set(at(hand), FRAME, HEAD)
    body.clear()
    body.set(at(hand), FRAME, HEAD)
    expect(isArm(body, { x: 480, y: 371 })).toBe(true)
  })
})

test('a still outline is not fast, a swung hand is, and its front is at the hand', () => {
  const body = new OutlineSolid()
  for (let i = 0; i < 10; i++) body.set(at({ x: 440, y: 400 }), FRAME)
  expect(body.fast).toBe(false)
  expect(body.front).toBeNull()
  for (let i = 1; i <= 5; i++) body.set(at({ x: 440 + i * 30, y: 400 }), FRAME)
  expect(body.fast).toBe(true)
  expect(Math.hypot(body.front!.x - 590, body.front!.y - 400)).toBeLessThan(70)
})

test('a body that moved across the picture has the same edge as one that just came', () => {
  const [moved, fresh] = [new OutlineSolid(), new OutlineSolid()]
  const standing = (x: number) => person(x, 330, 0.8, [{ x: x - 120, y: 560 }, { x: x + 160, y: 420 }])
  for (let x = 200; x <= 900; x += 50) moved.set(standing(x), FRAME)
  for (let i = 0; i < 3; i++) moved.wait(0.1)
  fresh.set(standing(900), FRAME)
  for (let y = 0; y < 720; y += 24) for (let x = 0; x < 1280; x += 24) expect(moved.level(x, y)).toBe(fresh.level(x, y))
})

test('pictures that stop coming do not keep a hand moving', () => {
  const body = new OutlineSolid()
  for (let i = 0; i <= 5; i++) body.set(at({ x: 440 + i * 30, y: 400 }), FRAME)
  for (let i = 0; i < 20; i++) body.wait(1 / 60)
  expect(body.fast).toBe(false)
  expect(body.touch(610, 400).edge).toBeCloseTo(0)
})

test('it keeps its own copy, and the last one after the person left', () => {
  const body = new OutlineSolid()
  const mask = at({ x: 440, y: 400 })
  const copy = mask.slice()
  expect(body.mask()).toBeNull()
  body.set(mask, FRAME)
  mask.fill(0)
  expect(body.drawn()).toEqual({ kind: 'mask', mask: copy })
  body.clear()
  expect(body.drawn()).toBeNull()
  expect(body.level(300, 500)).toBe(0)
  expect(body.head()).toBeNull()
  expect(body.mask()).toEqual(copy)
  expect(copy.length).toBe(GRID.length)
})

describe('a camera that loses something for a moment', () => {
  const hand = { x: 480, y: 400 }
  test('one or two empty pictures do not take the body away, more do', () => {
    const body = new OutlineSolid()
    for (let i = 0; i < 5; i++) body.set(at(hand), FRAME)
    const nobody = new Uint8Array(GRID.length)
    body.set(nobody, FRAME)
    body.set(nobody, FRAME)
    expect(body.level(480, 400)).toBeGreaterThan(0.5)
    for (let i = 0; i < 4; i++) body.set(nobody, FRAME)
    expect(body.level(480, 400)).toBe(0)
  })
  /** Still for a while, then the arm is gone for so many pictures, then it is back. Returns the fastest an edge comes at the hand. */
  const without = Uint8Array.from(at(hand), (v, i) => (i % GRID.width > 42 && i < 62 * GRID.width ? 0 : v))
  const back = (lost: number) => {
    const body = new OutlineSolid()
    for (let i = 0; i < 15; i++) body.set(at(hand), FRAME)
    for (let i = 0; i < lost; i++) body.set(without, FRAME)
    const during = body.level(480, 400)
    let fastest = 0
    for (let i = 0; i < 4; i++) {
      body.set(at(hand), FRAME)
      fastest = Math.max(fastest, body.touch(480, 365).edge, Math.hypot(body.motion(480, 365).x, body.motion(480, 365).y))
    }
    return { during, fastest }
  }
  test('an arm that is lost from a still body for a moment stays', () => {
    expect(back(2).during).toBeGreaterThan(0.5)
    expect(back(8).during).toBe(0)
  })
  test.each([1, 3, 6])('and it does not push when it is back after %i pictures', (lost) => {
    expect(back(lost).fastest).toBeLessThan(TUNE.swat)
  })
  test('an arm that is pulled back in a movement is gone at once', () => {
    const body = new OutlineSolid()
    for (let i = 0; i < 15; i++) body.set(at(hand), FRAME)
    for (let i = 1; i <= 4; i++) body.set(at({ x: 480 - 35 * i, y: 400 + 25 * i }), FRAME)
    body.set(without, FRAME)
    expect(body.level(480, 400)).toBe(0)
  })
  test('an arm that only gets thicker does not count as moving', () => {
    const body = new OutlineSolid()
    const thin = at(hand)
    const thick = thin.slice()
    for (let y = 2; y < GRID.height - 2; y++)
      for (let x = 2; x < GRID.width - 2; x++) {
        const cell = y * GRID.width + x
        if ([-2, -1, 1, 2, -2 * GRID.width, -GRID.width, GRID.width, 2 * GRID.width].some((by) => thin[cell + by]! >= 128)) thick[cell] = 255
      }
    for (let i = 0; i < 5; i++) body.set(thin, FRAME)
    body.set(thick, FRAME)
    const { edge } = body.touch(480, 365)
    expect(edge).toBeGreaterThan(200)
    const { y } = body.motion(480, 365)
    // Without that it would count as fast as a swing
    expect(-y).toBeLessThan(TUNE.swat)
  })
  test('the movement of a swung hand is known at every side of it', () => {
    const body = new OutlineSolid()
    for (let i = 0; i <= 5; i++) body.set(at({ x: 440 + i * 30, y: 400 }), FRAME)
    for (const [x, y] of [[618, 400], [606, 380], [606, 420]] as const) {
      const way = body.motion(x, y)
      expect(way.x).toBeGreaterThan(400)
      expect(Math.abs(way.y)).toBeLessThan(0.5 * way.x)
    }
  })
})

test('a hand that jumps over a place from one picture to the next has passed it', () => {
  const body = new OutlineSolid()
  for (let i = 0; i < 5; i++) body.set(at({ x: 440, y: 400 }), FRAME)
  body.set(at({ x: 540, y: 400 }), FRAME)
  expect(body.swept(490, 400)!.x).toBeGreaterThan(400)
  expect(body.swept(700, 400)).toBeNull()
  expect(body.swept(300, 400)).toBeNull()
  body.wait(1 / 60)
  expect(body.swept(490, 400)).toBeNull()
})
