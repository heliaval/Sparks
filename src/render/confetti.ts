/** The one burst of confetti when the strip appears, from both lower corners. Every piece follows a fixed curve, as in design/layout. */
import { STAGE } from '../contracts'
import { clamp, SHADES } from './look'

/** Seconds until the last piece is gone. */
export const CONFETTI_SECONDS = 7
const COLORS = [SHADES[0][0], SHADES[1][0], SHADES[1][1]] as const
const PIECES = 120
/** Air resistance, and how fast pieces drift down. */
const AIR = 1.7
const FALL = 175

/** The list beside the strip, as src/screens lays it out: a piece on a number of the same color would hide it. Pieces shrink away within `NEAR` of it. */
const LIST = { left: 888, right: 1160, top: 180, row: 52 }
const NEAR = 26

const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}
const pieces = Array.from({ length: PIECES }, (_, i) => ({
  side: i % 2 ? 1 : -1,
  up: 900 + chance(i) * 1250,
  out: 120 + chance(i + 200) * 1150,
  size: 5 + chance(i + 400) * 5,
  turned: chance(i + 600) * 6,
  turning: 2 + chance(i + 800) * 4,
  color: i % 5 < 2 ? 0 : i % 5 < 4 ? 1 : 2,
}))

/** `width` is that of the stage: the bursts start in its corners, and the list stands in the middle 1280. */
export function drawConfetti(ctx: CanvasRenderingContext2D, time: number, rows = 0, width: number = STAGE.width): void {
  if (time < 0 || time > CONFETTI_SECONDS) return
  const margin = (width - STAGE.width) / 2
  const slow = (1 - Math.exp(-AIR * time)) / AIR
  COLORS.forEach((color, c) => {
    ctx.fillStyle = color
    ctx.beginPath()
    pieces.forEach(({ side, up, out, size, turned, turning, color }, i) => {
      if (color !== c) return
      const x = width / 2 + side * (width / 2 + 30 - out * slow) + Math.sin(time * 2.2 + i) * 14 * Math.min(1, time)
      const y = 740 - (up + FALL) * slow + FALL * time
      if (y > 735) return
      const far = rows ? Math.hypot(Math.max(LIST.left + margin - x, 0, x - margin - LIST.right), Math.max(LIST.top - y, 0, y - LIST.top - rows * LIST.row + 24)) : Infinity
      const large = clamp((far - 8) / NEAR)
      if (!large) return
      const spin = turned + time * turning
      const [cos, sin] = [Math.cos(spin * 0.6), Math.sin(spin * 0.6)]
      // Half the width, which shrinks and grows as the piece turns over, and half the length.
      const [w, l] = [large * size * Math.cos(spin * 1.7), large * size * 0.85]
      ctx.moveTo(x - cos * w + sin * l, y - sin * w - cos * l)
      ctx.lineTo(x + cos * w + sin * l, y + sin * w - cos * l)
      ctx.lineTo(x + cos * w - sin * l, y + sin * w + cos * l)
      ctx.lineTo(x - cos * w - sin * l, y - sin * w + cos * l)
      ctx.closePath()
    })
    ctx.fill()
  })
}
