import type { DecodeStrip, EncodeStrip, Side, StripOffer, StripPayload } from '../contracts'
import type { StoredFigure, StripFrame } from '../render'
// Not from the index: the rules import this folder, and the simulations around them run without fonts and canvas.
import { FACES, type Face } from '../render/faces'

/*
 * A strip is one large number, written with digits and capital letters because a QR code stores those in fewer dots.
 * Each field has a fixed number of possible values, and every number that is not a strip is refused.
 *
 * An outline costs about 13 bits a point. The points that say least are dropped, over all figures together, until the text is
 * short enough, so a raised arm keeps its points and a straight back needs none. The phone draws a smooth curve through the rest.
 */
const FORMAT = 1
const DAY = 86_400_000
const FIRST_DAY = Date.UTC(2026, 0, 1)
/** Finds links that were cut off or mistyped. */
const CHECK = 997n
/** With 65 letters of address before it, this still fits in a code of version 15 with medium correction. */
const LETTERS = 500
const ROOM = Math.floor(LETTERS * Math.log2(36)) - 11
/** Most points of one figure, gaps included. */
const POINTS = 28
/** A line through fewer is nothing. */
const LEAST = 3
/** Pieces the curve between two points is drawn in. */
const BETWEEN = 4
/** Stage pixels per step of a radius. */
const THICK = 4
/** Below the stage, where bodies go on. */
const BELOW = 1440
/** How many values each field can have. */
const SIZE = { format: 4, day: 4096, side: 3, score: 1024, frames: 4, sides: 4, face: 6, size: 64, radius: 64, sure: 4, hands: 3, gaps: 3, pieces: 8 }

/** The places a point can be, in stage pixels: the part of the stage that a picture shows and a little more. The last row means below. */
const AREAS = {
  far: { x: -16, y: -16, step: 8, columns: 165, rows: 93 },
  close: { x: 146, y: 16, step: 8, columns: 124, rows: 79 },
} as const
type Area = (typeof AREAS)[keyof typeof AREAS]
const areaOf = (close: boolean) => (close ? AREAS.close : AREAS.far)
const bottomOf = ({ y, step, rows }: Area) => y + step * (rows - 1)

const FACE_LIST: readonly (Face | null)[] = [null, FACES.smile, FACES.laugh, FACES.surprise, FACES.wink, FACES.straight]
const SIDES_LIST: readonly (readonly Side[])[] = [[0], [1], [0, 1], [1, 0]]

type Field = [value: number, size: number]
type Point = [x: number, y: number]

const step = (value: number, size: number) => Math.min(size - 1, Math.max(0, Math.round(value)))

/** What a closed line looks like down to the last row, so no point is spent on what nobody sees. */
function cut(line: ArrayLike<number>, bottom: number): Point[] {
  const cut: Point[] = []
  const count = line.length / 2
  for (let i = 0; i < count; i++) {
    const k = (i || count) - 1
    const [ax, ay, bx, by] = [line[k * 2]!, line[k * 2 + 1]!, line[i * 2]!, line[i * 2 + 1]!]
    if (ay < bottom !== by < bottom) cut.push([ax + ((bottom - ay) / (by - ay)) * (bx - ax), bottom])
    if (by < bottom) cut.push([bx, by])
  }
  return cut
}

/** How much of the shape goes with a point: the triangle with its neighbors. */
function worth(line: readonly Point[], i: number): number {
  const [ax, ay] = line.at(i - 1)!
  const [bx, by] = line[i]!
  const [cx, cy] = line[(i + 1) % line.length]!
  return Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2
}

/** Drops the point that is worth least from all these lines. Gaps can go away altogether, outlines cannot. */
function dropOne(figures: readonly Point[][][]): boolean {
  let least = Infinity
  let from: Point[] | null = null
  let at = 0
  for (const lines of figures)
    for (const [k, line] of lines.entries()) {
      if (line.length < LEAST || (k === 0 && line.length === LEAST)) continue
      for (let i = 0; i < line.length; i++) {
        const value = worth(line, i)
        if (value >= least) continue
        least = value
        from = line
        at = i
      }
    }
  if (!from) return false
  if (from.length === LEAST) from.length = 0
  else from.splice(at, 1)
  return true
}

const place = (x: number, y: number, area: Area): Field[] => [
  [step((x - area.x) / area.step, area.columns), area.columns],
  [step((y - area.y) / area.step, area.rows), area.rows],
]
const thick = (r: number): Field => [step(r / THICK, SIZE.radius), SIZE.radius]

function figureFields({ face, shape }: StoredFigure, lines: readonly Point[][] | null, area: Area): Field[] {
  const kept = lines?.filter((line) => line.length >= LEAST)
  const known = face ? FACE_LIST.findIndex((one) => one && one.mouth === face.mouth && one.eyes.join() === face.eyes.join()) : 0
  return [
    // A face that is not one of the five becomes a smile.
    [known < 0 ? 1 : known, SIZE.face],
    [step(shape.size * 20 - 1, SIZE.size), SIZE.size],
    [shape.head ? Math.max(1, thick(shape.head.r)[0]) : 0, SIZE.radius],
    ...(shape.head ? place(shape.head.x, shape.head.y, area) : []),
    [shape.hands.length, SIZE.hands],
    ...shape.hands.flatMap(({ x, y, confidence }): Field[] => {
      const sure = step(confidence * 4.8, SIZE.sure)
      return [[sure, SIZE.sure], ...(sure ? place(x, y, area) : [])]
    }),
    [kept ? 0 : shape.pieces!.length, SIZE.pieces],
    ...(kept
      ? [
          [kept.length - 1, SIZE.gaps] satisfies Field,
          ...kept.flatMap((line): Field[] => [[line.length - LEAST, POINTS - LEAST + 1], ...line.flatMap(([x, y]) => place(x, y, area))]),
        ]
      : shape.pieces!.flatMap(([ax, ay, bx, by, ra, rb]) => [...place(ax, ay, area), ...place(bx, by, area), thick(ra), thick(rb)])),
  ]
}

/** Throws when the strip holds something the game cannot produce, such as no pictures. Somebody out of the picture is left out. */
export const encodeStrip: EncodeStrip = ({ frames, score, day, side }) => {
  const pictures = frames
    .map(({ figures, close }) => ({
      close,
      figures: figures.flatMap((figure) => {
        const lines = figure.shape.lines?.map((line) => cut(line, bottomOf(areaOf(close)))) ?? null
        if (lines && lines[0]!.length < LEAST) return []
        for (let most = true; lines && most; ) most = lines.reduce((sum, line) => sum + line.length, 0) > POINTS && dropOne([lines])
        return [{ figure, lines }]
      }),
    }))
    .filter(({ figures }) => figures.length)
  const all = pictures.flatMap(({ figures }) => figures.flatMap(({ lines }) => (lines ? [lines] : [])))
  const fieldsOf = (): Field[] => [
    [FORMAT, SIZE.format],
    // A wrong clock costs the date and not the strip.
    [step((Date.parse(day) - FIRST_DAY) / DAY, SIZE.day), SIZE.day],
    [side === null ? 2 : side, SIZE.side],
    ...score.map((points): Field => [Math.min(points, SIZE.score - 1), SIZE.score]),
    [pictures.length - 1, SIZE.frames],
    ...pictures.flatMap(({ figures, close }): Field[] => [
      [close ? 1 : 0, 2],
      [SIDES_LIST.findIndex((sides) => sides.join() === figures.map(({ figure }) => figure.side).join()), SIZE.sides],
      ...figures.flatMap(({ figure, lines }) => figureFields(figure, lines, areaOf(close))),
    ]),
  ]
  let fields = fieldsOf()
  for (;;) {
    const over = fields.reduce((sum, [, size]) => sum + Math.log2(size), 0) - ROOM
    if (over <= 0) break
    for (let i = Math.ceil(over / 14); i > 0; i--) if (!dropOne(all)) throw new RangeError('This strip is too long for a link.')
    fields = fieldsOf()
  }
  let number = 0n
  for (const [value, size] of fields.reverse()) {
    if (!Number.isInteger(value) || value < 0 || value >= size) throw new RangeError('This strip cannot be written as a link.')
    number = number * BigInt(size) + BigInt(value)
  }
  return (number * CHECK + (number % CHECK)).toString(36).toUpperCase()
}

/** The smooth closed curve through the points. A handle follows the line between the neighbors and is a third of its own piece, so it cannot loop. */
function curve(points: readonly Point[], bottom: number): number[] {
  const count = points.length
  const handle = (i: number, toward: number): Point => {
    const from = points[(i + count) % count]!
    const next = points[(i + toward + count) % count]!
    const before = points[(i - toward + count) % count]!
    const span = Math.hypot(next[0] - before[0], next[1] - before[1]) || 1
    const reach = Math.hypot(next[0] - from[0], next[1] - from[1]) / 3 / span
    return [from[0] + (next[0] - before[0]) * reach, from[1] + (next[1] - before[1]) * reach]
  }
  return points.flatMap((from, i) => {
    const to = points[(i + 1) % count]!
    const [a, b] = [handle(i, 1), handle(i + 1, -1)]
    return Array.from({ length: BETWEEN }, (_, k) => {
      const t = k / BETWEEN
      const u = 1 - t
      const mix = (axis: 0 | 1) => Math.round(u ** 3 * from[axis] + 3 * u * u * t * a[axis] + 3 * u * t * t * b[axis] + t ** 3 * to[axis])
      const y = mix(1)
      return [mix(0), y >= bottom ? BELOW : y]
    }).flat()
  })
}

export const decodeStrip: DecodeStrip = (text) => {
  if (text.length > LETTERS || !/^[1-9A-Z][0-9A-Z]*$/.test(text)) return null
  let number = 0n
  for (const digit of text) number = number * 36n + BigInt(parseInt(digit, 36))
  const check = number % CHECK
  number /= CHECK
  if (number % CHECK !== check) return null
  const take = (size: number) => {
    const value = Number(number % BigInt(size))
    number /= BigInt(size)
    return value
  }
  if (take(SIZE.format) !== FORMAT) return null
  const day = new Date(FIRST_DAY + take(SIZE.day) * DAY).toISOString().slice(0, 10)
  const scanned = take(SIZE.side)
  const score: StripPayload['score'] = [take(SIZE.score), take(SIZE.score)]
  const frames = Array.from({ length: take(SIZE.frames) + 1 }, (): StripFrame => {
    const close = take(2) === 1
    const area = areaOf(close)
    const bottom = bottomOf(area)
    const point = (): Point => [area.x + take(area.columns) * area.step, area.y + take(area.rows) * area.step]
    const below = (y: number) => (y >= bottom ? BELOW : y)
    const figures = SIDES_LIST[take(SIZE.sides)]!.map((side): StoredFigure => {
      const face = FACE_LIST[take(SIZE.face)]!
      const size = (take(SIZE.size) + 1) / 20
      const r = take(SIZE.radius) * THICK
      const [x, y] = r ? point() : [0, 0]
      const head = r ? { x, y, r } : null
      const hands = Array.from({ length: take(SIZE.hands) }, () => {
        const confidence = Math.round((take(SIZE.sure) / 4.8) * 100) / 100
        const [x, y] = confidence ? point() : [0, 0]
        return { x, y, confidence }
      })
      const pieces = take(SIZE.pieces)
      if (pieces) {
        const piece = () => {
          const [[ax, ay], [bx, by]] = [point(), point()]
          return [ax, below(ay), bx, below(by), take(SIZE.radius) * THICK, take(SIZE.radius) * THICK] as const
        }
        return { side, face, shape: { pieces: Array.from({ length: pieces }, piece), size, head, hands } }
      }
      const lines = Array.from({ length: take(SIZE.gaps) + 1 }, () => curve(Array.from({ length: take(POINTS - LEAST + 1) + LEAST }, point), bottom))
      return { side, face, shape: { lines, size, head, hands } }
    })
    return { figures, close }
  })
  return number === 0n ? { frames, score, day, side: scanned === 2 ? null : (scanned as Side) } : null
}

/**
 * The address links lead to: the setting, or else the address of this page. Null when a phone could not
 * open it, because it is this computer's own address, a file, or not an address at all.
 */
export function publicAddress(setting: string | undefined, page: string): string | null {
  const address = setting?.trim()
  const text = !address ? page : /^[a-z]+:\/\//i.test(address) ? address : `https://${address}`
  if (!URL.canParse(text)) return null
  const { protocol, hostname, origin, pathname } = new URL(text)
  if (!/^https?:$/.test(protocol) || /(^|\.)localhost$|^127\.|^0\.0\.0\.0$|^\[::1?\]$/.test(hostname)) return null
  return origin + pathname.replace(/index\.html$/, '').replace(/\/?$/, '/')
}

/** A strip with its link, or without one when this address does not open on a phone. */
export function offerStrip(strip: StripPayload): StripOffer {
  const address = publicAddress(import.meta.env.VITE_PUBLIC_URL, location.href)
  return { strip, url: address && `${address}#/strip/${encodeStrip(strip)}` }
}
