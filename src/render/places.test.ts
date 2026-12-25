/** Where bodies are drawn when players change sides or the window changes in the middle of a game. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { GAP_POINTS, GRID, OUTLINE_POINTS, STAGE, type Person, type RoundSnapshot, type Side, type VisionFrame } from '../contracts'
import { HOMES } from '../wide'
import { createRenderer } from '.'

/** Places of all texts since the last look. */
let texts: number[] = []
let canvas: HTMLCanvasElement

beforeEach(() => {
  const own: Record<string, unknown> = {
    fillText: (_: string, x: number) => texts.push(x),
    measureText: () => ({ width: 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 0 }),
  }
  const ctx = new Proxy(own, { get: (all, name: string) => all[name] ?? (() => {}), set: () => true })
  canvas = { width: 1536, height: 720, clientWidth: 1536, clientHeight: 720, getContext: () => ctx } as unknown as HTMLCanvasElement
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('document', { fonts: { add: () => {}, load: () => Promise.resolve([]) } })
  vi.stubGlobal('ResizeObserverEntry', class {})
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

const STRETCH = 1.2
const NOBODY = { x: 0, y: 0, confidence: 0 }
/** A body as a box of 160 around `x`. */
function someone(id: number, side: Side, x: number): Person {
  const outline = Float32Array.from({ length: OUTLINE_POINTS * 2 }, (_, i) => {
    const [part, k] = [Math.floor(i / 96), (Math.floor(i / 2) % 48) / 48]
    const [ax, ay] = [[-80, 700 - 500 * k], [-80 + 160 * k, 200], [80, 200 + 500 * k], [80 - 160 * k, 700]][part]!
    return i % 2 ? ay! : x + ax!
  })
  return { id, side, size: 1, outline, gaps: [new Float32Array(GAP_POINTS * 2)].slice(1), head: { x, y: 240, r: 50, confidence: 1 }, shoulders: [NOBODY, NOBODY], hands: [NOBODY, NOBODY], raise: 0, raising: null }
}
const masks: [Uint8Array, Uint8Array] = [new Uint8Array(GRID.length), new Uint8Array(GRID.length)]
let time = 0
const picture = (...people: Person[]): VisionFrame => ({ time: ++time, status: 'ready', room: 'learned', masks, present: [true, people.length > 1], people, hand: null })
const round: RoundSnapshot = {
  time: 5, secondsLeft: 25, score: [0, 0], opening: { y: 300, height: 260 }, sparks: [], embers: [null, null], crowns: [null, null], bomb: null,
  bodies: [{ kind: 'mask', mask: masks[0] }, { kind: 'mask', mask: masks[1] }], over: false,
}

test('a body is drawn where it is felt, also just after two changed sides or an anchor moved', () => {
  const renderer = createRenderer(canvas, { reducedMotion: false })
  const heads = (frame: VisionFrame, anchors: [number, number]) => {
    renderer.drawRound(round, [], 1 / 60, { frame, anchors })
    return renderer.moment()!.figures.map(({ shape }) => shape.head!.x).sort((a, b) => a - b)
  }
  const [left, right] = HOMES
  for (let k = 0; k < 90; k++) heads(picture(someone(1, 0, 500), someone(2, 1, 700)), [left, right])
  // `moment` is without the spread of the anchors: what is left is how far a body is from its place
  expect(heads(picture(someone(1, 0, 500), someone(2, 1, 700)), [left, right])).toEqual([500, 700])
  expect(heads(picture(someone(1, 1, 500), someone(2, 0, 700)), [right, left])).toEqual([500, 700])
  expect(heads(picture(someone(1, 1, 500), someone(2, 0, 700)), [right - 60, left + 60])).toEqual([500, 700])
})

test('the empty place moves along when the window changes while joining', () => {
  const renderer = createRenderer(canvas, { reducedMotion: false })
  const rightmost = () => {
    texts = []
    renderer.drawPlayers(picture(someone(1, 0, 330)), { empty: 1, seconds: 1 / 30 })
    return Math.max(...texts)
  }
  let wide = 0
  for (let k = 0; k < 40; k++) wide = rightmost()
  canvas.width = STAGE.width
  let narrow = 0
  for (let k = 0; k < 5; k++) narrow = rightmost()
  expect(wide - narrow).toBeGreaterThan(914 * (STRETCH - 1) - 12)
})

test('in the opening somebody the camera cuts off stands where they stand with the smallest room beside them', () => {
  const leftmost = (anchor: number) => {
    const renderer = createRenderer(canvas, { reducedMotion: true })
    // At the very start there is no frame in the middle yet
    for (let k = 0; k < 90; k++) {
      texts = []
      renderer.drawIntro(1, 0, 1 / 30, { frame: picture(someone(1, 0, 100)), anchors: [anchor, STAGE.middle] })
    }
    return Math.min(...texts)
  }
  // The anchor of somebody without any room beside them is the border itself
  expect(Math.abs(leftmost(0) - leftmost(1))).toBeLessThan(10)
})
