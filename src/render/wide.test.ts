/** What a window wider than 16:9 changes in a round: places, and never sizes. */
import { expect, test } from 'vitest'
import type { Figure, RoundSnapshot } from '../contracts'
import { figureShape, spreadFigure } from './figure'
import { drawnAt } from '../wide'
import { RoundArt } from './round'

const STRETCH = 1.2
const figure: Figure = { head: { x: 1040, y: 470, r: 52 }, torso: { x: 960, y: 535, width: 160, height: 240, r: 60 }, arm: [{ x: 990, y: 570 }, { x: 925, y: 480 }, { x: 860, y: 450 }], armWidth: 46, handRadius: 38 }

test('the hand and the head of the computer are drawn where the rules have them, and nothing gets wider', () => {
  const wide = spreadFigure(figure, STRETCH)
  // As far from the middle as at 16:9
  expect(wide.arm[2]).toEqual({ x: 640 * STRETCH + 220, y: 450 })
  expect(wide.head).toEqual({ ...figure.head, x: drawnAt(1040, STRETCH) })
  expect(wide.torso.width).toBe(160)
  // The shoulder stays on the trunk
  expect(wide.arm[0].x - wide.torso.x).toBeCloseTo(figure.arm[0].x - figure.torso.x, 6)
  figureShape(wide).pieces!.forEach((piece, i) => expect(piece.slice(4)).toEqual(figureShape(figure).pieces![i]!.slice(4)))
})

test('sparks, ember, bomb and openings are where the rules have them, and stay round and as large', () => {
  const circles: number[][] = []
  const boxes: number[][] = []
  const known: Record<string, unknown> = {
    arc: (x: number, y: number, r: number) => circles.push([x, y, r]),
    roundRect: (x: number, _: number, width: number) => boxes.push([x, width]),
    measureText: () => ({ width: 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 0 }),
  }
  const ctx = new Proxy(known, { get: (all, name: string) => all[name] ?? (() => {}), set: () => true }) as unknown as CanvasRenderingContext2D
  const snapshot: RoundSnapshot = {
    time: 1,
    secondsLeft: 9,
    score: [0, 0],
    opening: { y: 300, height: 260 },
    sparks: [{ id: 1, x: 640, y: 300, vx: 0, vy: 0, r: 11, value: 1, thrownBy: null }, { id: 2, x: 640, y: 680, vx: 0, vy: 0, r: 11, value: 1, thrownBy: null }],
    embers: [{ x: 200, y: 420, r: 20, value: 2, burn: 0 }, null],
    crowns: [null, null],
    bomb: { x: 900, y: 300, r: 60, value: 2, over: null, secondsLeft: 9 },
    bodies: [null, null],
    over: false,
  }
  const art = new RoundArt(true)
  art.stretch = STRETCH
  art.step(snapshot, [], 1)
  art.draw(ctx, snapshot, [0, 0])
  // The second spark is behind the nameplate, which stays in the middle
  expect(circles.map(([x, y]) => [Math.round(x!), y])).toEqual([[768, 300], [Math.round(drawnAt(200, STRETCH)), 400], [Math.round(drawnAt(900, STRETCH)), 300]])
  expect(circles[0]![2]).toBe(11)
  expect(boxes.filter(([, width]) => width === 6)).toEqual([[12, 6], [1280 * STRETCH - 18, 6]])
  expect(art.room(1)[2]).toBe(1280 * STRETCH)
})
