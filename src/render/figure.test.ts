import { describe, expect, it } from 'vitest'
import { STAGE } from '../contracts'
import { ASKING, standing } from './bodies'
import { createCells, drawCells, edge, type Cells } from './cells'
import { FACES } from './faces'
import { FigureArt, figureShape, longer, type Shape } from './figure'
import { BODY, FINE, TONES } from './look'

/** A standing person with one arm up, as corners from the left foot around the head. */
const CORNERS = [[-90, 480], [-90, 260], [-125, 250], [-120, 150], [-80, 95], [-25, 80], [-22, 45], [-45, 20], [-48, -20], [-25, -55], [25, -55], [48, -20], [45, 20], [22, 45], [25, 80], [75, 85], [105, 20], [100, -50], [115, -85], [150, -85], [165, -50], [155, 40], [125, 130], [90, 170], [90, 480]] as const
/** The corners as 192 points, each moved by up to `shake` stage pixels, differently for every `seed`. */
function person(x: number, y: number, shake = 0, seed = 0): Shape {
  const line = CORNERS.flatMap(([ax, ay], i) => {
    const [bx, by] = CORNERS[(i + 1) % CORNERS.length]!
    return Array.from({ length: 8 }, (_, k) => [x + ax + ((bx - ax) * k) / 8, y + ay + ((by - ay) * k) / 8])
  }).flat()
  const moved = line.map((v, i) => {
    const s = Math.sin(Math.floor(i / 6) * 12.9898 + (i % 2) * 4.1 + seed * 78.233) * 43758.5453
    return v + (s - Math.floor(s) - 0.5) * 2 * shake
  })
  return { lines: [moved], size: 1, head: { x, y: y - 5, r: 46 }, hands: [{ x: 0, y: 0, confidence: 0 }, { x: x + 132, y: y - 50, confidence: 1 }] }
}
const drawn = (art: FigureArt, cells: Cells = createCells(BODY)) => {
  cells.glyph.fill(0)
  art.paint(cells, 0)
  return cells
}
const at = (cells: Cells, x: number, y: number) => String.fromCharCode(cells.glyph[Math.floor(y / cells.size.height) * cells.columns + Math.floor(x / cells.size.width)]!)
const tone = (cells: Cells, x: number, y: number) => TONES[0].indexOf(at(cells, x, y))

describe('a figure', () => {
  it('is bright at the head and the raised hand, darker at the body and darkest away from the light', () => {
    const art = new FigureArt(BODY, 0)
    art.update(person(640, 260))
    const cells = drawn(art)
    expect(tone(cells, 630, 245)).toBeGreaterThanOrEqual(15)
    expect(tone(cells, 765, 205)).toBeGreaterThanOrEqual(14)
    expect(tone(cells, 630, 560)).toBeGreaterThan(8)
    expect(tone(cells, 630, 560)).toBeLessThan(13)
    expect(tone(cells, 715, 600)).toBeLessThan(tone(cells, 630, 600) - 3)
    expect(at(cells, 300, 300)).toBe('\0')
  })

  it('goes on past the lower border instead of ending there', () => {
    const art = new FigureArt(BODY, 0)
    art.update(person(640, 260))
    const cells = drawn(art)
    expect(Math.abs(tone(cells, 630, 715) - tone(cells, 630, 640))).toBeLessThanOrEqual(1)
  })

  it('reaches the lower border in a view that shows what is below the stage', () => {
    // Very near and low, as somebody who leans in: the booth makes the head smaller.
    const shape = person(640, 420)
    const view = { scale: 0.9, x: 64, y: -116 }
    const last = (shown: Shape) => {
      const art = new FigureArt(FINE, 0)
      art.update(shown, view)
      return art.inside.subarray(-art.columns).filter(Boolean).length
    }
    const cut = { ...shape, lines: [Float32Array.from(shape.lines![0]!, (v, i) => (i % 2 ? Math.min(v, 728) : v))] }
    expect(last(cut)).toBe(0)
    expect(last(longer(cut, new Float32Array(400)))).toBeGreaterThan(25)
  })

  it('leaves no character standing alone where a small piece came loose', () => {
    const alone: string[] = []
    for (let k = 0; k < 400; k++) {
      const art = new FigureArt(BODY, 0)
      const [x, y, r] = [300 + (k % 20) * 0.5, 300 + Math.floor(k / 20) * 0.7, 4 + (k % 7)]
      art.update({ pieces: [[640, 300, 640, 700, 60, 60], [x, y, x + 6, y + 4, r, r]], size: 1, head: null, hands: [] })
      art.inside.forEach((v, i) => {
        if (v && !art.inside[i - 1] && !art.inside[i + 1] && !art.inside[i - art.columns] && !art.inside[i + art.columns]) alone.push(`${k}`)
      })
    }
    expect(alone).toEqual([])
  })
  it('has no hand floating beside the body, but keeps one on its arm, and the head without a neck', () => {
    const groups = (art: FigureArt) => {
      const seen = new Set<number>()
      let count = 0
      art.inside.forEach((v, i) => {
        if (!v || seen.has(i)) return
        count++
        const next = [i]
        seen.add(i)
        for (let cell; (cell = next.pop()) !== undefined; ) for (const by of [-1, 1, -art.columns, art.columns, -art.columns - 1, 1 - art.columns, art.columns - 1, art.columns + 1]) {
          if (!art.inside[cell + by] || seen.has(cell + by)) continue
          next.push(cell + by)
          seen.add(cell + by)
        }
      })
      return count
    }
    const cell = (art: FigureArt, x: number, y: number) => art.inside[Math.floor(y / 10) * art.columns + Math.floor(x / 6)]
    const shape = person(640, 260)
    const art = new FigureArt(BODY, 0)
    art.update(shape)
    expect([groups(art), cell(art, 772, 210)]).toEqual([1, 1])
    // The arm is gone within a picture, and the hand still fades where it was
    const armless = { ...shape, lines: [[-90, 480, -90, 100, -25, 80, -22, 45, -48, -20, -25, -55, 25, -55, 48, -20, 22, 45, 25, 80, 90, 100, 90, 480].map((v, i) => v + (i % 2 ? 260 : 640))] }
    for (const confidence of [0.8, 0.4, 0]) {
      art.update({ ...armless, hands: [shape.hands[0]!, { ...shape.hands[1]!, confidence }] })
      expect([groups(art), cell(art, 772, 210)]).toEqual([1, 0])
    }
    const apart = new FigureArt(BODY, 0)
    apart.update({ ...shape, lines: [[-80, 480, -80, 90, -2, 90, -2, 20, -30, 20, -30, -40, 30, -40, 30, 20, 2, 20, 2, 90, 80, 90, 80, 480].map((v, i) => v + (i % 2 ? 260 : 640))], hands: [] })
    expect([groups(apart), cell(apart, 640, 255)]).toEqual([2, 1])
  })
  it('has no character that only sticks out', () => {
    const art = new FigureArt(BODY, 0)
    // A narrow spike on the head, wide enough to survive the softening.
    const shape = person(640, 260)
    art.update({ ...shape, lines: [...shape.lines!, [632, 210, 638, 184, 642, 184, 648, 210]] })
    const on = (x: number, y: number) => (x < 0 || x >= art.columns || y >= art.rows ? 1 : y < 0 ? 0 : art.inside[y * art.columns + x]!)
    const alone = art.inside.reduce((sum, v, i) => {
      const [x, y] = [i % art.columns, Math.floor(i / art.columns)]
      return sum + Number(v === 1 && on(x - 1, y) + on(x + 1, y) + on(x, y - 1) + on(x, y + 1) < 2)
    }, 0)
    expect(alone).toBe(0)
    expect(art.inside.every((v) => v < 2)).toBe(true)
  })

  it('loses fingers and hair', () => {
    const plain = new FigureArt(BODY, 0)
    plain.update(person(640, 260))
    const spiky = new FigureArt(BODY, 0)
    const shape = person(640, 260)
    // Three fingers 12 wide and 45 long, and a strand of hair.
    const finger = (x: number, y: number) => [x - 6, y + 10, x - 5, y - 45, x + 5, y - 45, x + 6, y + 10]
    spiky.update({ ...shape, lines: [...shape.lines!, finger(750, 165), finger(772, 165), finger(794, 165), finger(640, 195)] })
    // Every row above the elbow has at most the head and one hand, and nothing stands out by more than half a finger.
    const rows = (art: FigureArt) => Array.from({ length: 24 }, (_, j) => (art.inside.subarray(j * art.columns, (j + 1) * art.columns).join('').match(/1+/g) ?? []).length)
    expect(Math.max(...rows(spiky))).toBeLessThanOrEqual(2)
    expect(rows(plain).findIndex(Boolean) - rows(spiky).findIndex(Boolean)).toBeLessThanOrEqual(3)
  })

  it('does not shimmer: with an outline that trembles by two pixels hardly any character changes', () => {
    const art = new FigureArt(BODY, 0)
    for (let k = 0; k < 20; k++) art.update(person(640, 260, 2, k))
    let before = drawn(art)
    let changed = 0
    for (let k = 20; k < 60; k++) {
      art.update(person(640, 260, 2, k))
      const now = drawn(art)
      changed += now.glyph.reduce((sum, glyph, i) => sum + Number(glyph !== before.glyph[i]), 0)
      before = now
    }
    const cells = before.glyph.reduce((sum, glyph) => sum + Number(glyph > 0), 0)
    expect(changed / 40 / cells).toBeLessThan(0.004)
  })

  it('follows a moving person within the same picture', () => {
    const art = new FigureArt(BODY, 0)
    for (let x = 400; x <= 700; x += 25) art.update(person(x, 260))
    const fresh = new FigureArt(BODY, 0)
    fresh.update(person(700, 260))
    const different = art.inside.reduce((sum, v, i) => sum + Number(v !== fresh.inside[i]), 0)
    // The give at the edge is about two stage pixels, a third of a cell on either side.
    expect(different / fresh.inside.reduce((sum, v) => sum + v, 0)).toBeLessThan(0.08)
    const [moved, still] = [drawn(art), drawn(fresh)]
    expect(Math.abs(tone(moved, 690, 560) - tone(still, 690, 560))).toBeLessThanOrEqual(2)
  })

  it('disappears when the outline does, and accepts an empty one', () => {
    const art = new FigureArt(BODY, 0)
    art.update(person(640, 260))
    art.update({ mask: new Uint8Array(14400), size: 1, head: null, hands: [] })
    expect(art.inside.includes(1)).toBe(false)
  })

  it('only covers what is behind it, and as an empty place not even that', () => {
    const cells = createCells(BODY)
    cells.glyph.fill(88)
    const art = new FigureArt(BODY, 1)
    art.update(standing({ x: 914, y: 244, s: 1.1, arms: ASKING }))
    art.paint(cells, 3, { only: 'edge' })
    expect(at(cells, 914, 500)).toBe('X')
    expect(at(cells, 100, 100)).toBe('X')
    art.paint(cells, 3)
    expect(at(cells, 914, 500)).not.toBe('X')
  })

  it('leaves a face out of the head, in one piece', () => {
    const view = { scale: 2.3, x: 640 - 640 * 2.3, y: 262 - 255 * 2.3 }
    const art = new FigureArt(FINE, 0)
    art.update(person(640, 260), view, FACES.surprise)
    const cells = drawn(art, createCells(FINE))
    expect(at(cells, 600, 272)).toBe(' ')
    expect(at(cells, 680, 272)).toBe(' ')
    expect(tone(cells, 640, 230)).toBeGreaterThan(12)
  })

  it("draws the computer's figure with a neck", () => {
    const art = new FigureArt(BODY, 1)
    const shape = figureShape({ head: { x: 960, y: 260, r: 50 }, torso: { x: 880, y: 350, width: 160, height: 500, r: 60 }, arm: [{ x: 900, y: 390 }, { x: 830, y: 440 }, { x: 800, y: 330 }], armWidth: 46, handRadius: 34 })
    art.update(shape)
    expect(art.inside[Math.floor(330 / 10) * art.columns + 960 / 6]).toBe(1)
    expect(art.inside[Math.floor(330 / 10) * art.columns + Math.floor(800 / 6)]).toBe(1)
  })
})

describe('the text of a grid', () => {
  it('is what the cells say now, also when only a color changed', () => {
    const cells = createCells(BODY, 6, 2)
    const drawn = () => {
      const all: string[] = []
      drawCells({ fillText(text: string, x: number, y: number) { all.push(`${text}@${x / 6},${Math.floor(y / 10)}`) } } as unknown as CanvasRenderingContext2D, cells)
      return all
    }
    cells.glyph.set([0, 65, 66, 0, 67, 0], 0)
    expect(drawn()).toEqual(['AB C@1,0'])
    expect(drawn()).toEqual(['AB C@1,0'])
    cells.color[4] = 3
    expect(drawn()).toEqual(['AB@1,0', 'C@4,0'])
    cells.glyph.fill(0)
    cells.glyph[7] = 68
    expect(drawn()).toEqual(['D@1,1'])
    cells.glyph.fill(0)
    expect(drawn()).toEqual([])
  })
})

describe('an edge', () => {
  it('follows its direction', () => {
    const [w, h] = [Math.ceil(STAGE.width / 6), 72]
    const shape = (inside: (x: number, y: number) => boolean) => Uint8Array.from({ length: w * h }, (_, i) => Number(inside(i % w, Math.floor(i / w))))
    const char = (inside: Uint8Array, i: number, j: number) => String.fromCharCode(edge(inside, w, h, i, j, true))
    expect(char(shape((x) => x > 50), 51, 30)).toBe('|')
    expect(char(shape((_, y) => y > 50), 80, 51)).toBe('-')
    expect(char(shape((_, y) => y < 50), 80, 49)).toBe('_')
    expect(char(shape((x, y) => x + y > 80), 40, 41)).toBe('/')
    expect(char(shape((x, y) => x - y > 10), 51, 40)).toBe('\\')
    expect(edge(shape(() => true), w, h, 40, 71, true)).toBe(0)
  })
})

it('keeps the gaps of a longer shape when the camera part takes its buffer back', () => {
  const buffer = new Float32Array(12)
  buffer.set([600, 300, 640, 300, 640, 360], 6)
  const long = longer({ ...person(640, 260), lines: [person(640, 260).lines![0]!, buffer.subarray(6)] }, new Float32Array(400 * 2))
  structuredClone(buffer, { transfer: [buffer.buffer] })
  expect(Array.from(long.lines![1]!)).toEqual([600, 300, 640, 300, 640, 360])
})
