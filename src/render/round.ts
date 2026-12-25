/** Everything in a round that is not a person: solid white shapes, the openings and the scores. */
import { SIDES, STAGE, type GameEvent, type PerSide, type Point, type RoundSnapshot, type Side } from '../contracts'
import { clamp, INK, sans, SHADES, smooth, WHITE } from './look'
import { Rolling, SCORE_BOTTOM } from './text'
import { tilt } from './tutorial'
import { drawnAt, spreadAt } from '../wide'

const CROWN = 'M4 6L20 20L38 4L56 20L72 6V38H4Z'
const CROWN_FLIGHT = 0.95
/** Seconds after which a crown on the other side is a new one and does not fly over. */
const CROWN_LOST = 1
/** A number on a ball this close to a score reads as one of its digits, in stage pixels. */
const APART = 48

/** The nameplate at the bottom, in stage pixels. Under it nothing goes on, so a spark ends at its edge. */
const PLATE = { left: 530, right: 750, top: 640 }
const PLATE_GAP = 5
/** How large a spark is drawn: it shrinks away in front of the nameplate instead of standing out behind it like a bump. */
const besidePlate = (x: number, y: number, r: number, margin: number) => Math.min(r, Math.hypot(Math.max(PLATE.left + margin - x, 0, x - margin - PLATE.right), Math.max(PLATE.top - y, 0)) - PLATE_GAP)

/** A solid ball with its value on it. `value` '' shows none. */
export function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, value: string): void {
  if (r <= 0) return
  ctx.fillStyle = WHITE
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  if (!value) return
  ctx.fillStyle = INK
  ctx.font = sans(Math.round(r * 1.05))
  ctx.textAlign = 'center'
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = ctx.measureText(value)
  ctx.fillText(value, x, y + (up - down) / 2)
}

/** `solid` false draws only the line: it cannot be taken right now. */
export function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1, turn = 0, solid = true): void {
  const path = new Path2D(CROWN)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.scale(scale, scale)
  ctx.translate(-38, -21)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 4
  ctx.strokeStyle = ctx.fillStyle = WHITE
  ctx.stroke(path)
  if (solid) ctx.fill(path)
  ctx.restore()
}

/** An opening. `wide` is 1 at rest and more just after something went in. `right` is where the stage ends. */
export function drawOpening(ctx: CanvasRenderingContext2D, side: Side, y: number, height: number, wide: number, right: number): void {
  const width = 6 * wide
  ctx.fillStyle = SHADES[side][0]
  ctx.beginPath()
  ctx.roundRect(side ? right - 12 - width : 12, y - height / 2, width, height, 3)
  ctx.fill()
}

/** Something that goes on for a moment after an event. */
interface Burst extends Point {
  kind: 'ring' | 'shrink'
  r: number
  time: number
}
interface Ripple extends Point {
  time: number
}
const RIPPLE = 0.4

/** Everything comes in the places of the rules, and is drawn where `drawnAt` puts it in a window `stretch` times as wide. */
export class RoundArt {
  stretch = 1
  private readonly scores: PerSide<Rolling> = [new Rolling(), new Rolling()]
  /** Seconds since something went into each opening, since each ember grew, and since the bomb was hit or ticked. */
  private readonly scored: PerSide<number> = [9, 9]
  private readonly grown: PerSide<number> = [9, 9]
  private ticked = 9
  private bursts: Burst[] = []
  private readonly ripples: PerSide<Ripple | null> = [null, null]
  private crown: (Point & { side: Side }) | null = null
  private crownFrom: Point | null = null
  /** Seconds since the crown was put on, and since it was last seen. */
  private crowned = 9
  private crownGone = 9
  private clock = Infinity
  private readonly lastEmber: PerSide<number> = [0, 0]
  private lastBomb = 0

  private readonly still: boolean

  constructor(still: boolean) {
    this.still = still
  }

  /** Takes in what happened. Call it once per picture, before drawing. */
  step(snapshot: RoundSnapshot, events: readonly GameEvent[], seconds: number): void {
    if (snapshot.time < this.clock) this.start(snapshot)
    this.clock = snapshot.time
    for (const side of SIDES) {
      this.scores[side].step(this.still ? 9 : seconds)
      if (this.still) this.scores[side].set(snapshot.score[side])
      else this.scores[side].roll(snapshot.score[side])
      this.scored[side] += seconds
      this.grown[side] += seconds
      const ripple = this.ripples[side]
      if (ripple && (ripple.time += seconds) > RIPPLE) this.ripples[side] = null
    }
    this.ticked += seconds
    this.crowned += seconds
    for (const burst of this.bursts) burst.time += seconds
    this.bursts = this.bursts.filter((burst) => burst.time < 0.35)
    if (!this.still) for (const event of events) this.happen(event)
    for (const side of SIDES) this.lastEmber[side] = snapshot.embers[side]?.r ?? this.lastEmber[side]
    this.lastBomb = snapshot.bomb?.r ?? this.lastBomb
    this.followCrown(snapshot, seconds)
  }

  /** How much brighter a player's characters are at a place: a ring that runs through the body from where it was hit. */
  ripple(side: Side): ((x: number, y: number) => number) | undefined {
    const ripple = this.ripples[side]
    if (!ripple) return undefined
    const r = 20 + (ripple.time / RIPPLE) * 260
    const at = drawnAt(ripple.x, this.stretch)
    return (x, y) => 0.5 * clamp(1 - Math.abs(Math.hypot(x - at, y - ripple.y) - r) / 26) * (1 - ripple.time / RIPPLE)
  }

  draw(ctx: CanvasRenderingContext2D, snapshot: RoundSnapshot, wins: PerSide<number>): void {
    const { opening, sparks, embers, bomb } = snapshot
    const { stretch, right } = this
    for (const side of SIDES) {
      drawOpening(ctx, side, opening.y, opening.height, 1 + 1.6 * (1 - smooth(this.scored[side] / 0.35)), right)
      this.scores[side].draw(ctx, side, SHADES[side][0], right)
      for (const k of [0, 1]) {
        ctx.fillStyle = k < wins[side] ? SHADES[side][0] : SHADES[0][2]
        ctx.beginPath()
        ctx.roundRect(side ? right - 68 - k * 40 : 36 + k * 40, 132, 32, 6, 3)
        ctx.fill()
      }
    }
    for (const { x: at, y, vx, vy, r: full, value: worth, thrownBy } of sparks) {
      const x = drawnAt(at, stretch)
      const r = besidePlate(x, y, full, (right - STAGE.width) / 2)
      if (r <= 0) continue
      const value = worth > 1 && this.apart(x, y, r) ? String(worth) : ''
      if (thrownBy === null) {
        drawBall(ctx, x, y, r, value)
        this.keepScores(ctx, x, y, r, () => ctx.arc(x, y, r, 0, Math.PI * 2))
      } else this.drawThrow(ctx, x, y, vx * spreadAt(at, stretch), vy, r, value)
    }
    for (const side of SIDES) {
      const ember = embers[side]
      if (!ember) continue
      const t = this.grown[side]
      const r = ember.r + (t < 0.6 ? Math.exp(-t * 9) * ember.r * 0.25 * Math.cos(t * 22) : 0)
      // Near its end an ember trembles more and more.
      const shake = this.still ? 0 : clamp((ember.burn - 0.65) / 0.35) * 4
      const at = drawnAt(ember.x, stretch)
      const [x, y] = [at + Math.sin(snapshot.time * 71) * shake, ember.y - ember.r + Math.sin(snapshot.time * 53) * shake]
      if (this.apart(at, ember.y - ember.r, ember.r)) drawBall(ctx, x, y, r, String(ember.value))
      else {
        // Held up beside a score, "12" and "4" would read as 124: the ember goes without its number, and the score stays readable on it.
        drawBall(ctx, x, y, r, '')
        this.keepScores(ctx, x, y, r, () => ctx.arc(x, y, r, 0, Math.PI * 2))
      }
    }
    if (this.crown && this.crownGone === 0) this.drawCrown(ctx, snapshot)
    if (bomb) {
      const last = this.still ? 0 : clamp(1 - bomb.secondsLeft)
      drawBall(ctx, drawnAt(bomb.x, stretch) + Math.sin(snapshot.time * 67) * last * 3, bomb.y, bomb.r * (1 + 0.12 * Math.exp(-this.ticked * 12)), String(bomb.value))
    }
    for (const { kind, x: at, y, r, time } of this.bursts) {
      const x = drawnAt(at, stretch)
      const p = time / 0.35
      if (kind === 'shrink') drawBall(ctx, x, y, r * (1 - smooth(p * 1.6)), '')
      else {
        ctx.strokeStyle = WHITE
        ctx.lineWidth = 12 * (1 - p)
        ctx.beginPath()
        ctx.arc(x, y, r * (1 + 2 * (1 - (1 - p) ** 3)), 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }

  /** Where the stage ends. */
  private get right(): number {
    return STAGE.width * this.stretch
  }

  /** Whether a ball is far enough from both scores to carry a number of its own. */
  private apart(x: number, y: number, r: number): boolean {
    const far = r + APART
    return y > SCORE_BOTTOM + far || SIDES.every((side) => (side ? this.right - x : x) > this.scores[side].end() + far)
  }

  /** The part of the stage that belongs to a score and its bars: no characters stand there, or they could not be read. */
  room(side: Side): [left: number, top: number, right: number, bottom: number] {
    const wide = Math.max(116, this.scores[side].end() + 8)
    return side ? [this.right - wide, 0, this.right, 148] : [0, 0, wide, 148]
  }

  /** Where a solid white shape lies on a score, the digits go on in black: a white spark on a white 2 would hide it. `trace` adds the shape to the path. */
  private keepScores(ctx: CanvasRenderingContext2D, x: number, y: number, far: number, trace: () => void): void {
    if (y > SCORE_BOTTOM + far || SIDES.every((side) => (side ? this.right - x : x) > this.scores[side].end() + far)) return
    ctx.save()
    ctx.beginPath()
    trace()
    ctx.clip()
    for (const side of SIDES) this.scores[side].draw(ctx, side, INK, this.right)
    ctx.restore()
  }

  private start(snapshot: RoundSnapshot): void {
    for (const side of SIDES) {
      this.scores[side].set(snapshot.score[side])
      this.scored[side] = this.grown[side] = 9
      this.ripples[side] = null
    }
    this.bursts = []
    this.crown = this.crownFrom = null
    this.crownGone = 9
  }

  private happen(event: GameEvent): void {
    const { x, y } = event
    switch (event.type) {
      case 'sparkScored':
        this.scored[event.side] = 0
        break
      case 'emberCaught':
        this.ripples[event.side] = { x, y, time: 0 }
        this.grown[event.side] = 0
        break
      case 'emberGrown':
        this.grown[event.side] = 0
        break
      case 'emberBurned':
        this.bursts.push({ kind: 'shrink', x, y: y - this.lastEmber[event.side], r: this.lastEmber[event.side], time: 0 })
        break
      case 'throwBlocked':
        this.ripples[event.side] = { x, y, time: 0 }
        break
      case 'emberKnocked':
      case 'crownHit':
        // `side` made the throw: the hit shows on the other one.
        this.ripples[event.side === 0 ? 1 : 0] = { x, y, time: 0 }
        break
      case 'bombDropped':
      case 'bombTicked':
      case 'bombShoved':
      case 'bombKnocked':
        this.ticked = 0
        break
      case 'bombBurst':
        this.bursts.push({ kind: 'ring', x, y, r: this.lastBomb, time: 0 })
        break
    }
  }

  private followCrown({ crowns }: RoundSnapshot, seconds: number): void {
    const side = crowns[0] ? 0 : crowns[1] ? 1 : null
    if (side === null) {
      this.crownGone += seconds
      return
    }
    const { x, y } = crowns[side]!
    const passed = this.crown && this.crown.side !== side && this.crownGone < CROWN_LOST
    if (passed || !this.crown || this.crownGone >= CROWN_LOST) {
      this.crownFrom = passed ? { x: this.crown!.x, y: this.crown!.y } : null
      this.crowned = 0
    }
    this.crown = { side, x, y }
    this.crownGone = 0
  }

  private drawCrown(ctx: CanvasRenderingContext2D, snapshot: RoundSnapshot): void {
    const { side, y } = this.crown!
    const x = drawnAt(this.crown!.x, this.stretch)
    const p = this.still ? 1 : clamp(this.crowned / CROWN_FLIGHT)
    const solid = !snapshot.crowns[side]!.safe
    const from = this.crownFrom
    if (!from) return drawCrown(ctx, x, y, 0.4 + 0.6 * smooth(p * 2), 0, solid)
    const go = smooth(p)
    const start = drawnAt(from.x, this.stretch)
    drawCrown(ctx, start + (x - start) * go, from.y + (y - from.y) * go - 46 * 4 * p * (1 - p), 1, tilt(p), solid)
  }

  /** A throw is longer the faster it flies, so it can be told from a falling spark. */
  private drawThrow(ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, r: number, value: string): void {
    const speed = Math.hypot(vx, vy)
    const long = 1 + clamp(speed / 1500, 0.15, 0.7)
    const back = (r * (long - 1)) / (speed || 1)
    const trace = () => ctx.ellipse(x - vx * back, y - vy * back, r * long, r, Math.atan2(vy, vx), 0, Math.PI * 2)
    ctx.fillStyle = WHITE
    ctx.beginPath()
    trace()
    ctx.fill()
    this.keepScores(ctx, x, y, 2 * r * long, trace)
    if (value) drawBall(ctx, x, y, r, value)
  }
}
