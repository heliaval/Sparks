/** The drawn line: still while the camera's edge trembles, but never behind somebody who moves. What is compared with is the line of the same picture without a memory. */
import { describe, expect, test } from 'vitest'
import type { Outline } from '../contracts'
import { DOWN, draw, shaky, type Drawn } from './draw.fixture'
import { emptyMasks } from './feed'
import { Players } from './players'

const STEP = 1 / 30
const X = 420
type Hand = [number, number]
const OUT: Hand = [230, 20]
const HIGH: Hand = [135, -190]
/** In front of the body, where no arm is seen. */
const FRONT: Hand = [20, 120]
const between = (a: Hand, b: Hand, share: number): Hand => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]

function camera() {
  const players = new Players()
  const masks = emptyMasks()
  return (picture: Float32Array): Outline => {
    players.update(picture, STEP, 2, masks)
    return players.people[0]?.outline ?? new Float32Array(2)
  }
}
/** The line of a picture that somebody holds still from the start. */
function exact(person: Drawn): Outline {
  const see = camera()
  for (let k = 0; k < 2; k++) see(draw(person))
  return see(draw(person))
}
/** How far the first line is from the second at most, in stage pixels. */
function apart(a: Outline, b: Outline): number {
  let most = 0
  for (let k = 0; k < a.length; k += 2) {
    let near = Infinity
    for (let i = 0, j = b.length - 2; i < b.length; j = i, i += 2) {
      const [dx, dy] = [b[i]! - b[j]!, b[i + 1]! - b[j + 1]!]
      const t = Math.min(1, Math.max(0, ((a[k]! - b[j]!) * dx + (a[k + 1]! - b[j + 1]!) * dy) / (dx * dx + dy * dy || 1)))
      near = Math.min(near, Math.hypot(a[k]! - b[j]! - dx * t, a[k + 1]! - b[j + 1]! - dy * t))
    }
    most = Math.max(most, near)
  }
  return most
}
const both = (line: Outline, right: Outline) => Math.max(apart(line, right), apart(right, line))
/** The middle of the hand of an arm that is out: of all points far from the shoulder. */
function hand(line: Outline): Hand {
  let [x, y, count] = [0, 0, 0]
  for (let i = 0; i < line.length; i += 2) {
    if (Math.hypot(line[i]! - X - 58, line[i + 1]! - 332) < 130 || line[i]! < X + 70 || line[i + 1]! > 440) continue
    x += line[i]!
    y += line[i + 1]!
    count++
  }
  return [x / count, y / count]
}
/** Where the body ends to the left and to the right. */
function ends(line: Outline): Hand {
  const xs = line.filter((_, i) => i % 2 === 0)
  return [Math.min(...xs), Math.max(...xs)]
}
/** Shows somebody at rest for a second, then one picture after the other. How far each drawn line is from the exact one. */
function errors(rest: Drawn, pictures: readonly Drawn[], far: (line: Outline, right: Outline) => number, shown: (picture: Float32Array, k: number) => Float32Array = (picture) => picture): number[] {
  const see = camera()
  for (let k = 0; k < 30; k++) see(shown(draw(rest), k))
  return pictures.map((person, k) => far(see(shown(draw(person), 30 + k)), exact(person)))
}
const arm = (right: Hand): Drawn => ({ x: X, right })
const steps = (count: number, person: (share: number) => Drawn) => Array.from({ length: count }, (_, k) => person((k + 1) / count))

describe('the drawn line', () => {
  test.each([4, 6, 10])('is not behind a swing of %i pictures', (count) => {
    const behind = (line: Outline, right: Outline) => Math.hypot(hand(line)[0] - hand(right)[0], hand(line)[1] - hand(right)[1])
    const all = errors(arm(HIGH), steps(count, (share) => arm(between(HIGH, OUT, share))), behind)
    // A swing covers 23 px or more in each picture
    expect(Math.max(...all)).toBeLessThan(5)
  })
  test.each([[30, 12], [60, 12], [120, 12], [240, 12]])('of somebody who drifts by %i px a second is at most %i px behind', (speed, most) => {
    const behind = (line: Outline, right: Outline) => Math.max(...[0, 1].map((k) => Math.abs(ends(line)[k]! - ends(right)[k]!)))
    const all = errors({ x: X }, steps(45, (share) => ({ x: X + speed * 1.5 * share })), behind)
    expect(Math.max(...all)).toBeLessThan(most)
  })
  test.each([80, 120, 200, 300])('of somebody who walks by %i px a second moves evenly, without stops and jumps', (speed) => {
    const see = camera()
    for (let k = 0; k < 30; k++) see(draw({ x: X }))
    const right = Array.from({ length: 36 }, (_, k) => ends(see(draw({ x: X + (speed / 30) * k })))[1])
    // The first pictures are the start of the walk
    const steps = right.slice(1).map((x, k) => x - right[k]!).slice(4)
    expect(Math.min(...steps)).toBeGreaterThan((speed / 30) * 0.5)
    expect(Math.max(...steps)).toBeLessThan((speed / 30) * 1.5)
  })
  // Hidden in front of the body it looks like a lost arm. Once it comes out on the other side the line may not show it twice.
  test.each([
    [[190, 130], [-150, 60]],
    [[150, 190], [-150, 60]],
    [[-150, 60], [100, 220]],
  ] as Hand[][])('leaves no arm behind that swings across the body in 2 pictures, from %j to %j', (side, across) => {
    const all = errors(arm(side!), [...steps(2, (share) => arm(between(side!, across!, share))), ...steps(4, () => arm(across!))], apart)
    expect(Math.max(...all.slice(1))).toBeLessThan(8)
  })
  test.each([1, 2, 3])('keeps an arm that is lost for %i pictures', (count) => {
    const see = camera()
    for (let k = 0; k < 30; k++) see(draw(arm(OUT)))
    const right = exact(arm(OUT))
    for (let k = 0; k < count + 5; k++) expect(apart(right, see(draw(arm(k < count ? FRONT : OUT))))).toBeLessThan(4)
  })
  test('lets an arm go that stays away', () => {
    const away = errors(arm(OUT), steps(6, () => arm(FRONT)), both)
    expect(away[2]).toBeGreaterThan(40)
    expect(Math.max(...away.slice(3))).toBeLessThan(8)
  })
  test.each([
    ['down', DOWN[1], 2],
    ['down', DOWN[1], 4],
    ['down', DOWN[1], 7],
    ['to the body', FRONT, 3],
    ['to the body', FRONT, 5],
  ] as const)('leaves nothing behind when an arm goes %s, to %j in %i pictures', (_, to, count) => {
    const all = errors(arm(HIGH), [...steps(count, (share) => arm(between(HIGH, [...to], share))), ...steps(5, () => arm([...to]))], apart, (picture, k) => shaky(picture, k))
    // At most one picture may show the arm where it just was
    expect(all.filter((far) => far > 16).length).toBeLessThanOrEqual(1)
  })
})
