import { describe, expect, test } from 'vitest'
import type { Person, VisionFrame } from '../contracts'
import { draw, type Drawn } from '../vision/draw.fixture'
import { emptyMasks } from '../vision/feed'
import { Players } from '../vision/players'
import { ruleAt } from '../wide'
import { StageView } from './stage-view'

const STEP = 1 / 30
/** The app's own way from a picture to the players, then to the stage. */
function booth(stretch = 1) {
  const players = new Players()
  const view = new StageView()
  let masks = emptyMasks()
  let time = 0
  const look = (seconds: number, ...drawn: Drawn[]) => {
    const picture = draw(...drawn)
    let seen!: ReturnType<StageView['see']>
    let raw!: VisionFrame
    for (let k = 0; k < Math.round(seconds / STEP); k++) {
      masks = emptyMasks()
      const present: [boolean, boolean] = [...players.update(picture, STEP, 2, masks)]
      raw = { time: (time += STEP * 1000), status: 'ready', room: 'learned', masks, present, people: [...players.people], hand: null }
      seen = view.see(raw, true, stretch)
    }
    return { ...seen, raw }
  }
  return { look, view }
}
const inside = (frame: VisionFrame, side: 0 | 1, x: number, y: number) => frame.masks[side][Math.floor(y / 8) * 160 + Math.floor(x / 8)]! >= 128
const of = (frame: VisionFrame, side: 0 | 1) => frame.people.find((person) => person.side === side)!
const REACHING: [number, number] = [190, -60]

describe('a round for two', () => {
  test('two in their places are drawn and felt exactly as the camera sees them', () => {
    const { raw, shown, rules } = booth().look(3, { x: 330 }, { x: 950 })
    expect(shown).toBe(raw)
    expect(rules).toBe(raw)
  })
  test('two close together, one near and one far, each get their half and a similar size', () => {
    const { raw, shown } = booth().look(6, { x: 560, size: 1.3 }, { x: 790, size: 0.75 })
    const [left, right] = [of(shown, 0), of(shown, 1)]
    expect(Math.abs(left.head.x - 330)).toBeLessThan(40)
    expect(Math.abs(right.head.x - 950)).toBeLessThan(40)
    expect(of(raw, 0).size / of(raw, 1).size).toBeGreaterThan(1.6)
    expect(left.size / right.size).toBeLessThan(1.35)
  })
  test.each([1, 1.18, 1.25])('a hand is felt where it is drawn, in a window %f times as wide', (stretch) => {
    const { shown, rules, anchors } = booth(stretch).look(6, { x: 560, size: 1.2, right: REACHING }, { x: 1000 })
    const { hands, outline } = of(shown, 0)
    expect(hands[1].confidence).toBeGreaterThan(0.5)
    const feltAt = (x: number) => ruleAt(x + anchors[0] * (stretch - 1), stretch)
    expect(inside(rules, 0, feltAt(hands[1].x), hands[1].y)).toBe(true)
    // The drawn line and the edge that is felt are one
    let far = 0
    for (let i = 0; i < outline.length; i += 2) {
      const [x, y] = [outline[i]!, outline[i + 1]!]
      if (x < 20 || x > 1260 || y < 20 || y > 700) continue
      const near = [-16, 0, 16].flatMap((dx) => [-16, 0, 16].map((dy) => inside(rules, 0, feltAt(x + dx), y + dy)))
      if (new Set(near).size === 1) far++
    }
    expect(far).toBeLessThan(6)
  })
  test('one who comes back after a while gets no jump, and a new game starts from the camera again', () => {
    const { look, view } = booth()
    const before = of(look(5, { x: 560 }, { x: 900 }).shown, 0).head.x
    look(2, { x: 900 })
    expect(Math.abs(of(look(0.5, { x: 560 }, { x: 900 }).shown, 0).head.x - before)).toBeLessThan(20)
    view.reset()
    const { raw, shown } = look(STEP, { x: 560 }, { x: 900 })
    expect(Math.abs(of(shown, 0).head.x - of(raw, 0).head.x)).toBeLessThan(5)
  })
  test('in a wide window two who change sides glide over as well, without a jump', () => {
    const STRETCH = 1.2
    const view = new StageView()
    const masks = emptyMasks()
    const line = new Float32Array(8)
    const someone = (id: number, side: 0 | 1, x: number) => ({ id, side, size: 1, outline: line, gaps: [], head: { x, y: 240, r: 50, confidence: 1 }, shoulders: [], hands: [] }) as unknown as Person
    const before = new Map<number, number>()
    let widest = 0
    for (let k = 0; k < 150; k++) {
      const [first, second] = k < 60 ? ([0, 1] as const) : ([1, 0] as const)
      const people = [someone(1, first, 700), someone(2, second, 580)]
      const { shown, anchors } = view.see({ time: (k + 1) * STEP * 1000, status: 'ready', room: 'learned', masks, present: [true, true], people, hand: null }, true, STRETCH)
      for (const { id, side, head } of shown.people) {
        const x = head.x + anchors[side!] * (STRETCH - 1)
        if (before.has(id)) widest = Math.max(widest, Math.abs(x - before.get(id)!))
        before.set(id, x)
      }
    }
    expect(widest).toBeLessThan(45)
    // As far from the middle as at 16:9
    expect(Math.abs(before.get(1)! - 640 * STRETCH - 310)).toBeLessThan(20)
  })
})
