/** The large eye that looks around while nobody is there. Same drawing as design/layout/eye.mjs. */
import type { Point } from '../contracts'
import { createCells, type Cells } from './cells'
import { BLUE, BODY, clamp, PALETTE, TONES, toward, WHITE } from './look'

const [COLUMNS, ROWS] = [160, 46]
/** Where the eye's grid starts on the stage. */
export const EYE_AT: Point = { x: 160, y: 92 }
/** Radius of the spark that is its pupil. */
export const PUPIL = 30
const HALF = 440
const IRIS = 142
const SET = TONES[0]
const [WHITE_CELL, BLUE_CELL] = [PALETTE.indexOf(WHITE), PALETTE.indexOf(BLUE)]

export interface EyeState {
  /** Where it looks, -1 to 1. */
  x: number
  y: number
  /** 0 shut, 1 open. */
  open: number
  /** 0 idle, 1 locked onto somebody. */
  focus: number
}

export const createEyeCells = (): Cells => createCells(BODY, COLUMNS, ROWS)

/** Draws the eye into its grid and returns the place of the pupil on the stage, or null when the eye is shut. */
export function drawEye(cells: Cells, { x: gx, y: gy, open: wide, focus }: EyeState): Point | null {
  const { glyph, color } = cells
  const { width: w, height: h } = BODY
  glyph.fill(0)
  const open = wide * (1 - 0.2 * focus)
  const cx = (COLUMNS * w) / 2
  const cy = 236
  const [ix, iy] = [cx + gx * 175, cy - 6 + gy * 52]
  const squeeze = Math.sqrt(1 - gx * gx * 0.22)
  const hole = 58 - 16 * focus
  const upper = (x: number) => {
    const u = Math.abs(x - cx) / HALF
    return u >= 1 ? cy : cy + 26 - (206 * open + 6) * (1 - u ** 2.1) ** 0.92 + gy * 14 * (1 - u)
  }
  const lower = (x: number) => {
    const u = Math.abs(x - cx) / HALF
    return u >= 1 ? cy : cy + 26 + 118 * (0.35 + 0.65 * open) * (1 - u ** 2) ** 1.05 - 24 * (1 - open)
  }
  const tone = (value: number, least: number) => SET.charCodeAt(clamp(Math.round(value * (SET.length - 1)), least, SET.length - 1))
  const line = (slope: number) => (Math.abs(slope) < 0.35 ? '-' : slope > 0 ? '\\' : '/').charCodeAt(0)
  for (let i = 0; i < COLUMNS; i++) {
    const x = i * w + 3
    const u = Math.abs(x - cx) / HALF
    if (u >= 1) continue
    const [a, b] = [upper(x), lower(x)]
    const [s, t] = [(upper(x + 3) - upper(x - 3)) / 6, (lower(x + 3) - lower(x - 3)) / 6]
    for (let j = 0; j < ROWS; j++) {
      const cell = j * COLUMNS + i
      const y = j * h + 5
      color[cell] = WHITE_CELL
      if (Math.abs(y - a) <= 5 + Math.abs(s) * 3) glyph[cell] = line(s)
      else if (Math.abs(y - b) <= 5 + Math.abs(t) * 3) glyph[cell] = line(t)
      else if (u < 0.86 && Math.abs(y - (a - 34 * (1 - u * 0.7))) < 5) glyph[cell] = 46
      else if (y > a && y < b) {
        const [dx, dy] = [(x - ix) / squeeze, y - iy]
        const r = Math.hypot(dx, dy)
        const lid = Math.min(1, (y - a) / 46)
        if (r >= hole && r < IRIS) {
          const around = Math.atan2(dy, dx)
          const fiber = 0.5 + 0.5 * Math.sin(around * 23 + Math.sin(around * 7) * 2.2)
          glyph[cell] = tone((0.62 + 0.38 * fiber) * (0.72 + 0.42 * Math.max(0, (dy - dx * 0.4) / IRIS)) * (r > IRIS - 13 ? 1.25 : 1) * (0.35 + 0.65 * lid), 1)
          color[cell] = BLUE_CELL
        } else if (r >= IRIS + 11) glyph[cell] = tone((0.3 - 0.2 * u * u) * (0.25 + 0.75 * lid), 0)
      }
    }
  }
  return open < 0.3 ? null : { x: EYE_AT.x + ix, y: EYE_AT.y + iy }
}

const LOOKS: readonly (readonly [number, number])[] = [[0, 0], [-0.9, 0.1], [-0.9, 0.1], [0.55, -0.25], [0.95, 0.15], [0, 0.35], [-0.4, -0.3], [0, 0]]

/** The eye by itself: looks here and there and blinks, or follows somebody. */
export class Gaze implements EyeState {
  x = 0
  y = 0
  open = 1
  focus = 0
  private time = 0

  /** `at` is where somebody is on the stage. */
  look(at: Point | null, seconds: number): void {
    this.time += seconds
    const idle = LOOKS[Math.floor(this.time / 1.5) % LOOKS.length]!
    const [x, y] = at ? [clamp((at.x / 1280 - 0.5) * 2.2, -1, 1), clamp((at.y / 720 - 0.45) * 1.6, -0.6, 0.6)] : idle
    const part = toward(seconds, 0.1)
    this.x += (x - this.x) * part
    this.y += (y - this.y) * part
    this.focus += ((at ? 1 : 0) - this.focus) * toward(seconds, 0.17)
    this.open = blink(this.time % 6, 5.6, 0.3)
  }

  /** Wide open and looking straight ahead. */
  rest(): void {
    this.x = this.y = this.focus = this.time = 0
    this.open = 1
  }
}

/** How far the eye is open during a blink that starts at `at` and takes `long` seconds. */
export const blink = (time: number, at: number, long = 0.24) => (time > at && time < at + long ? Math.abs(((time - at) / long) * 2 - 1) : 1)
/** The eye while it lets somebody in: two quick blinks, then it shuts. */
export const letIn = (time: number) => (time > 0.6 ? clamp(1 - (time - 0.6) / 0.12) : Math.min(blink(time, 0.05), blink(time, 0.32)))
