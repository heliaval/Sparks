/**
 * The small demos before a round, from design/layout/mini.mjs. Springs pull the hands toward a few targets, which gives wind-up,
 * overshoot and settling. Trunk and head follow later and less. Jumps are exaggerated on purpose: a crouch, a leap, a held moment
 * on impact, a soft landing. Every clip is worked out once and then only looked up.
 */
import type { Point, Side } from '../contracts'
import { createCells, edge, type Cells } from './cells'
import { clamp, PALETTE, SHADES, smooth, TINY, TONES } from './look'

export type Demo = 'swat' | 'hold' | 'crown' | 'bomb'
/** Size of the frame the demos are drawn for. */
export const FRAME = { width: 520, height: 322 } as const
const [COLUMNS, ROWS] = [130, 46]
/** The clips are written for a frame that starts this much lower. */
const TOP = 35

/** From `at` seconds on, a hand is pulled to `x`, `y`, `hz` times a second. */
type Key = readonly [at: number, x: number, y: number, hz?: number]
/** Start of the crouch, take-off, seconds in the air, height. */
type Jump = readonly [crouch: number, off: number, air: number, height: number]
interface Actor {
  x: number
  y: number
  s: number
  l: readonly Key[]
  r: readonly Key[]
  jumps: readonly Jump[]
  /** When something hits the head. */
  hit?: number
}
const REST_L: Key = [0, -100, 320]
const REST_R: Key = [0, 100, 320]
const CLIPS: Record<Demo, { length: number; actors: readonly Actor[] }> = {
  swat: {
    length: 3.2,
    actors: [
      {
        x: 292,
        y: 88,
        s: 0.36,
        jumps: [[0.35, 0.72, 0.7, 124]],
        l: [REST_L, [0.4, -150, 330, 1.8], [0.74, -168, -10, 2.4], [1.06, -150, 210, 2.2], [1.7, -100, 320, 1.3]],
        r: [REST_R, [0.4, 150, 330, 1.8], [0.74, 176, -96, 2.6], [1.0, -96, -84, 3.6], [1.32, -70, 190, 2.2], [1.9, 100, 320, 1.3]],
      },
    ],
  },
  hold: {
    length: 5,
    actors: [
      {
        x: 300,
        y: 88,
        s: 0.36,
        // Lower than in the layout, or the strokes of the smash would leave the frame.
        jumps: [[3.05, 3.36, 0.62, 64]],
        l: [REST_L, [0.5, -128, 270, 1.3], [2.9, -150, 300, 1.8], [3.36, -170, 0, 2.4], [3.75, -140, 230, 2], [4.3, -100, 320, 1.3]],
        r: [REST_R, [0.25, 126, -60, 1.9], [1.1, 124, 0, 3.6], [1.34, 126, -46, 1.9], [1.85, 128, -26, 2.6], [2.5, 130, -8, 2.6], [3.0, 176, 60, 2.2], [3.36, 180, -60, 2.8], [3.58, -100, -66, 3.5], [3.95, -60, 200, 2], [4.5, 100, 320, 1.3]],
      },
    ],
  },
  crown: {
    length: 4.1,
    actors: [
      {
        x: 138,
        y: 88,
        s: 0.36,
        jumps: [[0.35, 0.68, 0.66, 125]],
        l: [REST_L, [0.4, -150, 320, 1.8], [0.7, -176, 20, 2.4], [1.1, -140, 230, 2], [1.8, -100, 320, 1.3]],
        r: [REST_R, [0.4, 60, 330, 1.8], [0.7, 20, -110, 2.6], [0.96, 240, -50, 3.6], [1.35, 150, 200, 2], [2.3, 100, 320, 1.3], [2.6, 116, -76, 2], [3.4, 100, 320, 1.3]],
      },
      {
        x: 386,
        y: 88,
        s: 0.36,
        hit: 1.5,
        jumps: [[1.5, 1.54, 0.42, 60]],
        l: [REST_L, [1.52, -196, 40, 3], [2.0, -190, 200, 2], [2.4, -56, -46, 2.2], [3.4, -100, 320, 1.2]],
        r: [REST_R, [1.52, 200, 20, 3], [2.0, 190, 190, 2], [2.42, 58, -42, 2], [3.4, 100, 320, 1.2]],
      },
    ],
  },
  bomb: {
    length: 5.2,
    actors: [
      {
        x: 134,
        y: 92,
        s: 0.36,
        jumps: [
          [0.35, 0.68, 0.66, 130],
          [3.85, 4.0, 0.5, 90],
        ],
        l: [REST_L, [0.4, -40, 330, 1.8], [0.7, 0, 30, 2.4], [0.98, 226, -20, 3.2], [1.5, -100, 300, 1.8], [3.7, -140, -90, 2.6], [4.7, -100, 320, 1.3]],
        r: [REST_R, [0.4, 60, 330, 1.8], [0.7, 50, 10, 2.4], [0.98, 246, -50, 3.2], [1.5, 100, 300, 1.8], [3.7, 140, -90, 2.6], [4.7, 100, 320, 1.3]],
      },
      {
        x: 392,
        y: 92,
        s: 0.36,
        hit: 3.6,
        jumps: [[1.7, 2.0, 0.6, 110]],
        l: [REST_L, [1.75, -40, 320, 1.8], [2.0, -30, -20, 2.4], [2.25, -210, -70, 3.2], [2.8, -110, 280, 1.6], [3.62, -190, 90, 2.6], [4.4, -100, 340, 1.2]],
        r: [REST_R, [1.75, 140, 320, 1.8], [2.02, 170, 10, 2.4], [2.8, 110, 300, 1.6], [3.62, 200, 70, 2.6], [4.4, 100, 340, 1.2]],
      },
    ],
  },
}
export const demoSeconds = (demo: Demo) => CLIPS[demo].length

/** How a crown leans while it glides over, in degrees. */
export const tilt = (p: number) => -24 * Math.sin(p * Math.PI * 2) * (1 - p * 0.5)

const RATE = 120
const TAU = Math.PI * 2
/** What moves: left and right hand, body, head. */
const PARTS = ['lx', 'ly', 'rx', 'ry', 'bx', 'by', 'hx', 'hy'] as const
type Springs = Record<(typeof PARTS)[number], number>
/** `foot` is the height of the feet, `air` 0 on the ground and 1 at the top of a jump. */
interface Pose extends Springs {
  foot: number
  air: number
}
const N = PARTS.length

const wander = (time: number, seed: number) => Math.sin(time * 1.7 + seed) * 0.5 + Math.sin(time * 2.9 + seed * 2.3) * 0.3 + Math.sin(time * 5.3 + seed * 4.1) * 0.2

/** How high the body is, how deep the knees bend, and how far the feet are off the ground. */
function leap(jumps: readonly Jump[], time: number): { up: number; bend: number; air: number } {
  let [up, bend, air] = [0, 0, 0]
  for (const [crouch, off, long, height] of jumps) {
    const p = (time - off) / long
    if (time > crouch && p <= 0) bend = Math.max(bend, 78 * Math.sin((Math.min(1, ((time - crouch) / (off - crouch)) * 1.25) * Math.PI) / 2))
    else if (p > 0 && p < 1) {
      up = height * 4 * p * (1 - p)
      air = Math.sin(p * Math.PI)
      bend = 78 * Math.max(0, 1 - p * 9)
    } else if (p >= 1) {
      const landed = time - off - long
      bend += 74 * Math.exp(-landed * 5.5) * Math.abs(Math.cos(landed * 7))
    }
  }
  return { up, bend, air }
}

/** Every position of one figure through its clip. */
function run(actor: Actor, length: number): Float32Array {
  const steps = Math.ceil(length * RATE) + 1
  const track = new Float32Array(steps * N)
  const a: Springs = { lx: -100, ly: 320, rx: 100, ry: 320, bx: 0, by: 0, hx: 0, hy: 0 }
  const v: Springs = { lx: 0, ly: 0, rx: 0, ry: 0, bx: 0, by: 0, hx: 0, hy: 0 }
  const pull = (part: keyof Springs, to: number, hz: number, damp: number) => {
    const w = TAU * hz
    v[part] += (w * w * (to - a[part]) - 2 * damp * w * v[part]) / RATE
    a[part] += v[part] / RATE
  }
  for (let step = 0; step < steps; step++) {
    PARTS.forEach((part, n) => (track[step * N + n] = a[part]))
    const time = step / RATE
    const [, lx, ly, lhz = 1] = actor.l.findLast(([at]) => at <= time)!
    const [, rx, ry, rhz = 1] = actor.r.findLast(([at]) => at <= time)!
    pull('lx', lx, lhz, 0.74)
    pull('ly', ly, lhz * 0.92, 0.7)
    pull('rx', rx, rhz, 0.74)
    pull('ry', ry, rhz * 0.92, 0.7)
    const knock = actor.hit && time > actor.hit && time < actor.hit + 0.2 ? 130 : 0
    pull('bx', (a.lx + a.rx) * 0.13 + knock * 0.6, 1.5, 0.8)
    pull('by', (640 - a.ly - a.ry) * 0.022, 1.7, 0.75)
    pull('hx', a.bx * 1.25 + (a.lx + a.rx) * 0.05 + knock, 1.25, 0.62)
    pull('hy', a.by * 0.6 + Math.abs(v.bx) * 0.012, 1.4, 0.7)
  }
  return track
}

interface Figure {
  actor: Actor
  pose(time: number): Pose
  hand(side: 'l' | 'r', time: number): Point
  /** The first moment from `from` on when the hand has passed a line, in steps of a 60th as in the layout. */
  when(side: 'l' | 'r', from: number, passed: (x: number) => boolean): number
}

function figure(actor: Actor, length: number): Figure {
  const track = run(actor, length)
  const pose = (time: number): Pose => {
    const at = clamp(time, 0, length) * RATE
    const step = Math.min(Math.floor(at), track.length / N - 2) * N
    const part = Math.min(1, at - step / N)
    const p = {} as Pose
    PARTS.forEach((name, n) => (p[name] = track[step + n]! * (1 - part) + track[step + N + n]! * part))
    // Nobody stands perfectly still.
    const q = actor.x
    p.lx += wander(time, q) * 5
    p.ly += wander(time, q + 1) * 5
    p.rx += wander(time, q + 2) * 5
    p.ry += wander(time, q + 3) * 5
    p.bx += wander(time * 0.6, q + 4) * 5
    p.by += Math.sin(time * 1.9) * 2.2
    p.hx += wander(time * 0.7, q + 5) * 6 + p.bx * 0.2
    p.hy += Math.sin(time * 1.9 - 0.5) * 1.6
    const { up, bend, air } = leap(actor.jumps, time)
    const drop = bend - up
    p.by += drop
    p.hy += drop * 1.04 - air * 8
    p.ly += drop * 0.9
    p.ry += drop * 0.9
    p.foot = 545 - up - air * 46
    p.air = air
    return p
  }
  return {
    actor,
    pose,
    hand: (side, time) => {
      const p = pose(time)
      return { x: actor.x + p[`${side}x`] * actor.s, y: actor.y + p[`${side}y`] * actor.s }
    },
    when: (side, from, passed) => {
      for (let time = from; time < length; time += 2 / RATE) if (passed(pose(time)[`${side}x`])) return time
      return length
    },
  }
}

/** The figures of a clip and the two moments its story turns on. */
interface Story {
  figures: readonly Figure[]
  /** The first hit, and when the rival hits back. */
  act: number
  back: number
}
const stories = new Map<Demo, Story>()
function storyOf(demo: Demo): Story {
  const known = stories.get(demo)
  if (known) return known
  const { length, actors } = CLIPS[demo]
  const figures = actors.map((actor) => figure(actor, length))
  const [one, two] = figures as [Figure, Figure | undefined]
  const act = {
    swat: () => one.when('r', 1.0, (x) => x < 60),
    hold: () => one.when('r', 3.58, (x) => x < 60),
    crown: () => one.when('r', 0.96, (x) => x > 140),
    bomb: () => one.when('r', 0.98, (x) => x > 150),
  }[demo]()
  const story = { figures, act, back: demo === 'bomb' ? two!.when('l', 2.25, (x) => x < -120) : 0 }
  stories.set(demo, story)
  return story
}

type Ball = readonly [x1: number, y1: number, x2: number, y2: number, r1: number, r2: number, tone: number, z: number]
const lum = new Float32Array(COLUMNS * ROWS)
const inside = new Uint8Array(COLUMNS * ROWS)
const front = new Float32Array(COLUMNS * ROWS)

/** Leaves off cells that only stick out from the rest: one that comes and goes looks like a blinking cursor. */
function trim(): void {
  for (let again = true; again; ) {
    again = false
    for (let j = 0, cell = 0; j < ROWS; j++)
      for (let i = 0; i < COLUMNS; i++, cell++) {
        if (!inside[cell]) continue
        const beside = (i > 0 ? inside[cell - 1]! : 0) + (i < COLUMNS - 1 ? inside[cell + 1]! : 0) + (j > 0 ? inside[cell - COLUMNS]! : 0) + (j < ROWS - 1 ? inside[cell + COLUMNS]! : 1)
        if (beside > 1) continue
        inside[cell] = 0
        again = true
      }
  }
}

/** Paints one figure as round shapes lit from the upper left, and returns the place above its head. */
function paint(cells: Cells, { actor: f, pose }: Figure, time: number, side: Side): Point {
  const a = pose(time)
  const shapes: Ball[] = []
  const add = (x1: number, y1: number, x2: number, y2: number, r1: number, r2: number, tone: number, z: number) =>
    shapes.push([f.x + x1 * f.s, f.y + TOP + y1 * f.s, f.x + x2 * f.s, f.y + TOP + y2 * f.s, r1 * f.s, r2 * f.s, tone, z * f.s])
  const hip = 322 + a.by * 0.92 - a.air * 14
  add(a.bx, 172 + a.by, a.bx * 0.5, hip - 20, 84 - a.air * 6, 62, 0.6, -20)
  for (const way of [-1, 1]) {
    const x1 = a.bx * 0.5 + way * 34
    const [x2, y2] = [way * (56 + a.air * 10) + a.bx * 0.1, a.foot + (way < 0 ? a.air * 34 : 0)]
    // Knees go outward by what is left of the leg.
    const knee = Math.sqrt(120 * 120 - Math.min(Math.hypot(x2 - x1, y2 - hip), 238) ** 2 / 4)
    const [kx, ky] = [(x1 + x2) / 2 + way * knee * 0.8, (hip + y2) / 2 - knee * 0.2]
    add(x1, hip, kx, ky, 38, 29, 0.5, -30)
    add(kx, ky, x2, y2, 29, 21, 0.5, -26)
    add(x2, y2, x2 + way * 20, y2 + 4, 21, 17, 0.62, -22)
  }
  add(a.bx - 62, 122 + a.by, a.bx + 62, 122 + a.by, 34, 34, 0.6, 0)
  add(a.hx, 34 + a.hy, a.bx, 98 + a.by, 24, 27, 0.62, 2)
  add(a.hx, -14 + a.hy, a.hx * 1.04, 16 + a.hy, 45, 38, 1.05, 12)
  for (const [name, way] of [
    ['l', -1],
    ['r', 1],
  ] as const) {
    const [upper, fore] = [104, 112]
    const sx = a.bx + way * 74
    const sy = 122 + a.by - Math.max(0, 120 + a.by - a[`${name}y`]) * 0.1
    const [dx, dy] = [a[`${name}x`] - sx, a[`${name}y`] - sy]
    const d = Math.hypot(dx, dy) || 1
    const reach = Math.min(d, upper + fore - 2)
    const [hx, hy] = [sx + (dx / d) * reach, sy + (dy / d) * reach]
    const bend = Math.acos(clamp((upper * upper + reach * reach - fore * fore) / (2 * upper * reach), -1, 1))
    const toHand = Math.atan2(dy, dx)
    // Of the two ways an elbow can bend, the one that is lower and further out.
    const elbows = [toHand + bend, toHand - bend].map((angle) => [sx + Math.cos(angle) * upper, sy + Math.sin(angle) * upper] as const)
    const [ex, ey] = elbows.reduce((p, q) => (p[1] + p[0] * way * 0.7 > q[1] + q[0] * way * 0.7 ? p : q))
    add(sx, sy, ex, ey, 29, 22, 0.6, 14)
    add(ex, ey, hx, hy, 22, 17, 0.64, 26)
    add(hx, hy, hx + (hx - ex) * 0.12, hy + (hy - ey) * 0.12, 28, 24, 1.05, 34)
  }
  const { width, height } = TINY
  front.fill(-1e9)
  lum.fill(-1)
  for (const [x1, y1, x2, y2, r1, r2, tone, z] of shapes) {
    const vx = x2 - x1
    const vy = y2 - y1
    const long = vx * vx + vy * vy || 1
    const r = Math.max(r1, r2)
    const left = Math.max(0, Math.floor((Math.min(x1, x2) - r) / width))
    const right = Math.min(COLUMNS, Math.ceil((Math.max(x1, x2) + r) / width))
    const top = Math.max(0, Math.floor((Math.min(y1, y2) - r) / height))
    const bottom = Math.min(ROWS, Math.ceil((Math.max(y1, y2) + r) / height))
    // Plain numbers here: a pair made for every cell is half a megabyte of garbage per picture.
    for (let j = top; j < bottom; j++)
      for (let i = left; i < right; i++) {
        const x = i * width + 2.5 - x1
        const y = j * height + 4 - y1
        const u = clamp((x * vx + y * vy) / long)
        const px = x - vx * u
        const py = y - vy * u
        const radius = r1 + (r2 - r1) * u
        const m = px * px + py * py
        if (m >= radius * radius) continue
        const up = Math.sqrt(radius * radius - m)
        const cell = j * COLUMNS + i
        if (up + z <= front[cell]!) continue
        front[cell] = up + z
        lum[cell] = (0.1 + 0.95 * Math.max(0, (-0.36 * px - 0.38 * py + 0.85 * up) / radius)) * tone
      }
  }
  const set = TONES[side]
  const color = PALETTE.indexOf(SHADES[side][0])
  for (let cell = 0; cell < lum.length; cell++) inside[cell] = lum[cell]! >= 0 ? 1 : 0
  trim()
  for (let cell = 0; cell < lum.length; cell++) {
    if (!inside[cell]) continue
    cells.glyph[cell] = edge(inside, COLUMNS, ROWS, cell % COLUMNS, Math.floor(cell / COLUMNS), true) || set.charCodeAt(clamp(Math.round(lum[cell]! * (set.length - 1)), 1, set.length - 1))
    cells.color[cell] = color
  }
  return { x: f.x + a.hx * f.s, y: f.y + (a.hy - 60) * f.s }
}

/** How far the strokes of a hit fly, and how thick they are. */
export const REACH = 26
export const STROKE = 3.5
/** A hit: strokes that fly outward and shrink. `part` goes from 0 to 1, `size` is where they start. */
export interface Hit extends Point {
  part: number
  size: number
}
/** What to draw around the figures, in the frame's own pixels. */
export interface DemoScene {
  /** The spark, ember or bomb. `r` is 0 when there is none. */
  ball: Point & { r: number; value: string }
  crown: (Point & { /** Degrees. */ turn: number }) | null
  /** Points just made, shown beside the left opening. */
  gain: string
  hits: readonly Hit[]
  /** Where the ball just was, newest first. */
  trail: readonly Point[]
}

export const createDemoCells = (): Cells => createCells(TINY, COLUMNS, ROWS)

/** Seconds the world holds still when something is hit, and seconds the strokes of a hit fly. */
const HELD = 0.07
const STROKES = 0.24
/** How fast sparks fall. */
const FALL = 190

const fly = (from: Point, to: Point, p: number, arc: number): Point => ({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p - arc * 4 * p * (1 - p) })
/** Where the ball was in the last moments of its flight. */
const trailOf = (from: Point, to: Point, p: number, arc: number) => Array.from({ length: 7 }, (_, i) => fly(from, to, Math.max(0, p - i * 0.045), arc))

/** Draws one moment of a demo into its grid. */
export function drawDemo(cells: Cells, demo: Demo, seconds: number): DemoScene {
  const raw = clamp(seconds, 0, CLIPS[demo].length)
  const { figures, act, back } = storyOf(demo)
  const t = raw > act ? Math.max(act, raw - HELD) : raw
  const [one, two] = figures as [Figure, Figure]
  cells.glyph.fill(0)
  const heads = figures.map((f, side) => paint(cells, f, t, side as Side)) as [Point, Point]

  const hits: Hit[] = []
  const strike = (x: number, y: number, since: number, size: number) => {
    if (since >= 0 && since <= STROKES) hits.push({ x, y: y + TOP, part: since / STROKES, size })
  }
  let ball = { x: 0, y: 0, r: 0, value: '' }
  let crown: DemoScene['crown'] = null
  let trail: Point[] = []
  let gain = ''
  const h = one.hand('r', act)
  switch (demo) {
    case 'swat': {
      const [from, to] = [{ x: h.x - 14, y: h.y - 6 }, { x: 8, y: 150 }]
      const p = (t - act) / 0.26
      strike(from.x, from.y, raw - act, 14)
      if (p <= 0) ball = { x: from.x, y: from.y - FALL * (act - t), r: 11, value: '' }
      else if (p < 1) {
        ball = { ...fly(from, to, p, 0), r: 11, value: '' }
        trail = trailOf(from, to, p, 0)
      }
      if (p > 0.95) gain = '+1'
      break
    }
    case 'hold': {
      const CAUGHT = 1.08
      const [TWO, THREE] = [1.85, 2.5]
      const [from, to] = [{ x: h.x, y: h.y - 34 }, { x: 6, y: 150 }]
      const pop = (since: number) => (t > since ? Math.exp(-(t - since) * 8) * 9 * Math.cos((t - since) * 20) : 0)
      const r = 11 + 7 * smooth((t - TWO) / 0.14) + 8 * smooth((t - THREE) / 0.14) + pop(TWO) + pop(THREE)
      const p = (t - act) / 0.3
      strike(from.x, from.y, raw - act, 17)
      if (t < CAUGHT) {
        const at = one.hand('r', CAUGHT)
        ball = { x: at.x, y: at.y - 22 - FALL * (CAUGHT - t), r: 11, value: '' }
      } else if (p <= 0) {
        const at = one.hand('r', t)
        ball = { x: at.x, y: at.y - 9 - r, r, value: String(1 + Number(t > TWO) + Number(t > THREE)) }
      } else if (p < 1) {
        ball = { ...fly(from, to, p, 6), r: 26, value: '3' }
        trail = trailOf(from, to, p, 6)
      }
      if (p > 0.95) gain = '+3'
      break
    }
    case 'crown': {
      const hit = two.actor.hit!
      const [from, target] = [{ x: h.x + 12, y: h.y - 4 }, { x: 386, y: 64 }]
      const p = (t - act) / (hit - act)
      const after = t - hit
      strike(from.x, from.y, raw - act, 14)
      strike(target.x, target.y, after, 16)
      if (p <= 0) ball = { x: from.x, y: from.y - FALL * (act - t), r: 11, value: '' }
      else if (p < 1) {
        ball = { ...fly(from, target, p, 0), r: 11, value: '' }
        trail = trailOf(from, target, p, 0)
      } else if (after < 0.7) ball = { x: target.x + 170 * after, y: target.y - 150 * after + 520 * after * after, r: 11, value: '' }
      const moved = after / 0.95
      if (moved <= 0) crown = { ...heads[1], turn: (heads[1].x - target.x) * 0.5 }
      else if (moved < 1) crown = { ...fly(target, heads[0], smooth(moved), 46), turn: tilt(moved) }
      else crown = { x: heads[0].x, y: heads[0].y + 5 * Math.exp(-(after - 0.95) * 9) * Math.cos(after * 24), turn: 0 }
      break
    }
    case 'bomb': {
      const BURST = 3.6
      let [x, vx] = [262, 0]
      for (let step = 0; step < t * RATE; step++) {
        const s = step / RATE
        if (s >= act && s < act + 0.008) vx = 250
        vx += (-1.2 * vx - (x > 410 ? 200 : 0)) / RATE
        x += vx / RATE
      }
      strike(236, 62, raw - act, 26)
      strike(x - 24, 62, t - back, 20)
      if (t < BURST) ball = { x: x + (t > 2.7 ? wander(t * 9, 2) * 4 : 0), y: 58 + Math.sin(t * 2.1) * 5, r: 26 + 14 * smooth((t - BURST + 0.35) / 0.35), value: '5' }
      else {
        gain = '+5'
        strike(x, 58, t - BURST, 34)
        strike(x, 58, t - BURST - 0.05, 20)
      }
    }
  }
  const down = <P extends Point>(at: P): P => ({ ...at, y: at.y + TOP })
  return { ball: down(ball), crown: crown && down(crown), gain, hits, trail: trail.map(down) }
}
