/** Drawn people who raise a hand the way people do, and who do something else, from the mask to the ring. */
import { describe, expect, test } from 'vitest'
import { draw, shaky, type Drawn } from './draw.fixture'
import { emptyMasks } from './feed'
import { HANGS, OTHERS, PLACES, RAISES, RISE, perform, picture, raising, type Line, type Scene } from './gestures.fixture'
import { Players } from './players'

const TROUBLE: Scene[] = [{ tremble: 12 }, { hand: 'left', lost: 5 }, { hand: 'both', tremble: 6 }]

describe.each(Object.entries(PLACES))('%s', (_, place) => {
  test.each(Object.entries(RAISES))('a hand %s fills the ring in time', (name, arm) => {
    const trouble = TROUBLE[(name.length + (place.neck ?? 0)) % TROUBLE.length]!
    // The two hardest together are measured in the table of the report, not promised
    for (const more of [{}, place.size! < 0.6 || place.neck! < 200 ? {} : trouble]) {
      const { full, first, others } = perform(raising(arm), { ...place, ...more }, 2.2)
      expect(first, JSON.stringify(more)).toBeLessThan(RISE + 0.35)
      expect(full, JSON.stringify(more)).toBeLessThan(RISE + 1.6)
      expect(others).toBe(0)
    }
  })
})

test.each(Object.entries(OTHERS))('%s does not start a game', (name, pose) => {
  for (const place of ['at a laptop', 'standing at 1 m', 'standing at 2 m']) {
    const x = name.startsWith('walking') ? 100 : 640
    expect(perform(pose, { ...PLACES[place], x, tremble: 4 }, 3).full, place).toBeNull()
  }
})

const FACE = RAISES['beside the face, as a greeting']!
/** The head looks larger than it should for the body, or is not above the middle of it. */
describe.each<[string, Scene]>([['thick hair', { wear: 'afro' }], ['a cap', { wear: 'cap' }], ['a hood', { wear: 'hood' }], ['a head that leans away from the hand', { lean: -38 }]])('with %s', (_, look) => {
  test.each(['at a laptop', 'standing at 1 m', 'standing at 2 m'])('a hand beside the face fills the ring %s', (place) => {
    for (const hand of ['right', 'left'] as const) {
      const { full } = perform(raising(FACE), { ...PLACES[place], ...look, lean: (look.lean ?? 0) * (hand === 'left' ? -1 : 1), hand, tremble: 5, lost: 1 }, 2.2)
      expect(full, hand).not.toBeNull()
      expect(full, hand).toBeLessThan(RISE + 1.6)
    }
  })
})

test('a small friendly wave fills the ring', () => {
  for (const place of ['at a laptop', 'standing at 1 m', 'standing at 2 m'])
    expect(perform((t) => ({ right: [[130, 35], [112 + Math.sin(t * 1.5 * 2 * Math.PI) * 25, -82]] }), PLACES[place], 2.2).full, place).not.toBeNull()
})

test('two people shoulder to shoulder: the hand between them belongs to the nearer head', () => {
  const players = new Players()
  const masks = emptyMasks()
  const [size, neck] = [1.55, 400]
  const rest = { arm: HANGS, whole: true }
  const most = [0, 0]
  for (let k = 0; k < 75; k++) {
    const one = picture([{ arm: k < 18 ? HANGS : FACE, whole: true }, rest], { size, neck, x: 500 }, k)
    const other = picture([rest, rest], { size, neck: neck + 8, x: 500 + 235 * size }, k)
    players.update(one.map((v, i) => Math.max(v, other[i]!)), 1 / 30, 'all', masks)
    for (const { head, raise } of players.people) {
      const who = head.x < 680 ? 0 : 1
      most[who] = Math.max(most[who]!, raise)
    }
  }
  expect(most[0]).toBe(1)
  expect(most[1]).toBeLessThan(0.3)
})

/** The casts of `tests/vision/raise`, `no-raise` and `no-raise-more`, with the hands at the same places: arms go up at 1 s in 0.45 s and stay up until 4 s. */
describe('the casts of the browser tests', () => {
  type Hands = (t: number) => Partial<Drawn>
  const swing = (t: number) => Math.sin(t * 2 * Math.PI * 1.4)
  const REST: [[number, number], [number, number]] = [[-88, 232], [88, 232]]
  const hands = (left: [number, number], right: [number, number], more?: Drawn['more']) => ({ left, right, ...(more && { more }) })
  function play(cast: { x: number; size?: number; y?: number; speed?: number; act: Hands }[]) {
    const players = new Players()
    const masks = emptyMasks()
    const most = cast.map(() => 0)
    const full = cast.map((): number | null => null)
    for (let k = 0; k < 120; k++) {
      const t = k / 30
      const share = Math.min(1, Math.max(0, (t - 1) / 0.45))
      const people = cast.map(({ x, size = 1, y = 230 + 70 * size, speed = 0, act }): Drawn => {
        const now = act(t)
        const mix = (n: 0 | 1, to: [number, number]): [number, number] => [REST[n][0] + (to[0] - REST[n][0]) * share, REST[n][1] + (to[1] - REST[n][1]) * share]
        return { x: x + speed * t, size, y, left: mix(0, now.left!), right: mix(1, now.right!), more: share === 1 ? now.more : [] }
      })
      players.update(shaky(draw(...people), k), 1 / 30, 'all', masks)
      for (const { head, raise } of players.people) {
        const near = people.reduce((best, { x }, n) => (Math.abs(x - head.x) < Math.abs(people[best]!.x - head.x) ? n : best), 0)
        most[near] = Math.max(most[near]!, raise)
        if (raise >= 1) full[near] ??= t - 1
      }
    }
    return { most, full }
  }
  const both: Hands = () => hands([-140, -172], [140, -172])
  const one: Hands = () => hands(REST[0], [118, -186])
  test.each([
    ['handsUp', [{ x: 400, act: both }, { x: 900, act: one }], [1.6, 2.1]],
    ['handsUpFar', [{ x: 400, size: 0.5, act: both }, { x: 900, size: 0.5, act: one }], [1.7, 2.1]],
    ['handsUpSeated', [{ x: 640, size: 1.5, y: 360, act: both }], [1.8]],
    ['handUpSeated', [{ x: 400, size: 1.5, y: 360, act: one }], [2.3]],
  ])('%s starts', (_, cast, limits) => {
    play(cast).full.forEach((full, k) => {
      expect(full).not.toBeNull()
      expect(full).toBeLessThan(limits[k]!)
    })
  })
  /** Sits on the shoulders, legs down the chest. */
  const CHILD: Drawn['more'] = [[0, -302, 0, -297, 37], [0, -224, 0, -152, 36], [-37, -120, -37, 20, 12], [37, -120, 37, 20, 12]]
  const childArms = (t: number): Drawn['more'] => [[-30, -244, -93, -197 + Math.sin(t * 3) * 25, 13], [30, -244, 93, -197 - Math.sin(t * 3) * 25, 13]]
  test.each<[string, Parameters<typeof play>[0]]>([
    ['waving', [{ x: 330, act: (t) => hands(REST[0], [140 + swing(t) * 45, -80]) }, { x: 950, act: (t) => hands(REST[0], [110 + swing(t) * 50, -175]) }]],
    ['wavingBoth', [{ x: 330, act: (t) => hands([-135 + swing(t) * 55, -165], [135 + swing(t) * 55, -165]) }, { x: 950, act: () => hands([-25, -118], [25, -118]) }]],
    ['stretching', [{ x: 330, act: () => hands([-14, -180], [14, -180]) }, { x: 950, act: (t) => hands(REST[0], [30 + swing(t) * 5, -128 + swing(t) * 6]) }]],
    ['phones', [{ x: 330, act: () => hands([-22, -70], [22, -70], [[-30, -73, 30, -73, 25]]) }, { x: 950, act: () => hands([-22, -150], [22, -150], [[-30, -153, 30, -153, 25]]) }]],
    ['child', [
      { x: 330, act: (t) => hands([-48, -20], [48, -20], [...CHILD, ...childArms(t)!]) },
      { x: 950, act: () => hands([-78, 170], [78, 170]) },
    ]],
    ['handsUpWalking', [{ x: 0, speed: 330, size: 0.9, act: both }, { x: 1330, speed: -200, size: 0.6, act: one }]],
    ['cheering', [
      { x: 330, act: (t) => hands([-130, -165 + swing(t) * 30], [130, -165 + swing(t) * 30]) },
      { x: 950, size: 0.7, act: (t) => hands([-130, -165 + swing(t) * 30], [130, -165 + swing(t) * 30]) },
    ]],
  ])('%s does not start', (_, cast) => {
    for (const most of play(cast).most) expect(most).toBeLessThan(0.9)
  })
})

test('an arm that runs together with shoulder and head stays a part of its person', () => {
  const place = PLACES['at a laptop, the hand leaves the picture at the side']!
  const { full, others } = perform(raising(RAISES['beside the face, as a greeting']!), { ...place, web: true }, 2.2)
  expect(others).toBe(0)
  expect(full).not.toBeNull()
})

test('says for each person what is seen and what stops the ring', () => {
  expect(new Players().why()).toEqual(['nobody found'])
  let lines: string[] = []
  perform(OTHERS['folded arms']!, {}, 0.5, 30, (players) => (lines = players.why()))
  expect(lines).toHaveLength(1)
  expect(lines[0]).toMatch(/head found.*ring 0\.00, stopped by: no hand$/)
})

describe('a fist near the camera, as large as a head, with the elbow on the desk', () => {
  // The forearm stands beside the body, wide at the elbow, so fist and arm look like a head with a chest
  const more: Line[] = [[118, -72, 118, -60, 34], [118, -40, 118, 30, 17], [122, 36, 122, 260, 56], [60, 100, 122, 100, 40]]
  const scene: Scene = { size: 2.1, neck: 300, x: 560 }
  const rest = { arm: HANGS, whole: true }
  const show = (up: (k: number) => boolean, pictures: number, also: (k: number) => Line[] = () => []) => {
    const players = new Players()
    const masks = emptyMasks()
    const seen = { full: null as number | null, others: 0 }
    for (let k = 0; k < pictures; k++) {
      players.update(picture([rest, rest], scene, k, [...(up(k) ? more : []), ...also(k)]), 1 / 30, 'all', masks)
      if (players.people.length > 1) seen.others++
      if (players.people.some(({ side, raise }) => side !== null || raise >= 1)) seen.full ??= k
    }
    return seen
  }
  test('fills the ring and is nobody else', () => {
    const { full, others } = show((k) => k >= 30, 90)
    expect(others).toBe(0)
    expect(full).not.toBeNull()
    expect(full).toBeLessThan(30 + 1.6 * 30)
  })
  test('fills the ring beside a chair that is taken for a person every other picture', () => {
    const chair: Line[] = [[-190, 70, -190, 300, 48]]
    const { full } = show((k) => k >= 45, 105, (k) => (k % 2 ? [...chair, [-190, 120, -60, 120, 30]] : chair))
    expect(full).not.toBeNull()
    expect(full).toBeGreaterThan(45)
    expect(full).toBeLessThan(45 + 1.6 * 30)
  })
  test('does nothing while it is down', () => expect(show(() => false, 90)).toEqual({ full: null, others: 0 }))
})
