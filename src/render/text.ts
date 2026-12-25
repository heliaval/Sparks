/** Numbers that roll and words that rise: the only two text effects. */
import type { Side } from '../contracts'
import inconsolata from '@fontsource-variable/inconsolata/files/inconsolata-latin-wght-normal.woff2'
import satoshi from '../fonts/Satoshi-Variable.woff2'
import { clamp, sans } from './look'

/** Where to put the line so that letters stand in the middle of a box of this height, as a browser does it. */
function baseline(ctx: CanvasRenderingContext2D, height: number): number {
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText('0')
  return (height - up - down) / 2 + up
}

const FIGURES = '700 96px "Satoshi Figures", Satoshi, sans-serif'
/** What a canvas cannot ask for, so each is a font of its own. */
const FONTS = [
  // Figures of one width.
  ['Satoshi Figures', satoshi, { weight: '300 900', featureSettings: '"tnum"' }],
  // Characters without everything that joins or moves neighbors. No figure uses it, and leaving it out makes drawing them a fifth faster.
  ['Inconsolata Cells', inconsolata, { weight: '200 900', featureSettings: ['liga', 'calt', 'clig', 'ccmp', 'locl', 'kern', 'mark', 'mkmk', 'rlig', 'rclt'].map((name) => `"${name}" 0`).join() }],
] as const
let fonts: Promise<unknown> | undefined
/** Loads them once. Until then, and when it fails, the usual ones do as well. */
export function loadFonts(): Promise<unknown> {
  return (fonts ??= Promise.allSettled(FONTS.map(async ([name, url, options]) => document.fonts.add(await new FontFace(name, `url(${url})`, options).load()))))
}

/** Lower end of the scores, in stage pixels. */
export const SCORE_BOTTOM = 120
const ROLL = 0.55
/** cubic-bezier(.2, .85, .25, 1), close enough to not see the difference. */
const roll = (p: number) => 1 - (1 - clamp(p)) ** 4

/** A score as wheels that only ever roll forward: more points roll further, and lost points go on around to the smaller number. */
export class Rolling {
  value = 0
  /** Where each wheel starts and ends, ones first. A wheel shows its place modulo 10. */
  private from: number[] = [0]
  private to: number[] = [0]
  private wide = 1
  private time = ROLL

  /** Shows the number without rolling. */
  set(value: number): void {
    this.value = value
    this.to = [...String(value)].reverse().map(Number)
    this.from = [...this.to]
    this.wide = this.to.length
    this.time = ROLL
  }

  roll(value: number): void {
    if (value === this.value) return
    const now = this.places()
    this.wide = this.width()
    const digits = String(value).length
    this.from = Array.from({ length: digits }, (_, k) => now[k] ?? 0)
    this.to = this.from.map((_, k) => {
      const unit = 10 ** k
      const [old, next] = [Math.floor(this.value / unit), Math.floor(value / unit)]
      return (this.to[k] ?? 0) + (next >= old ? next - old : (((next - old) % 10) + 10) % 10)
    })
    this.value = value
    this.time = 0
  }

  step(seconds: number): void {
    this.time += seconds
  }

  /** The place of every wheel now, ones first. */
  places(): number[] {
    const p = roll(this.time / ROLL)
    return this.to.map((end, k) => (this.from[k] ?? 0) + (end - (this.from[k] ?? 0)) * p)
  }

  /** Stage pixels from the side of the stage to the inner end of the number. */
  end(): number {
    return 32 + this.width() * 64
  }

  private width(): number {
    return this.wide + (this.to.length - this.wide) * roll(this.time / ROLL)
  }

  /** Draws the number in its corner: 96 px, 32 px from the side. `right` is where the stage ends. */
  draw(ctx: CanvasRenderingContext2D, side: Side, color: string, right: number): void {
    const [WIDE, HIGH, GAP, TOP] = [60, 96, 4, 24]
    ctx.save()
    ctx.fillStyle = color
    ctx.font = FIGURES
    ctx.textAlign = 'center'
    ctx.fontKerning = 'none'
    const line = baseline(ctx, HIGH)
    // On the left the ones move over to make room for the tens. On the right they stay.
    const ones = side === 0 ? 32 + (this.width() - 1) * (WIDE + GAP) : right - 32 - WIDE
    ctx.beginPath()
    ctx.rect(0, TOP, right, HIGH)
    ctx.clip()
    this.places().forEach((place, k) => {
      const x = ones - k * (WIDE + GAP) + WIDE / 2
      const digit = Math.floor(place)
      const part = place - digit
      ctx.fillText(String(digit % 10), x, TOP + line - part * HIGH)
      if (part > 0.001) ctx.fillText(String((digit + 1) % 10), x, TOP + line + (1 - part) * HIGH)
    })
    ctx.restore()
  }
}

/**
 * Letters rise from behind an edge, one after the other, and leave upward together. `since` is the time since they started,
 * `until` the time to the end of the leaving, as a negative number. `still` shows them in place.
 */
export function riseText(ctx: CanvasRenderingContext2D, text: string, size: number, top: number, since: number, until: number, still: boolean): void {
  if (since < 0 || until > 0) return
  const height = Math.round(size * 1.24)
  ctx.save()
  ctx.font = sans(size)
  ctx.textAlign = 'left'
  ctx.fontKerning = 'none'
  const spacing = -0.01 * size
  const widths = [...text].map((letter) => ctx.measureText(letter).width + spacing)
  const line = baseline(ctx, height)
  let x = 640 - widths.reduce((sum, width) => sum + width, 0) / 2
  ctx.beginPath()
  ctx.rect(0, top, 1280, height)
  ctx.clip()
  const leave = still ? 0 : clamp((until + 0.26) / 0.26) ** 3
  ;[...text].forEach((letter, i) => {
    const rise = still ? 1 : 1 - (1 - clamp((since - i * 0.032) / 0.62)) ** 4
    if (rise > 0) {
      ctx.save()
      ctx.translate(x, top + height + (1 - rise - leave) * 1.1 * height)
      ctx.rotate(((1 - rise) * 9 * Math.PI) / 180)
      ctx.fillText(letter, 0, line - height)
      ctx.restore()
    }
    x += widths[i]!
  })
  ctx.restore()
}
