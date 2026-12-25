/** The home view and what comes with every person: lines, places on the body, sides, and going into a round. */
import { describe, expect, test } from 'vitest'
import { MOST_PEOPLE, OUTLINE_POINTS, type Outline, type Person } from '../contracts'
import { DOWN, HAT, HOOD, UP, draw, shaky, type Drawn } from './draw.fixture'
import { emptyMasks } from './feed'
import type { Mode } from './messages'
import { PEOPLE_LENGTH, packPeople, unpackPeople } from './people'
import { Players } from './players'

const STEP = 1 / 30
interface Look {
  players: Players
  mode: Mode
  masks: ReturnType<typeof emptyMasks>
  present: boolean[]
  /** Shows pictures for some seconds and returns a copy of the people after each. */
  run(seconds: number, picture: Pictures): Person[][]
  show(seconds: number, picture: Pictures): Person[]
}
type Pictures = Float32Array | ((share: number, k: number) => Float32Array)
function view(): Look {
  const players = new Players()
  const masks = emptyMasks()
  const look: Look = {
    players,
    mode: 'all',
    masks,
    present: [false, false],
    run(seconds, picture) {
      const count = Math.round(seconds / STEP)
      return Array.from({ length: count }, (_, k) => {
        look.present = [...players.update(typeof picture === 'function' ? picture((k + 1) / count, k) : picture, STEP, look.mode, masks)]
        return structuredClone(players.people)
      })
    },
    show: (seconds, picture) => look.run(seconds, picture).at(-1)!,
  }
  return look
}
const up = (x: number, more: Partial<Drawn> = {}): Drawn => ({ x, left: UP[0], right: UP[1], ...more })
const area = (line: Outline) => {
  let sum = 0
  for (let i = 0, j = line.length - 2; i < line.length; j = i, i += 2) sum += line[j]! * line[i + 1]! - line[i]! * line[j + 1]!
  return sum / 2
}
/** Farthest any point of the line moved. */
const most = (a: Outline, b: Outline) => {
  let far = 0
  for (let i = 0; i < a.length; i += 2) far = Math.max(far, Math.hypot(a[i]! - b[i]!, a[i + 1]! - b[i + 1]!))
  return far
}
/** Distance to the line between the points. */
const fromLine = (line: Outline, x: number, y: number) => {
  let near = Infinity
  for (let i = 0, j = line.length - 2; i < line.length; j = i, i += 2) {
    const [dx, dy] = [line[i]! - line[j]!, line[i + 1]! - line[j + 1]!]
    const t = Math.min(1, Math.max(0, ((x - line[j]!) * dx + (y - line[j + 1]!) * dy) / (dx * dx + dy * dy || 1)))
    near = Math.min(near, Math.hypot(x - line[j]! - dx * t, y - line[j + 1]! - dy * t))
  }
  return near
}
const nearLine = (line: Outline, x: number, y: number) => {
  let near = Infinity
  for (let i = 0; i < line.length; i += 2) near = Math.min(near, Math.hypot(line[i]! - x, line[i + 1]! - y))
  return near
}

describe('the outline', () => {
  test('is closed, clockwise and even, starts below, and passes left hand, head, right hand', () => {
    const [person] = view().show(0.3, draw(up(500)))
    const { outline } = person!
    expect(outline).toHaveLength(OUTLINE_POINTS * 2)
    expect(area(outline)).toBeGreaterThan(50_000)
    const steps = Array.from({ length: OUTLINE_POINTS }, (_, k) => {
      const n = (k + 1) % OUTLINE_POINTS
      return Math.hypot(outline[k * 2]! - outline[n * 2]!, outline[k * 2 + 1]! - outline[n * 2 + 1]!)
    })
    expect(Math.max(...steps)).toBeLessThan((steps.reduce((a, b) => a + b, 0) / OUTLINE_POINTS) * 1.35)
    const nearest = (x: number, y: number) => {
      let [best, at] = [Infinity, 0]
      for (let k = 0; k < OUTLINE_POINTS; k++) {
        const far = Math.hypot(outline[k * 2]! - x, outline[k * 2 + 1]! - y)
        if (far < best) [best, at] = [far, k]
      }
      return at
    }
    expect(outline[1]).toBeGreaterThan(690)
    const order = [nearest(365, 90), nearest(500, 170), nearest(635, 90)]
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })
  test('follows the drawn edge closely, also around a hand', () => {
    const [person] = view().show(0.3, draw(up(500)))
    // Top of the head, tip of the left hand, side of the torso
    for (const [x, y] of [[500, 170], [365, 89], [424, 440]] as const) expect(nearLine(person!.outline, x, y)).toBeLessThan(11)
  })
  test('leaves the picture instead of running along its edge', () => {
    const { outline } = view().show(0.3, draw({ x: 500 }))[0]!
    let along = 0
    for (let i = 1; i < outline.length; i += 2) if (outline[i]! > 706 && outline[i]! < 720) along++
    expect(along).toBeLessThan(8)
    expect(Math.max(...outline.filter((_, i) => i % 2))).toBeGreaterThan(722)
  })
  test('is steady while someone stands still and the edges flicker', () => {
    const still = draw(up(500))
    const frames = view().run(2, (_, k) => shaky(still, k))
    const pairs = frames.slice(15).map((frame, k) => [frame[0]!.outline, frames[k + 14]![0]!.outline] as const)
    // The points along the line, and the line itself
    expect(Math.max(...pairs.map(([a, b]) => most(a, b)))).toBeLessThan(8)
    const off = ([a, b]: (typeof pairs)[number]) => Math.max(...Array.from({ length: OUTLINE_POINTS }, (_, k) => fromLine(b, a[k * 2]!, a[k * 2 + 1]!)))
    expect(Math.max(...pairs.map(off))).toBeLessThan(4)
  })
  test('keeps up with a fast arm in the same picture', () => {
    const { show } = view()
    show(1, draw({ x: 500 }))
    const [person] = show(STEP, draw(up(500)))
    expect(nearLine(person!.outline, 365, 89)).toBeLessThan(12)
    expect(nearLine(person!.outline, 385, 520)).toBeGreaterThan(20)
  })
  test('gives the space inside a bent arm as a gap', () => {
    const wide = draw({ x: 500 })
    // An arm bent to the hip: a ring beside the torso
    for (let y = 40; y < 66; y++) for (let x = 38; x < 53; x++) {
      const far = Math.abs(Math.hypot((x - 52) / 12, (y - 53) / 11) - 1) * 11
      if (far < 2.4) wide[y * 160 + x] = 1
      else if (x < 50 && Math.hypot((x - 52) / 12, (y - 53) / 11) < 1) wide[y * 160 + x] = 0
    }
    const [person] = view().show(0.3, wide)
    expect(person!.gaps).toHaveLength(1)
    expect(area(person!.gaps[0]!)).toBeLessThan(-1000)
    expect(view().show(0.3, draw({ x: 500 }))[0]!.gaps).toHaveLength(0)
  })
})

describe('places on the body', () => {
  test.each([1, 0.7, 0.5])('head and raised hands of someone of size %f', (size) => {
    const [person] = view().show(0.5, draw(up(640, { size })))
    const neck = 230 + 70 * size
    expect(Math.hypot(person!.head.x - 640, person!.head.y - (neck - 82 * size))).toBeLessThan(12)
    expect(person!.head.r / (48 * size)).toBeGreaterThan(0.75)
    expect(person!.head.r / (48 * size)).toBeLessThan(1.3)
    expect(person!.size).toBeGreaterThan(size * 0.75)
    expect(person!.size).toBeLessThan(size * 1.25)
    person!.hands.forEach((hand, side) => {
      const [hx, hy] = UP[side as 0 | 1]
      expect(hand.confidence).toBeGreaterThan(0.5)
      expect(Math.hypot(hand.x - 640 - hx * size, hand.y - neck - hy * size)).toBeLessThan(24)
    })
  })
  test('shoulders are beside and below the head, never surer than 0.7', () => {
    const [person] = view().show(0.5, draw({ x: 640 }))
    const [left, right] = person!.shoulders
    expect(left.x).toBeLessThan(600)
    expect(right.x).toBeGreaterThan(680)
    expect(Math.abs(left.y - 330)).toBeLessThan(30)
    expect(left.confidence).toBeLessThanOrEqual(0.7)
  })
  test('a hand in front of the body is not found', () => {
    const [person] = view().show(0.5, draw({ x: 640, left: [-20, 120], right: [20, 120] }))
    expect(person!.hands.map((hand) => hand.confidence)).toEqual([0, 0])
  })
  test('the head survives hands that cover it', () => {
    const { show } = view()
    show(0.5, draw({ x: 640 }))
    const [person] = show(1, draw({ x: 640, left: [-20, -130], right: [20, -130] }))
    expect(Math.hypot(person!.head.x - 640, person!.head.y - 218)).toBeLessThan(40)
  })
})

describe('everyone in view', () => {
  test('four people of different sizes each get their own line and keep their id', () => {
    const four = [{ x: 180 }, { x: 520, size: 0.7 }, { x: 820, size: 0.5 }, { x: 1100, size: 0.35 }]
    const { run } = view()
    const frames = run(1, (_, k) => shaky(draw(...four), k))
    // Well within a third of a second
    expect(frames[5]).toHaveLength(4)
    for (const frame of frames.slice(5)) expect(frame.map(({ id }) => id).sort()).toEqual(frames[5]!.map(({ id }) => id).sort())
    // Those further away come first
    expect(frames.at(-1)!.map(({ head }) => Math.round(head.x / 10))).toEqual([110, 82, 52, 18])
    expect(frames.at(-1)!.every(({ side }) => side === null)).toBe(true)
  })
  test('never more than four', () => {
    const people = view().show(0.5, draw(...[100, 350, 600, 850, 1100].map((x) => ({ x, size: 0.5 }))))
    expect(people).toHaveLength(MOST_PEOPLE)
  })
  test('someone who steps up when four others are in view gets a place, and nobody blinks for it', () => {
    const { show, run } = view()
    const crowd = [150, 450, 850, 1150].map((x) => ({ x, size: 0.4 }))
    const before = show(1, draw(...crowd)).map(({ id }) => id)
    const frames = run(1, draw(...crowd, up(640)))
    const player = frames.at(-1)!.at(-1)!
    expect(player).toMatchObject({ side: 0, raise: 1 })
    expect(Math.abs(player.head.x - 640)).toBeLessThan(12)
    const kept = frames.map((frame) => frame.map(({ id }) => id).filter((id) => before.includes(id)).join())
    expect(new Set(kept.slice(8)).size).toBe(1)
    expect(kept.at(-1)!.split(',')).toHaveLength(3)
  })
  test('someone of the same size as the others waits for a place', () => {
    const { show } = view()
    const crowd = [150, 400, 900, 1150].map((x) => ({ x, size: 0.6 }))
    const before = show(1, draw(...crowd)).map(({ id }) => id).sort()
    expect(show(1, draw(...crowd, { x: 650, size: 0.7 })).map(({ id }) => id).sort()).toEqual(before)
  })
  test.each([230, 200, 180])('friends who come in side by side, %i apart, are two people', (gap) => {
    const people = view().show(0.5, draw({ x: 640 - gap / 2 }, { x: 640 + gap / 2 }))
    expect(people.map(({ head }) => head.x).sort((a, b) => a - b).map((x, k) => Math.abs(x - 640 - (k - 0.5) * gap) < 14)).toEqual([true, true])
  })
  test('friends who meet, stand close and part again keep who they are', () => {
    const { show, run } = view()
    const at = (far: number) => draw({ x: 640 - far, size: 0.9 }, { x: 640 + far, size: 0.9 })
    const ids = (people: Person[]) => people.sort((a, b) => a.head.x - b.head.x).map(({ id }) => id)
    const before = ids(show(0.5, at(340)))
    run(1, (t) => at(340 - 255 * t))
    run(2, (_, k) => shaky(at(85), k))
    run(1, (t) => at(85 + 255 * t))
    expect(ids(show(0.3, at(340)))).toEqual(before)
  })
  test('one picture with something large that is nobody does not make a person somebody else', () => {
    const { show } = view()
    const people = draw({ x: 380 }, { x: 900 })
    const before = show(1, people).map(({ id }) => id).sort()
    show(STEP, draw({ x: 380 }, { x: 900 }, { x: 690, size: 1.2 }))
    expect(show(1, people).map(({ id }) => id).sort()).toEqual(before)
  })
  test('two people who walk past each other keep who they are', () => {
    const frames = view().run(3, (t) => draw({ x: 200 + 880 * t, size: 0.6 }, { x: 1080 - 880 * t, size: 0.6 }))
    const at = (people: Person[], x: number) => people.reduce((a, b) => (Math.abs(a.head.x - x) < Math.abs(b.head.x - x) ? a : b)).id
    const [first, last] = [frames[3]!, frames.at(-1)!]
    expect(last).toHaveLength(2)
    expect([at(last, 1080), at(last, 200)]).toEqual([at(first, 200), at(first, 1080)])
  })
  test('someone small behind a large person comes out as the same one', () => {
    const frames = view().run(3, (t) => draw({ x: 640 }, { x: 250 + 780 * t, size: 0.45 }))
    const small = (people: Person[]) => people.find((person) => person.size < 0.7)!.id
    expect(small(frames.at(-1)!)).toBe(small(frames[5]!))
  })
  test('someone who left is gone soon, and a new person gets a new id', () => {
    const { show, run } = view()
    const [first] = show(0.5, draw({ x: 640 }))
    const empty = run(1, new Float32Array(14400))
    expect(empty[10]).toHaveLength(0)
    expect(show(0.5, draw({ x: 640 }))[0]!.id).not.toBe(first!.id)
  })
})

describe('hands up', () => {
  test('fills for the one who does it, and gives the side they stand on', () => {
    const look = view()
    look.show(0.5, draw({ x: 400 }, { x: 900 }))
    const half = look.show(0.35, draw({ x: 400 }, up(900)))
    const by = (people: Person[], x: number) => people.find(({ head }) => Math.abs(head.x - x) < 60)!
    expect(by(half, 900).raise).toBeGreaterThan(0.3)
    expect(by(half, 900)).toMatchObject({ raising: 'both', side: null })
    expect(by(half, 400).raise).toBe(0)
    const done = look.show(0.5, draw({ x: 400 }, up(900)))
    expect([by(done, 900).side, by(done, 400).side]).toEqual([1, null])
    expect(look.present).toEqual([false, true])
    expect(look.masks.map((mask) => mask.some((v) => v > 127))).toEqual([false, true])
  })
  test('whoever gets a side has a full gesture in the same picture, also when the hands come down right then', () => {
    for (let late = -2; late <= 6; late++) {
      const look = view()
      look.show(0.5, draw({ x: 400 }))
      const frames = [...look.run(0.6 + late * STEP, draw(up(400))), ...look.run(1, draw({ x: 400 }))]
      const given = frames.find(([person]) => person!.side !== null)
      if (given) expect(given[0]!.raise).toBe(1)
      else expect(Math.max(...frames.map(([person]) => person!.raise))).toBeLessThan(1)
    }
  })
  test('one hand works too, only slower', () => {
    const look = view()
    const one = draw({ x: 400, right: UP[1] })
    expect(look.show(0.9, one)[0]).toMatchObject({ side: null, raising: 'one' })
    expect(look.show(0.5, one)[0]).toMatchObject({ side: 0, raise: 1 })
  })
  test.each([['a wide hat', HAT], ['a hood', HOOD]])('works with %s, with both hands and with one', (_, more) => {
    expect(view().show(0.9, draw(up(640, { more })))[0]!.raise).toBe(1)
    const [person] = view().show(1.6, draw({ x: 640, right: UP[1], more }))
    expect(person!.raise).toBe(1)
    expect(Math.abs(person!.head.x - 640)).toBeLessThan(15)
  })
  test('one hand up counts, not the bag on the same side', () => {
    const bag: Drawn['more'] = [[100, 150, 160, 150, 34]]
    expect(view().show(1.6, draw({ x: 640, right: UP[1], more: bag }))[0]!.raise).toBe(1)
  })
  test.each([200, 180])('fills for one of two friends side by side, %i apart, and only for that one', (gap) => {
    for (const right of [UP[1], DOWN[1]]) {
      const look = view()
      const people = [{ x: 640 - gap / 2 }, { x: 640 + gap / 2 }]
      look.show(0.5, draw(...people))
      const after = look.show(1.8, draw({ x: 640 - gap / 2, left: UP[0], right }, people[1]!)).sort((a, b) => a.head.x - b.head.x)
      expect(after.map(({ raise }) => raise)).toEqual([1, 0])
    }
  })
  test.each([
    ['both hands', UP[0]],
    ['one hand', DOWN[0]],
  ])('%s raised in front of people further back count for the one in front', (_, left) => {
    const look = view()
    const behind = [{ x: 510, size: 0.6 }, { x: 775, size: 0.6 }]
    look.show(0.7, draw(...behind, { x: 640 }))
    const people = look.show(2, draw(...behind, { x: 640, left, right: UP[1] }))
    const player = people.find(({ head, size }) => size > 0.8 && Math.abs(head.x - 640) < 30)
    expect(player).toMatchObject({ raise: 1, side: 0 })
    expect(people.filter(({ raise, side }) => raise > 0.5 || side !== null)).toHaveLength(1)
  })
  test('hands that leave the picture at the top count, as with someone sitting close', () => {
    const [person] = view().show(1, draw(up(640, { size: 1.5, y: 270 })))
    expect(person!.raise).toBe(1)
    expect(person!.hands[0].confidence).toBeLessThan(0.5)
  })
  test('one hand of somebody whose head is cut off at the top counts, also when head and arm run together there', () => {
    const tall = (right: [number, number]) => draw({ x: 400, size: 1.25, y: 130, right })
    const { show } = view()
    expect(show(1, tall(DOWN[1]))[0]!.raise).toBe(0)
    const up = tall([118, -186])
    // The model fills the gap between them
    for (let i = 0; i < 160 * 20; i++) if (i % 160 >= 45 && i % 160 <= 66) up[i] = Math.max(up[i]!, up[Math.floor(i / 160) * 160 + 66]!, 0.9)
    const person = show(1.4, up)[0]!
    expect(person.raise).toBe(1)
    expect(person.size).toBeLessThan(1.5)
    expect(show(1, tall(DOWN[1]))[0]!.raise).toBe(0)
  })
  test('a hat at the top of the picture is no raised hand', () => {
    const { show, run } = view()
    show(0.5, draw({ x: 640, size: 1.25, y: 170 }))
    expect(Math.max(...run(2, draw({ x: 640, size: 1.25, y: 170, more: HAT })).flatMap((people) => people.map(({ raise }) => raise)))).toBe(0)
  })
  test('somebody who comes very near, so that the head fills the top of the picture, raises no hand', () => {
    for (const seconds of [0.1, 0.7]) for (const y of [90, 210]) for (const aside of [-150, 150]) for (const size of [1.6, 2]) {
      const { show, run } = view()
      show(0.5, draw({ x: 640 }))
      const frames = [...run(seconds, (t) => draw({ x: 640 + aside * t, size: 1 + (size - 1) * t, y: 300 + (y - 300) * t })), ...run(0.6, draw({ x: 640 + aside, size, y }))]
      expect(Math.max(...frames.flatMap((people) => people.map(({ raise }) => raise))), [seconds, y, aside, size].join()).toBeLessThan(0.1)
    }
  })
  test('somebody on the shoulders with their hands up does not count for the one below', () => {
    const { show } = view()
    show(0.5, draw({ x: 640, y: 420 }))
    const frames = show(1.5, draw({ x: 640, y: 420 }, up(640, { size: 0.55, y: 260 })))
    expect(Math.max(...frames.map(({ raise }) => raise))).toBe(0)
  })
  test('two on the same half are put in order', () => {
    const { show } = view()
    show(1, draw(up(560), { x: 200 }))
    const people = show(1, draw({ x: 560 }, up(200)))
    expect(people.map(({ head, side }) => [Math.round(head.x / 100), side]).sort()).toEqual([[2, 0], [6, 1]])
  })
})

describe('from the home view into a round', () => {
  test('two players keep id, line and side, and others are left out', () => {
    const look = view()
    const scene = draw(up(300), up(950), { x: 640, size: 0.5 })
    const before = look.show(1, scene)
    look.mode = 2
    const after = look.show(STEP, scene)
    expect(look.present).toEqual([true, true])
    expect(after).toHaveLength(2)
    for (const person of after) {
      const same = before.find(({ id }) => id === person.id)!
      expect(person.side).toBe(same.side)
      expect(most(person.outline, same.outline)).toBeLessThan(1)
      expect(person.raise).toBe(0)
    }
  })
  test.each([[400, 0, 330], [900, 1, 950]] as const)('one player at %i keeps side %i and glides to %i', (x, side, home) => {
    const look = view()
    const scene = draw(up(x))
    const [before] = look.show(1, scene)
    look.mode = 1
    const frames = look.run(4, (_, k) => (k < 20 ? scene : draw({ x })))
    expect(frames[0]![0]).toMatchObject({ id: before!.id, side })
    let last = before!.head.x
    for (const [person] of frames) {
      expect(Math.abs(person!.head.x - last)).toBeLessThan(16)
      last = person!.head.x
    }
    expect(Math.abs(last - home)).toBeLessThan(20)
    expect(look.present).toEqual([side === 0, side === 1])
    // The line and the mask are the same body
    let sum = 0
    let count = 0
    look.masks[side].forEach((v, i) => v > 127 && ([sum, count] = [sum + (i % 160) * 8 + 4, count + 1]))
    expect(Math.abs(sum / count - last)).toBeLessThan(12)
  })
  test('a passerby does not join the single player', () => {
    const look = view()
    look.show(1, draw(up(400), { x: 1000 }))
    look.mode = 1
    expect(look.show(1, draw({ x: 400 }, { x: 1000 }))).toHaveLength(1)
    expect(look.masks[1].some((v) => v > 0)).toBe(false)
  })
  test('back home the same people are free again, and hands still up do not start another round', () => {
    const look = view()
    const scene = draw(up(300), up(950))
    const before = look.show(1, scene)
    look.mode = 2
    look.show(1, scene)
    look.mode = 'all'
    const after = look.show(2, scene)
    expect(after.map(({ id }) => id).sort()).toEqual(before.map(({ id }) => id).sort())
    expect(after.map(({ side, raise }) => [side, raise])).toEqual([[null, 0], [null, 0]])
    look.show(0.5, draw({ x: 300 }, { x: 950 }))
    expect(look.show(1, scene).map(({ side }) => side).sort()).toEqual([0, 1])
  })
  test('a passerby does not become the second player: the round is for the one who raised a hand', () => {
    const look = view()
    const [chosen] = look.show(1, draw(up(700), { x: 300, size: 0.8 })).filter(({ side }) => side !== null)
    look.mode = 2
    const frames = look.run(2, draw({ x: 700 }, { x: 300, size: 0.8 }))
    for (const frame of frames) expect(frame.map(({ id, side }) => [id, side])).toEqual([[chosen!.id, 1]])
    expect(look.present).toEqual([false, true])
    // Someone who was out of view for a while may come back
    look.run(2, new Float32Array(14400))
    look.run(1, draw({ x: 700 }))
    expect(look.present).toEqual([false, true])
  })
  test.each([[400, 0], [900, 1]] as const)('after a break the one player at %i has side %i again, also with a new worker', (x, side) => {
    for (const next of [(look: Look) => look, view]) {
      const first = view()
      first.show(1, draw(up(x)))
      first.mode = 1
      first.show(1, draw({ x }))
      const look = next(first)
      look.mode = 1
      look.players.goOn(1, side)
      expect(look.show(1, draw({ x }, { x: 1300 - x, size: 0.9 }))).toMatchObject([{ side }])
      expect(look.present).toEqual([side === 0, side === 1])
    }
  })
  test('after a break the one of two who is left has their side again, wherever they stand', () => {
    const look = view()
    look.mode = 2
    look.players.goOn(2, 1)
    look.show(1, draw({ x: 500 }))
    expect(look.present).toEqual([false, true])
    look.show(1, draw({ x: 500 }, { x: 200 }))
    expect(look.present).toEqual([true, true])
  })
  test.each([1, 0.9])('whoever stood behind the only player, at size %f, does not take over when that one leaves, but the player can come back', (size) => {
    const look = view()
    look.show(1, draw(up(400), { x: 850, size }))
    look.mode = 1
    look.show(2, draw({ x: 400 }, { x: 850, size }))
    expect(look.show(5, (t) => draw({ x: 850 - 60 * t, size }))).toEqual([])
    expect(look.present).toEqual([false, false])
    look.show(1, draw({ x: 400 }, { x: 790, size }))
    expect(look.present).toEqual([true, false])
  })
  test('somebody much smaller who walks by does not get the side of one who left, but the player does', () => {
    const look = view()
    look.show(1, draw(up(330), up(950)))
    look.mode = 2
    look.show(1, draw({ x: 330 }, { x: 950 }))
    look.show(1.5, draw({ x: 950 }))
    look.show(3, (t) => draw({ x: 950 }, { x: 100 + 400 * t, size: 0.65 }))
    expect(look.present).toEqual([false, true])
    look.show(1, draw({ x: 950 }, { x: 330 }))
    expect(look.present).toEqual([true, true])
  })
  test('whoever cheered at the strip is no player when the game asks, and the next hand gets a side', () => {
    const look = view()
    look.show(0.5, draw({ x: 330 }, { x: 950 }))
    look.show(1.5, draw(up(330), up(950)))
    expect(look.present).toEqual([true, true])
    look.players.free()
    // Hands that are still up do not count again
    expect(look.show(1, draw(up(330), up(950))).map(({ side, raise }) => [side, raise])).toEqual([[null, 0], [null, 0]])
    expect(look.present).toEqual([false, false])
    look.show(0.5, draw({ x: 330 }, { x: 950 }))
    look.show(1.5, draw({ x: 150 }, { x: 640 }, { x: 1130 }))
    look.show(1, draw({ x: 150 }, up(640), { x: 1130 }))
    expect([...look.present].sort()).toEqual([false, true])
  })
  test('after a break while others may still join, whoever was chosen has their side again at once, also with a new worker, and the next one gets the other', () => {
    for (const next of [(look: Look) => look, view]) {
      const first = view()
      first.show(1, draw(up(400), { x: 900 }))
      const look = next(first)
      look.players.goOn('all', 0, [400, null])
      look.show(STEP, draw({ x: 430 }, { x: 900 }))
      expect(look.present).toEqual([true, false])
      look.show(1, draw({ x: 430 }, up(900)))
      expect(look.present).toEqual([true, true])
      const sides = look.players.people.map(({ head, side }) => [Math.round(head.x / 100), side]).sort()
      expect(sides).toEqual([[4, 0], [9, 1]])
    }
  })
  test('after a break both who were chosen have their sides again, and somebody beside them has none', () => {
    const look = view()
    look.players.goOn('all', null, [400, 1100])
    const people = look.show(1, draw({ x: 100, size: 0.8 }, { x: 400 }, { x: 1100 }))
    expect(people.map(({ head, side }) => [Math.round(head.x / 100), side]).sort((a, b) => a[0]! - b[0]!)).toEqual([[1, null], [4, 0], [11, 1]])
  })
  test('after a break nobody else gets the side of one who left, and a new hand does', () => {
    const look = view()
    look.players.goOn('all', 0, [300, null])
    look.show(1, draw({ x: 600 }))
    expect(look.present).toEqual([false, false])
    look.show(1, draw(up(600)))
    expect(look.present).toEqual([true, false])
    look.show(1, draw({ x: 600 }, { x: 300 }))
    expect(look.players.people.map(({ side }) => side).sort()).toEqual([0, null])
  })
  test('after a break somebody who walks to the place of one who left is no player', () => {
    const look = view()
    look.players.goOn('all', 0, [400, null])
    look.show(2, new Float32Array(14400))
    look.show(2, (t) => draw({ x: 1400 - 1000 * Math.min(1, t * 1.2) }))
    look.show(1, draw({ x: 400 }))
    expect(look.present).toEqual([false, false])
    look.show(1.5, draw(up(400)))
    expect(look.present).toEqual([true, false])
  })
  test('sides that were taken back do not return after a break', () => {
    const look = view()
    look.players.goOn('all', 0, [400, null])
    look.players.free()
    look.show(1, draw({ x: 400 }))
    expect(look.present).toEqual([false, false])
  })
  test('without anybody chosen a round starts from scratch', () => {
    const look = view()
    look.show(1, draw({ x: 300 }))
    look.mode = 2
    look.show(1, draw({ x: 300, left: DOWN[0] }))
    expect(look.present).toEqual([true, false])
  })
})

test('people survive the way through the buffer', () => {
  const people = view().show(1, draw(up(400), { x: 900, size: 0.5 }))
  const buffer = new Float32Array(PEOPLE_LENGTH)
  packPeople(people, buffer)
  // The buffer holds single precision numbers
  const single = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' ? Math.fround(v) : v)))
  expect(single(unpackPeople(buffer))).toEqual(single(people))
})
