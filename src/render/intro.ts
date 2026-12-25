/** The opening of a round: its name, then what is new in it in a small frame. */
import { SIDES, type RoundNumber } from '../contracts'
import { drawCells, type Cells } from './cells'
import { clamp, SHADES, sans, WHITE } from './look'
import { drawBall, drawCrown } from './round'
import { riseText } from './text'
import { demoSeconds, drawDemo, FRAME, REACH, STROKE, type Demo } from './tutorial'

interface Step {
  demo: Demo
  words: string
  /** The moment that says most, for reduced motion. */
  still: number
}
/** What is new in each round. */
export const INTROS: Record<RoundNumber, readonly Step[]> = {
  1: [
    { demo: 'swat', words: 'Swat it to your side', still: 1.25 },
    { demo: 'hold', words: 'Hold it to grow it', still: 2.8 },
  ],
  2: [{ demo: 'crown', words: 'Take the crown', still: 2 }],
  3: [{ demo: 'bomb', words: 'Push the bomb away', still: 1.4 }],
}
const TITLE = 1.7
const GAP = 0.35
const END = 0.6
const AT = { x: 380, y: 88 }

/** Seconds the whole opening takes when nobody skips it. */
export const introSeconds = (round: RoundNumber): number => INTROS[round].reduce((sum, { demo }) => sum + demoSeconds(demo) + GAP, TITLE + END)

export function drawIntroFrame(ctx: CanvasRenderingContext2D, cells: Cells, round: RoundNumber, time: number, still: boolean): void {
  const steps = INTROS[round]
  ctx.fillStyle = WHITE
  riseText(ctx, `Round ${round}`, 144, 236, time - 0.1, time - TITLE + 0.05, still)

  let from = TITLE
  let index = 0
  while (index < steps.length - 1 && time > from + demoSeconds(steps[index]!.demo) + GAP) from += demoSeconds(steps[index++]!.demo) + GAP
  const step = steps[index]!
  const own = time - from
  riseText(ctx, step.words, 44, 440, own - 0.1, own - demoSeconds(step.demo) - GAP + 0.05, still)

  const total = introSeconds(round)
  const open = still ? Number(own >= 0 && time < total) : clamp((time - TITLE) / 0.28) * (1 - clamp((time - total + 0.4) / 0.25))
  if (open <= 0) return
  const scene = drawDemo(cells, step.demo, still ? step.still : Math.max(0, own))
  ctx.save()
  ctx.globalAlpha = open
  ctx.translate(AT.x + FRAME.width / 2, AT.y + FRAME.height / 2)
  ctx.scale(0.96 + 0.04 * open, 0.96 + 0.04 * open)
  ctx.translate(-FRAME.width / 2, -FRAME.height / 2)
  ctx.beginPath()
  ctx.roundRect(0, 0, FRAME.width, FRAME.height, 20)
  ctx.clip()
  ctx.fillStyle = '#121212'
  ctx.fillRect(0, 0, FRAME.width, FRAME.height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (scene.trail.length) {
    ctx.strokeStyle = '#5a5a5a'
    ctx.lineWidth = 5
    ctx.beginPath()
    for (const { x, y } of scene.trail) ctx.lineTo(x, y)
    ctx.stroke()
  }
  if (scene.hits.length) {
    ctx.strokeStyle = WHITE
    ctx.lineWidth = STROKE
    ctx.beginPath()
    for (const { x, y, part, size } of scene.hits)
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4 + 0.2
        const [near, far] = [size + REACH * part * part, size + REACH * (1 - (1 - part) ** 2)]
        ctx.moveTo(x + Math.cos(angle) * near, y + Math.sin(angle) * near)
        ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far)
      }
    ctx.stroke()
  }
  drawCells(ctx, cells)
  for (const side of SIDES) {
    ctx.fillStyle = SHADES[side][0]
    ctx.beginPath()
    ctx.roundRect(side ? FRAME.width - 5 : 0, 113, 5, 120, side ? [3, 0, 0, 3] : [0, 3, 3, 0])
    ctx.fill()
  }
  drawBall(ctx, scene.ball.x, scene.ball.y, scene.ball.r, scene.ball.value)
  if (scene.crown) drawCrown(ctx, scene.crown.x, scene.crown.y - 7, 40 / 76, scene.crown.turn)
  if (scene.gain) {
    ctx.fillStyle = WHITE
    ctx.font = sans(32)
    ctx.textAlign = 'left'
    ctx.fillText(scene.gain, 20, 184)
  }
  ctx.restore()
}
