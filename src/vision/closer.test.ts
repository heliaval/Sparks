import { describe, expect, test } from 'vitest'
import { GRID } from '../contracts'
import { Closer } from './closer'
import { Backdrop, finish } from './room'
import { UP, draw } from './draw.fixture'
import { emptyMasks } from './feed'
import { Players } from './players'

const N = GRID.length
const STEP = 1 / 30
const plain = (v: number) => new Uint8ClampedArray(N * 4).fill(v)
const people = (body: Float32Array) => {
  const players = new Players()
  for (let k = 0; k < 3; k++) players.update(body, STEP, 'all', emptyMasks())
  return players.people
}

describe('a closer look', () => {
  test('goes over the whole width at the height of heads when nobody is there', () => {
    const closer = new Closer()
    const parts = Array.from({ length: 3 }, () => closer.next([])).sort((a, b) => a.x - b.x)
    expect(parts[0]!.x).toBe(0)
    for (let k = 1; k < 3; k++) expect(parts[k]!.x).toBeLessThan(parts[k - 1]!.x + parts[k - 1]!.width)
    expect(parts[2]!.x + parts[2]!.width).toBeCloseTo(1)
  })
  test('goes every second time to whoever has a hand up, with room for the hands', () => {
    const closer = new Closer()
    const list = people(draw({ x: 300 }, { x: 900, left: UP[0], right: UP[1] }))
    const parts = Array.from({ length: 6 }, () => closer.next(list))
    const on = parts.filter(({ x, y, width }) => x * 1280 < 740 && (x + width) * 1280 > 1060 && y * 720 < 90)
    expect(on.length).toBeGreaterThanOrEqual(3)
    for (const { x, y, width, height } of parts) expect(Math.min(x, y, 1 - x - width, 1 - y - height)).toBeGreaterThanOrEqual(-1e-9)
  })
  test('is used again only where the picture is the same, not where it looks like the empty room, and not for long', () => {
    const closer = new Closer()
    const part = { x: 0, y: 0, width: 0.5, height: 1 }
    const look = (pixels: Uint8ClampedArray, seconds: number, different: Float32Array | null = null) => {
      const body = new Float32Array(N)
      closer.addTo(body, pixels, seconds, different)
      return [body[45 * 160 + 40], body[45 * 160 + 120]]
    }
    closer.keep(plain(255), plain(100), part)
    expect(look(plain(105), STEP)).toEqual([1, 0])
    expect(look(plain(140), STEP)).toEqual([0, 0])
    expect(look(plain(100), STEP, new Float32Array(N))).toEqual([0, 0])
    expect(look(plain(100), 0.6)).toEqual([0, 0])
    closer.keep(plain(255), plain(100), { ...part, far: true })
    expect(look(plain(140), STEP)).toEqual([1, 0])
    expect(look(plain(140), 0.2)).toEqual([0, 0])
  })
})

describe('finishing a body with the empty room', () => {
  const whole = draw({ x: 640, left: UP[0], right: UP[1] })
  const lost = whole.map((v, i) => (Math.floor(i / 160) < 20 && Math.abs((i % 160) - 80) > 9 ? 0 : v))
  const hand = 14 * 160 + 63
  test('brings back lost forearms', () => {
    const body = lost.slice()
    finish(body, whole, people(lost))
    expect([lost[hand], body[hand]]).toEqual([0, 1])
  })
  test('does nothing when everything around differs, as with a crowd behind', () => {
    const body = lost.slice()
    finish(body, new Float32Array(N).fill(1), people(lost))
    expect(body).toEqual(lost)
  })
})

describe('a backdrop learned around people', () => {
  /** A grey room with a brown person in it. The model never sees the raised forearms. */
  const standing = draw({ x: 640 })
  const raised = draw({ x: 640, left: UP[0], right: UP[1] })
  const seen = raised.map((v, i) => (Math.floor(i / 160) < 20 && Math.abs((i % 160) - 80) > 9 ? 0 : v))
  const paint = (body: Float32Array, behind: (cell: number) => number = () => 130) => {
    const pixels = plain(255)
    body.forEach((v, i) => [150, 90, 60].forEach((color, k) => (pixels[i * 4 + k] = v > 0.5 ? color : behind(i))))
    return pixels
  }
  const hand = 14 * 160 + 63
  test('finds arms the model lost although the room was never empty', () => {
    const backdrop = new Backdrop()
    for (let k = 0; k < 30; k++) backdrop.look(paint(standing), standing, STEP)
    const different = backdrop.look(paint(raised), seen, STEP).different
    const body = seen.slice()
    finish(body, different, people(seen))
    expect([seen[hand], body[hand]]).toEqual([0, 1])
  })
  test('knows nothing where something keeps moving, nor right after the start', () => {
    const backdrop = new Backdrop()
    expect(backdrop.look(paint(raised), seen, STEP).different[hand]).toBe(0)
    for (let k = 0; k < 30; k++) backdrop.look(paint(standing, () => 90 + (k % 3) * 40), standing, STEP)
    expect(backdrop.look(paint(raised), seen, STEP).different[hand]).toBe(0)
  })
  test('learns again what changed for good', () => {
    const backdrop = new Backdrop()
    for (let k = 0; k < 30; k++) backdrop.look(paint(standing), standing, STEP)
    const moved = paint(standing, (i) => (i % 160 < 40 ? 60 : 130))
    const corner = 20 * 160 + 10
    expect(backdrop.look(moved, standing, STEP).different[corner]).toBe(1)
    for (let k = 0; k < 130; k++) backdrop.look(moved, standing, STEP)
    expect(backdrop.look(moved, standing, STEP).different[corner]).toBe(0)
  })
  test('takes in what was put beside a player after the room was learned, and still finds the raised arms', () => {
    const backdrop = new Backdrop()
    backdrop.learn(new Float32Array(N * 4).map((_, i) => (i % 4 === 3 ? 0 : 130)))
    const banner = (i: number) => (i % 160 > 90 && i % 160 < 108 ? 30 : 130)
    const cell = 40 * 160 + 100
    expect(backdrop.look(paint(standing, banner), standing, STEP).different[cell]).toBe(1)
    for (let k = 0; k < 130; k++) backdrop.look(paint(standing, banner), standing, STEP)
    const { different } = backdrop.look(paint(raised, banner), seen, STEP)
    expect(different[cell]).toBe(0)
    expect(different[hand]).toBe(1)
  })
  test('edges of a poster that look the same as before are not a body, a plain wall is left to the model', () => {
    const poster = (i: number) => (i % 160 > 90 && i % 160 < 108 ? 60 : 130)
    const backdrop = new Backdrop()
    for (let k = 0; k < 30; k++) backdrop.look(paint(standing, poster), standing, STEP)
    const wrong = standing.slice()
    const [edge, wall] = [40 * 160 + 107, 40 * 160 + 130]
    wrong[edge] = wrong[wall] = 1
    const { different } = backdrop.look(paint(standing, poster), wrong, STEP)
    backdrop.clear(wrong, different)
    expect([wrong[edge], wrong[wall]]).toEqual([0, 1])
    expect(wrong.reduce((sum, v, i) => sum + (i === wall ? 0 : v), 0) / standing.reduce((sum, v) => sum + v, 0)).toBeGreaterThan(0.99)
  })
})
