/** The photo strip, drawn from stored outlines and faces. No camera picture is ever part of it. */
import { SIDES, type PerSide, type Side } from '../contracts'
import { createCells, drawCells } from './cells'
import type { Face } from './faces'
import { FigureArt, type Shape, type View } from './figure'
import { BODY, clamp, FINE, sans, STRIP_BLUE, WHITE } from './look'
import { loadFonts } from './text'

/** One figure as it is kept for the strip: plain numbers, so it can be saved, sent and drawn again. */
export interface StoredFigure {
  side: Side
  /** Null for a moment of the round, where heads are blank. */
  face: Face | null
  /** In stage pixels, as it was on the screen. */
  shape: Shape
}
export interface StripFrame {
  figures: readonly StoredFigure[]
  /** True for a posed frame: a closer view with finer characters. */
  close: boolean
}
export interface Strip {
  /** From top to bottom: two moments from the rounds, then two poses. */
  frames: readonly StripFrame[]
  score: PerSide<number>
}

/** Points of a stored outline, and of a gap in it. Enough for hands and elbows. */
const POINTS = 64
const GAP = 12

/** Averages the points of a closed line down to `count`. */
function thin(line: ArrayLike<number>, count: number): number[] {
  const have = line.length / 2
  if (have <= count) return Array.from(line, Math.round)
  return Array.from({ length: count }, (_, k) => {
    const [from, to] = [Math.floor((k * have) / count), Math.floor(((k + 1) * have) / count)]
    let [x, y] = [0, 0]
    for (let i = from; i < to; i++) {
      x += line[i * 2]!
      y += line[i * 2 + 1]!
    }
    return [Math.round(x / (to - from)), Math.round(y / (to - from))]
  }).flat()
}

/** A copy of a figure as it is on the screen now. Null for a bare mask, which has no outline to keep. */
export function storeFigure(side: Side, shape: Shape, { scale, x, y }: View, face: Face | null): StoredFigure | null {
  const [atX, atY, long] = [(v: number) => Math.round(v * scale + x), (v: number) => Math.round(v * scale + y), (v: number) => Math.round(v * scale)]
  const place = (line: number[]) => line.map((v, i) => (i % 2 ? atY(v) : atX(v)))
  if (!shape.lines && !shape.pieces) return null
  return {
    side,
    face,
    shape: {
      ...(shape.lines && { lines: shape.lines.map((line, i) => place(thin(line, i ? GAP : POINTS))) }),
      ...(shape.pieces && { pieces: shape.pieces.map(([ax, ay, bx, by, ra, rb]) => [atX(ax), atY(ay), atX(bx), atY(by), long(ra), long(rb)] as const) }),
      size: +(shape.size * scale).toFixed(2),
      head: shape.head && { x: atX(shape.head.x), y: atY(shape.head.y), r: long(shape.head.r) },
      hands: shape.hands.map((hand) => ({ x: atX(hand.x), y: atY(hand.y), confidence: +hand.confidence.toFixed(1) })),
    },
  }
}

/** Sizes on a strip 252 wide. */
const WIDE = 252
const EDGE = 14
const BETWEEN = 8
const PICTURE = { width: WIDE - 2 * EDGE, height: 139 }
const FOOT = 46
/** Width of the saved picture. */
const SAVED = 1080
/** Height of a strip for its width, for `frames` pictures. */
export const stripHeight = (width: number, frames = 4) => Math.round((width * (EDGE + frames * (PICTURE.height + BETWEEN) + FOOT)) / WIDE)

/** The part of the stage in a picture: everybody with their hands, never narrower than 900. */
function crop({ figures, close }: StripFrame): { x: number; y: number; width: number } {
  if (close) return { x: 190, y: 60, width: 900 }
  let [left, right, top] = [1280, 0, 720]
  for (const { shape } of figures) {
    const points: [number, number, number][] = shape.lines ? Array.from({ length: shape.lines[0]!.length / 2 }, (_, i) => [shape.lines![0]![i * 2]!, shape.lines![0]![i * 2 + 1]!, 0]) : (shape.pieces ?? []).map(([, , x, y, , r]) => [x, y, r])
    for (const [x, y, r] of points) {
      left = Math.min(left, x - r)
      right = Math.max(right, x + r)
      top = Math.min(top, y - r)
    }
  }
  const ratio = PICTURE.height / PICTURE.width
  const width = clamp(right - left + 40, 900, 720 / ratio)
  return { x: clamp((left + right - width) / 2, 0, 1280 - width), y: clamp(top - 50, 0, 720 - width * ratio), width }
}

/** The word mark of design/logo/pass2/final, 113 by 28. */
export const WORD_MARK = 'M6.12 21C10.06 21 12.5 19.61 12.5 16.99C12.5 11.88 3.16 13.08 3.16 9.78C3.16 8.76 4.19 7.92 5.53 7.92C6.83 7.92 7.88 8.34 8.45 9.27L11.15 7.69C10.58 6.56 8.77 6 5.79 6C2.2 6 0 7.11 0 9.49C0 14.58 9.08 13.38 9.08 16.89C9.08 18.06 7.89 18.96 6.51 18.96C5.12 18.96 3.89 18.36 3.17 17.31L0.29 19C0.94 20.34 2.88 21 6.12 21ZM23.72 21C27.39 21 29.91 18.25 29.91 13.43C29.91 8.69 27.39 6 23.66 6C21.74 6 20.23 6.43 18.45 8.83L16.88 6L15 6L15 27L18 27L18 17.6C20.41 20.66 21.86 21 23.72 21ZM22.34 18.37C19.91 18.37 18 16.17 18 13.47C18 10.76 19.91 8.57 22.34 8.57C24.78 8.57 26.68 10.76 26.68 13.47C26.68 16.17 24.78 18.37 22.34 18.37ZM36.72 21C38.79 21 40.29 20.55 41.67 18.51L43.06 21L45 21L45 11.19C45 7.8 42.57 6 38.76 6C36.12 6 34.05 6.78 33.19 8.36L35.96 9.95C36.54 8.94 37.65 8.31 38.97 8.31C40.77 8.31 42 9.42 42 11.22C42 11.55 41.82 11.75 41.46 11.82L35.88 12.96C33.42 13.47 32.04 15 32.04 17.1C32.04 19.74 33.87 21 36.72 21ZM35.19 16.71C35.19 15.72 35.88 15.06 36.96 14.85L41.04 14.01C41.43 13.93 41.73 13.86 42 13.77L42 14.55C42 17.16 39.96 18.96 37.83 18.96C36.27 18.96 35.19 18.06 35.19 16.71ZM48 21L51 21L51 12.9C51 10.14 52.5 8.67 54.9 8.67L56.53 6C56.04 6 55.56 6 55.02 6C53.46 6 52.2 6.54 51.36 8.7L49.86 6L48 6ZM68.26 21L72.05 21L66.31 11.05L71.36 6L67.16 6L61 12.16L61 1L58 1L58 21L61 21L61 16.36L63.9 13.46L68.26 21ZM80.12 21C84.06 21 86.5 19.61 86.5 16.99C86.5 11.88 77.16 13.08 77.16 9.78C77.16 8.76 78.19 7.92 79.53 7.92C80.83 7.92 81.88 8.34 82.45 9.27L85.15 7.69C84.58 6.56 82.77 6 79.79 6C76.2 6 74 7.11 74 9.49C74 14.58 83.08 13.38 83.08 16.89C83.08 18.06 81.89 18.96 80.51 18.96C79.12 18.96 77.89 18.36 77.17 17.31L74.29 19C74.94 20.34 76.88 21 80.12 21ZM95.69 1A13 13 0 0 0 95.69 21L97.33 20.06A14 14 0 0 1 97.33 1.94ZM108.31 27A13 13 0 0 0 108.31 7L106.67 7.94A14 14 0 0 1 106.67 26.06ZM98 14A4 4 0 1 1 106 14A4 4 0 1 1 98 14Z'


/** The next picture on the screen, or a moment later when the page is hidden. */
const nextPicture = () => new Promise<void>((done) => {
  requestAnimationFrame(() => done())
  setTimeout(done, 100)
})
/** The figures of a frame. They are the same in every size, and each takes about 10 ms, so they are made once and one per picture. */
const made = new WeakMap<StripFrame, Promise<FigureArt[]>>()
function artsOf(frame: StripFrame): Promise<FigureArt[]> {
  const known = made.get(frame)
  if (known) return known
  const make = async () => {
    const arts: FigureArt[] = []
    for (const { side, shape, face } of frame.figures) {
      await nextPicture()
      const art = new FigureArt(frame.close ? FINE : BODY, side)
      art.update(shape, undefined, face)
      arts.push(art)
    }
    return arts
  }
  const arts = make()
  made.set(frame, arts)
  return arts
}

/** Draws the strip and sets the size of the canvas: `width` pixels wide and `stripHeight` high. */
export async function drawStrip(canvas: HTMLCanvasElement, strip: Strip, width: number): Promise<void> {
  await loadFonts()
  await Promise.allSettled([sans(26), FINE.font, BODY.font].map((font) => document.fonts.load(font)))
  const arts: FigureArt[][] = []
  for (const frame of strip.frames) arts.push(await artsOf(frame))
  await nextPicture()
  canvas.width = width
  canvas.height = stripHeight(width, strip.frames.length)
  const ctx = canvas.getContext('2d')!
  if (width >= SAVED) return await paint(ctx, strip, arts, width, false)
  // Rows of tiny characters fall between the pixels and leave stripes, so a small strip is a large one made smaller.
  const large = document.createElement('canvas')
  const times = Math.ceil(SAVED / width)
  large.width = width * times
  large.height = canvas.height * times
  await paint(large.getContext('2d')!, strip, arts, large.width, true)
  await nextPicture()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(large, 0, 0, canvas.width, canvas.height)
}

/**
 * One frame per picture of the screen, since all four at once hold a slow computer up for several pictures.
 * `small` thickens the characters and lightens the blue, or the figures would turn grey when they are made smaller.
 */
async function paint(ctx: CanvasRenderingContext2D, { frames, score }: Strip, arts: readonly FigureArt[][], width: number, small: boolean): Promise<void> {
  const { canvas } = ctx
  const unit = width / WIDE
  ctx.setTransform(unit, 0, 0, unit, 0, 0)
  ctx.fillStyle = WHITE
  ctx.fillRect(0, 0, WIDE, canvas.height / unit)
  for (const [i, frame] of frames.entries()) {
    if (i) await nextPicture()
    const cells = createCells(frame.close ? FINE : BODY)
    const part = crop(frame)
    const scale = PICTURE.width / part.width
    for (const [k, { side }] of frame.figures.entries()) arts[i]![k]!.paint(cells, side === 1 && small ? STRIP_BLUE : side * 3)
    ctx.save()
    ctx.translate(EDGE, EDGE + i * (PICTURE.height + BETWEEN))
    ctx.beginPath()
    ctx.rect(0, 0, PICTURE.width, PICTURE.height)
    ctx.clip()
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, PICTURE.width, PICTURE.height)
    ctx.scale(scale, scale)
    ctx.translate(-part.x, -part.y)
    drawCells(ctx, cells, 0, 0, small ? 1.5 : 0)
    ctx.restore()
  }
  const foot = canvas.height / unit - EDGE
  ctx.fillStyle = '#000000'
  ctx.font = sans(26)
  for (const side of SIDES) {
    ctx.textAlign = side ? 'right' : 'left'
    ctx.fillText(String(score[side]), side ? WIDE - EDGE : EDGE, foot - 4)
  }
  ctx.translate(WIDE / 2 - 89 / 2, foot - 24)
  ctx.scale(89 / 113, 89 / 113)
  ctx.fill(new Path2D(WORD_MARK))
}

/** The strip as the picture that is saved: PNG, 1080 wide. */
export async function createStripPicture(strip: Strip): Promise<File> {
  const canvas = document.createElement('canvas')
  await drawStrip(canvas, strip, SAVED)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('The picture could not be made.')
  return new File([blob], 'sparks.png', { type: 'image/png' })
}
