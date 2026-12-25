import { describe, expect, test } from 'vitest'
import { PairFraming } from './framing'

const STEP = 1 / 30
const player = (x: number, size = 1, y = 226) => ({ x, y, r: 49 * size, confidence: 1 })
type Player = ReturnType<typeof player>
function play(framing: PairFraming, seconds: number, who: Player | ((t: number) => Player)) {
  return Array.from({ length: Math.round(seconds / STEP) }, (_, k) => {
    const now = typeof who === 'function' ? who(k * STEP) : who
    framing.update(now, STEP)
    return { x: framing.across(now.x), y: framing.down(now.y), r: now.r * framing.scale, scale: framing.scale }
  })
}
const steps = (all: { x: number }[]) => Math.max(...all.slice(1).map(({ x }, k) => Math.abs(x - all[k]!.x)))

describe('the framing of a player in a round for two', () => {
  test.each([[0, 330], [0, 240], [0, 440], [1, 950], [1, 850]] as const)('leaves side %i at %i as the camera sees them', (side, x) => {
    const framing = new PairFraming(side)
    for (const now of play(framing, 4, player(x))) expect(now.x).toBeCloseTo(x, 9)
    expect([framing.scale, framing.drop]).toEqual([1, 0])
  })
  test.each([[0, 560, 330], [1, 700, 950], [1, 330, 950]] as const)('side %i at %i glides to %i', (side, x, home) => {
    const all = play(new PairFraming(side), 5, player(x))
    expect(Math.abs(all[0]!.x - x)).toBeLessThan(2)
    expect(steps(all)).toBeLessThan(6)
    expect(Math.abs(all.at(-1)!.x - home)).toBeLessThan(16)
  })
  test('a far and a near player, a tall and a small one get similar sizes, and no head is too high', () => {
    const shown = (size: number, y: number) => play(new PairFraming(0), 6, player(330, size, y)).at(-1)!
    const [far, near, tall, small] = [shown(0.6, 224), shown(1.8, 260), shown(1.1, 110), shown(0.8, 380)]
    expect(near.r / far.r).toBeLessThan(1.7)
    expect((720 - tall.y) / (720 - small.y)).toBeLessThan(1.55)
    for (const { y, scale } of [far, near, small]) {
      expect(y).toBeGreaterThan(160)
      expect(scale).toBeLessThanOrEqual(1.4)
    }
  })
  test('stepping, leaning and a short run are free, and only somebody who stays at an edge is brought back', () => {
    const framing = new PairFraming(0)
    play(framing, 2, player(330))
    for (const { x } of play(framing, 6, (t) => player(330 + 130 * Math.sin(t)))) expect(Math.abs(x - 330)).toBeLessThan(131)
    expect(play(framing, 0.8, player(560)).at(-1)!.x).toBeCloseTo(560, 6)
    play(framing, 0.5, player(330))
    const back = play(framing, 5, player(560))
    expect(back[25]!.x).toBeCloseTo(560, 6)
    // Slower than an arm that the rules count as moving
    expect(steps(back) / STEP).toBeLessThan(200)
    expect(Math.abs(back.at(-1)!.x - 330)).toBeLessThan(16)
  })
  test('the border of the camera picture is not brought into view beside somebody who stands on it', () => {
    for (const side of [0, 1] as const) {
      const framing = new PairFraming(side)
      play(framing, 5, player(side ? 1190 : 90))
      expect(side ? framing.across(1280) - 1280 : -framing.across(0)).toBeGreaterThan(-1)
    }
  })
  test.each([0, 1] as const)('on side %i a head that the camera sees whole does not stay outside the window', (side) => {
    const framing = new PairFraming(side)
    const at = (x: number) => (side ? 1280 - x : x)
    // Further away and so drawn larger, then a step to the border
    play(framing, 6, player(at(380), 0.8))
    expect(framing.scale).toBeGreaterThan(1.1)
    const all = play(framing, 6, player(at(60), 0.8))
    expect(at(all[0]!.x)).toBeLessThan(0)
    expect(at(all.at(-1)!.x)).toBeGreaterThan(all.at(-1)!.r)
    expect(steps(all) / STEP).toBeLessThan(200)
  })
  test('a head that is lost or taken for a hand for a moment changes nothing', () => {
    const framing = new PairFraming(0)
    play(framing, 2, player(330))
    play(framing, 0.5, player(330, 0.45, 60))
    framing.update({ ...player(900), confidence: 0 }, STEP)
    play(framing, 2, player(330))
    expect([framing.scale, framing.across(330)]).toEqual([1, 330])
  })
  test('whoever changes sides glides over', () => {
    const framing = new PairFraming(0)
    play(framing, 3, player(560))
    const before = framing.across(560)
    framing.change(1)
    expect(framing.across(560)).toBeCloseTo(before, 6)
    const all = play(framing, 4, player(560))
    expect(steps(all)).toBeLessThan(45)
    expect(Math.abs(all.at(-1)!.x - 950)).toBeLessThan(16)
  })
})
