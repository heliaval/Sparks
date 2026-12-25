/**
 * Runs everything a visit will draw once, on a hidden canvas, while Home waits with nobody there. The browser then has the
 * characters cut out and the code prepared, and the first round is as smooth as the third. The people in it are made up.
 */
import { GRID, OUTLINE_POINTS, STAGE, type CreateEngine, type GameEvent, type Person, type RoundNumber, type Side, type StripOffer, type StripPayload, type VisionFrame } from '../contracts'
import { maskToPose } from '../data'
import type { StageRenderer, StripFrame } from '../render'

export interface WarmUpModules {
  createEngine: CreateEngine
  createRenderer: (canvas: HTMLCanvasElement, options: { reducedMotion: boolean }) => StageRenderer
  offerStrip: (strip: StripPayload) => StripOffer
  prepareStrip: (offer: StripOffer) => Promise<void>
}

/** Half of a plain body from the head down, from its middle: the other half is its mirror image. One arm is raised. */
const BODY: readonly (readonly [number, number])[] = [[0, -55], [35, -40], [48, 0], [35, 40], [27, 90], [80, 95], [140, 80], [115, -30], [165, -40], [190, 100], [110, 190], [95, 500]]

/** A closed line through these corners, with as many evenly spaced points as the camera part gives. */
function outlineOf(corners: readonly (readonly [number, number])[]): Float32Array {
  const line = new Float32Array(OUTLINE_POINTS * 2)
  const lengths = corners.map(([x, y], i) => Math.hypot(corners[(i + 1) % corners.length]![0] - x, corners[(i + 1) % corners.length]![1] - y))
  const step = lengths.reduce((sum, length) => sum + length, 0) / OUTLINE_POINTS
  let [corner, passed] = [0, 0]
  for (let k = 0; k < OUTLINE_POINTS; k++) {
    while (corner < corners.length - 1 && passed + lengths[corner]! < k * step) passed += lengths[corner++]!
    const [from, to] = [corners[corner]!, corners[(corner + 1) % corners.length]!]
    const part = Math.min(1, (k * step - passed) / lengths[corner]!)
    line[k * 2] = from[0] + (to[0] - from[0]) * part
    line[k * 2 + 1] = from[1] + (to[1] - from[1]) * part
  }
  return line
}

function person(id: number, side: Side | null, x: number, size: number): Person {
  const y = STAGE.height - 480 * size
  const place = ([dx, dy]: readonly [number, number], way: number) => [x + dx * size * way, y + dy * size] as const
  const hands = [-1, 1].map((way) => ({ x: x + way * 140 * size, y: y - 20 * size, confidence: 1 }))
  return {
    id,
    side,
    size,
    outline: outlineOf([...BODY.map((at) => place(at, -1)).reverse(), ...BODY.slice(1).map((at) => place(at, 1))]),
    gaps: [],
    head: { x, y, r: 50 * size, confidence: 1 },
    shoulders: [{ x: x - 80 * size, y: y + 95 * size, confidence: 0.7 }, { x: x + 80 * size, y: y + 95 * size, confidence: 0.7 }],
    hands: [hands[0]!, hands[1]!],
    raise: 0,
    raising: null,
  }
}

const PICTURE = 1 / 60
/** Moments of an opening that show something new. */
const OPENING = [1.8, 2.1, 2.8, 3.8, 4.2, 4.8, 5.2, 5.8]
const HITS = ['throwBlocked', 'emberGrown', 'bombBurst'] as const

/** One small step for each `next()`. `return()` ends it early and cleans up. */
export function* warmUp({ createEngine, createRenderer, offerStrip, prepareStrip }: WarmUpModules): Generator<void, void, void> {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position: fixed; inset: 0; width: 100vw; height: 100svh; visibility: hidden; pointer-events: none'
  document.body.append(canvas)
  const renderer = createRenderer(canvas, { reducedMotion: false })
  try {
    const mask = new Uint8Array(GRID.length)
    for (let y = 30; y < GRID.height; y++) mask.fill(255, y * GRID.width + 30, y * GRID.width + 60)
    let time = 0
    const frame = (people: Person[]): VisionFrame => ({
      time: (time += 1000 / 30),
      status: 'ready',
      room: 'learned',
      masks: [mask, mask],
      present: [people.some(({ side }) => side === 0), people.some(({ side }) => side === 1)],
      people,
      hand: null,
    })
    const pair = [person(1, 0, 380, 1), person(2, 1, 920, 1)]
    const four = [person(3, null, 120, 0.6), person(4, null, 1160, 0.6), ...pair.map((one) => ({ ...one, side: null }))]
    const frames: StripFrame[] = []
    const keep = () => {
      const moment = renderer.moment()
      if (moment) frames.push(moment)
    }

    for (const [times, people] of [[4, []], [6, four.slice(2, 3)], [18, four]] as const)
      for (let i = 0; i < times; i++) {
        renderer.drawHome(frame([...people]), 0.15)
        yield
      }
    for (const round of [1, 2, 3] as RoundNumber[])
      for (const at of OPENING) {
        renderer.drawIntro(round, at, PICTURE, { frame: frame(pair) })
        yield
      }

    const engine = createEngine({ round: 3, mode: 'camera', players: ['person', 'computer'], skill: 0.4, seed: 1 })
    for (let i = 0; i < 40; i++) {
      const now = frame(pair.slice(0, 1))
      const events = engine.step(PICTURE, now)
      const more: GameEvent[] = i === 20 ? HITS.map((type) => ({ type, side: 0, value: 3, x: 400, y: 300, at: 0 })) : []
      renderer.drawRound(engine.snapshot(), [...events, ...more], PICTURE, { frame: now })
      if (i === 10 || i === 30) keep()
      yield
    }
    // The rules look for a player's best moment in a mask.
    for (let i = 0; i < 2; i++) {
      maskToPose(mask)
      yield
    }
    for (let i = 0; i < 16; i++) {
      renderer.drawBooth(frame(i < 5 ? pair.slice(0, 1) : pair), [null, null], PICTURE)
      if (i === 4 || i === 15) keep()
      yield
    }
    for (let i = 0; i < 3; i++) {
      renderer.drawConfetti(0.5 + i)
      yield
    }

    if (!frames.length) return
    let ready = false
    prepareStrip(offerStrip({ frames, score: [20, 14], day: '2026-01-01', side: null }))
      .catch(() => {}) // The strip of a visit tells about it.
      .finally(() => (ready = true))
    while (!ready) yield
  } finally {
    renderer.dispose()
    canvas.remove()
  }
}
