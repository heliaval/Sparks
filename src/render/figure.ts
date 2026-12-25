/**
 * One person as characters. The outline is laid on the grid, softened until fingers and hair are gone, given the depth of a
 * rounded body, lit, and turned into characters.
 *
 * Nothing shimmers because every choice has some give: a cell changes sides, and a character changes to the next one, only when
 * the outline has clearly passed the point where it would have changed. Depth is a smooth surface over the whole shape, so a
 * small change at the edge stays a small change inside.
 */
import { GRID, SIDES, STAGE, type Figure, type Mask, type PerSide, type Person, type Point, type Side } from '../contracts'
import { edge, MOST_COLUMNS, type Cells } from './cells'
import { inFace, type Face } from './faces'
import { clamp, LIGHTS, smooth, TONES, type CellSize } from './look'
import { drawnAt } from '../wide'

/** A straight piece of a body with round ends. */
export type Piece = readonly [ax: number, ay: number, bx: number, by: number, ra: number, rb: number]

interface Hand extends Point {
  /** 0 to 1: how sure it is that a hand is here. */
  confidence: number
}
/** What a figure is made from: closed lines, the grid of a mask, or round pieces. All in stage pixels. */
export interface Shape {
  lines?: readonly ArrayLike<number>[]
  mask?: Mask
  pieces?: readonly Piece[]
  /** 1 is a player at the booth. */
  size: number
  head: (Point & { r: number }) | null
  hands: readonly Hand[]
}
/** From stage to screen: `x * scale + shift.x`. */
export interface View {
  scale: number
  x: number
  y: number
}
export const PLAIN: View = { scale: 1, x: 0, y: 0 }

export const personShape = (person: Pick<Person, 'outline' | 'gaps' | 'size' | 'head' | 'hands'>): Shape => ({
  lines: [person.outline, ...person.gaps],
  size: person.size,
  head: person.head.confidence > 0 && person.head.r > 0 ? person.head : null,
  hands: person.hands,
})

/** The same shape on past the bottom of the stage, for a view that shows what is below it. `into` holds the longer line, so only the small gaps are made anew. */
export function longer(shape: Shape, into: Float32Array): Shape {
  const line = shape.lines![0]!
  for (let i = 0; i < line.length; i += 2) {
    into[i] = line[i]!
    into[i + 1] = line[i + 1]! + (line[i + 1]! > STAGE.height - GRID.cell ? STAGE.height : 0)
  }
  // The gaps are copied too: a pose is kept one picture later, when the camera part may have its buffer back.
  return { ...shape, lines: [into.subarray(0, line.length), ...shape.lines!.slice(1).map((gap) => Float32Array.from(gap))] }
}

export const maskShape = (mask: Mask): Shape => ({ mask, size: 1, head: null, hands: [] })

/** The computer's simple body: its own shapes, with a neck so that the head does not float. */
export function figureShape({ head, torso, arm, armWidth, handRadius }: Figure): Shape {
  const r = Math.min(torso.width, torso.height) / 2
  const x = torso.x + torso.width / 2
  const [shoulder, elbow, hand] = arm
  return {
    pieces: [
      [head.x, head.y, head.x, head.y, head.r, head.r],
      [head.x, head.y, x, torso.y + r, head.r * 0.55, head.r * 0.6],
      ...(torso.height >= torso.width
        ? ([[x, torso.y + r, x, torso.y + torso.height - r, r, r]] as const)
        : ([[torso.x + r, torso.y + r, torso.x + torso.width - r, torso.y + r, r, r]] as const)),
      [shoulder.x, shoulder.y, elbow.x, elbow.y, armWidth / 2, armWidth / 2],
      [elbow.x, elbow.y, hand.x, hand.y, armWidth / 2, armWidth / 2],
      [hand.x, hand.y, hand.x, hand.y, handRadius, handRadius],
    ],
    size: 1,
    head,
    hands: [{ ...hand, confidence: 1 }],
  }
}

/** The computer and the mouse player are made by the rules: in a wide window their joints are spread like the sparks, and head, trunk and hand stay round. */
export function spreadFigure(figure: Figure, stretch: number): Figure {
  const { head, torso, arm } = figure
  const [shoulder, elbow, hand] = arm
  const middle = torso.x + torso.width / 2
  // The shoulder stays on the trunk, and the elbow follows it half the way
  const at = (x: number) => drawnAt(x, stretch)
  const out = at(middle) - middle
  const back = at(shoulder.x) - shoulder.x - out
  return {
    ...figure,
    head: { ...head, x: at(head.x) },
    torso: { ...torso, x: torso.x + out },
    arm: [{ ...shoulder, x: shoulder.x + out }, { ...elbow, x: at(elbow.x) - back / 2 }, { ...hand, x: at(hand.x) }],
  }
}

/** Softening of the outline, in stage pixels at size 1. Parts narrower than about this disappear. */
const SOFT = 9
/** How far the cover of a cell must pass one half before it changes sides. */
const GIVE = 0.1
/** How far a tone must be from the shown character, in characters, before another one is shown. */
const GIVE_TONE = 0.8
/** Strips per row that the outline is measured in. */
const STRIPS = 3
/** Rounds of solving for the depth: when somebody appears, and in every later picture. */
const FIRST = 90
const LATER = 6
/** A hand is a ball of this many head radii. */
const HAND = 0.6
/** The ball follows only what is more than this, in head radii. */
const LAX = 0.12

/** Shared room to work in, large enough for the finest grid. */
const ROOM = MOST_COLUMNS * 94
const parts = new Float32Array(ROOM)
/** From light to tone, looked up since it is needed for every cell. */
const CURVE = Float32Array.from({ length: 1024 }, (_, k) => (k / 1023) ** 0.9)
/** The characters of each side by tone. */
const CODES = TONES.map((tones) => Uint8Array.from(tones, (c) => c.charCodeAt(0)))
/** Stretches of a figure in one row: the row, the first cell, the one after the last, and an earlier stretch it hangs together with. And the cells of each piece. */
const RUNS = 1024
const runs = new Int32Array(RUNS * 4)
const pieceCells = new Int32Array(RUNS)
/** A piece beside the body smaller than this share of it is a hand that lost its arm. */
const OWN = 0.15
const crossings = Array.from({ length: 94 * STRIPS }, () => ({ count: 0, at: new Float32Array(64) }))

/** Range of cells, the ends not included. */
interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
const NOWHERE: Box = { left: 0, top: 0, right: 0, bottom: 0 }
/** Left, top, right and bottom of a shape while it is measured. */
const bounds = new Float64Array(4)
function add(x: number, y: number, r: number): void {
  if (x - r < bounds[0]!) bounds[0] = x - r
  if (y - r < bounds[1]!) bounds[1] = y - r
  if (x + r > bounds[2]!) bounds[2] = x + r
  if (y + r > bounds[3]!) bounds[3] = y + r
}

/** The pieces of a figure laid out for the inner loop, and those that reach a row. */
const piece = new Float64Array(32 * 12)
const row = new Uint16Array(32)
const PAD = 24
const line = new Float32Array(MOST_COLUMNS + 2 * PAD)
const half = new Float32Array(MOST_COLUMNS + 2 * PAD)
/**
 * Blurs `count` values: two running averages in a row, close to a bell curve of this width and as fast for a wide one as for a
 * narrow one. Past both ends the last value goes on, as a body does at the border of the picture.
 */
function blurAcross(values: Float32Array, start: number, count: number, sigma: number): void {
  const reach = Math.min(PAD - 1, (Math.sqrt(6 * sigma * sigma + 1) - 1) / 2)
  const whole = Math.floor(reach)
  const rest = reach - whole
  const share = 1 / (2 * reach + 1)
  let any = 0
  for (let k = 0; k < count; k++) any += line[PAD + k] = values[start + k]!
  if (!any) return
  for (let pass = 0; pass < 2; pass++) {
    const [from, to] = pass ? [half, line] : [line, half]
    from.fill(from[PAD]!, 0, PAD)
    from.fill(from[PAD + count - 1]!, PAD + count, count + 2 * PAD)
    let sum = 0
    for (let k = PAD - whole; k <= PAD + whole; k++) sum += from[k]!
    for (let at = PAD; at < PAD + count; at++) {
      const enters = from[at + whole + 1]!
      to[at] = (sum + rest * (from[at - whole - 1]! + enters)) * share
      // One step from sum to sum: the next cell waits for nothing else.
      sum += enters - from[at - whole]!
    }
  }
  for (let k = 0; k < count; k++) values[start + k] = line[PAD + k]!
}

const copy = new Float32Array(ROOM)
const sums = new Float32Array(MOST_COLUMNS)
/** The same from top to bottom. It goes row by row, since jumping from row to row for every cell is several times slower. */
function blurDown(values: Float32Array, columns: number, { left, top, right, bottom }: Box, sigma: number): void {
  const reach = Math.min(PAD - 1, (Math.sqrt(6 * sigma * sigma + 1) - 1) / 2)
  const whole = Math.floor(reach)
  const rest = reach - whole
  const share = 1 / (2 * reach + 1)
  const row = (j: number) => clamp(j, top, bottom - 1) * columns
  for (let pass = 0; pass < 2; pass++) {
    copy.set(values.subarray(top * columns, bottom * columns), top * columns)
    sums.fill(0)
    for (let j = top - whole; j < top + whole; j++) for (let i = left, from = row(j); i < right; i++) sums[i]! += copy[from + i]!
    for (let j = top; j < bottom; j++) {
      const [to, enters, leaves, above, below] = [row(j), row(j + whole), row(j - whole), row(j - whole - 1), row(j + whole + 1)]
      for (let i = left; i < right; i++) {
        const sum = sums[i]! + copy[enters + i]!
        values[to + i] = (sum + rest * (copy[above + i]! + copy[below + i]!)) * share
        sums[i] = sum - copy[leaves + i]!
      }
    }
  }
}

export class FigureArt {
  readonly columns: number
  readonly rows: number
  /** 1 where the body is. */
  readonly inside: Uint8Array
  /** Place in the row of tones, from 1. */
  readonly level: Uint8Array
  /** The character of a cell on the edge, 0 for all others. */
  private readonly rim: Uint8Array
  private readonly cover: Float32Array
  private readonly depth: Float32Array
  /** The level before a face lights it up. It is what the next picture is compared with. */
  private readonly tone: Uint8Array
  private readonly face: Uint8Array
  private box: Box = NOWHERE
  /** The first cell of the body in each row, and the one after the last. */
  private readonly starts: Int16Array
  private readonly ends: Int16Array
  private fresh = true
  private readonly holding: PerSide<number> = [0, 0]
  private readonly handAt: PerSide<Point> = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]
  private faceAt: (Point & { s: number }) | null = null
  /** What the cells of `face` were worked out for. */
  private faceFor = ''

  private readonly size: CellSize
  private readonly side: Side

  constructor(size: CellSize, side: Side, columns = Math.ceil(STAGE.width / size.width)) {
    this.size = size
    this.side = side
    this.columns = columns
    this.rows = Math.ceil(STAGE.height / size.height)
    const cells = this.columns * this.rows
    this.inside = new Uint8Array(cells)
    this.level = new Uint8Array(cells)
    this.rim = new Uint8Array(cells)
    this.cover = new Float32Array(cells)
    this.depth = new Float32Array(cells)
    this.tone = new Uint8Array(cells)
    this.face = new Uint8Array(cells)
    this.starts = new Int16Array(this.rows)
    this.ends = new Int16Array(this.rows)
  }

  /** Makes the characters for a new picture. */
  update(shape: Shape, view: View = PLAIN, face: Face | null = null): void {
    const before = this.box
    const box = this.boxOf(shape, view)
    this.cover.fill(0)
    if (box.right > box.left && box.bottom > box.top) {
      if (shape.lines) this.layLines(shape.lines, view, box)
      if (shape.mask) this.layMask(shape.mask, view, box)
      if (shape.lines || shape.mask) this.soften(SOFT * clamp(shape.size, 0.25, 1.3) * view.scale, box)
      if (shape.pieces) this.layPieces(shape.pieces, view, box)
      if (shape.head && !shape.pieces) this.roundHands(shape, view, box)
    }
    this.box = { left: Math.min(before.left, box.left), top: Math.min(before.top, box.top), right: Math.max(before.right, box.right), bottom: Math.max(before.bottom, box.bottom) }
    this.decide()
    this.box = box
    this.dropLoose(shape.head && { x: shape.head.x * view.scale + view.x, y: shape.head.y * view.scale + view.y })
    this.raise(this.fresh ? FIRST : LATER)
    this.light(shape, view)
    this.cutFace(shape, view, face)
    this.follow()
    this.fresh = false
  }

  /** Puts the characters into the shared grid, over whoever is behind. `only` draws the edge and leaves the rest clear. */
  paint(cells: Cells, color: number, { only, within, boost }: { only?: 'edge'; within?: (x: number, y: number) => boolean; boost?: (x: number, y: number) => number } = {}): void {
    const { columns, inside, level, rim, face, starts, ends, box, size } = this
    const { glyph, color: colors } = cells
    const codes = CODES[this.side]!
    const most = codes.length - 1
    for (let j = box.top; j < box.bottom; j++)
      for (let i = starts[j]!; i < ends[j]!; i++) {
        const cell = j * columns + i
        if (!inside[cell]) continue
        if (within && !within((i + 0.5) * size.width, (j + 0.5) * size.height)) continue
        const line = rim[cell]!
        if (!line && only) continue
        const tone = boost ? Math.min(most, level[cell]! + Math.round(boost((i + 0.5) * size.width, (j + 0.5) * size.height) * most)) : level[cell]!
        glyph[cell] = line || (face[cell] ? 32 : codes[tone]!)
        colors[cell] = color
      }
  }

  /** Finds the edge and its characters. */
  private follow(): void {
    const { columns, rows, inside, level, rim, starts, ends, box } = this
    const bright = (TONES[this.side].length - 1) * 0.44
    for (let j = box.top; j < box.bottom; j++)
      for (let i = starts[j]!; i < ends[j]!; i++) {
        const cell = j * columns + i
        if (!inside[cell]) continue
        const deep = i > 0 && i < columns - 1 && j > 0 && inside[cell - 1] && inside[cell + 1] && inside[cell - columns] && (j === rows - 1 || inside[cell + columns])
        rim[cell] = deep ? 0 : edge(inside, columns, rows, i, j, level[cell]! > bright)
      }
  }

  private boxOf(shape: Shape, { scale, x, y }: View): Box {
    bounds.fill(Infinity, 0, 2).fill(-Infinity, 2)
    const line = shape.lines?.[0]
    if (line) for (let i = 0; i < line.length; i += 2) add(line[i]!, line[i + 1]!, 0)
    for (const [ax, ay, bx, by, ra, rb] of shape.pieces ?? []) {
      add(ax, ay, ra)
      add(bx, by, rb)
    }
    if (shape.mask)
      for (let i = 0; i < GRID.length; i++) if (shape.mask[i]! > 60) add(((i % GRID.width) + 0.5) * GRID.cell, (Math.floor(i / GRID.width) + 0.5) * GRID.cell, GRID.cell)
    const [left, top, right, bottom] = bounds as unknown as [number, number, number, number]
    if (left > right) return NOWHERE
    const spare = 34 * scale
    const { width, height } = this.size
    return {
      left: clamp(Math.floor((left * scale + x - spare) / width), 0, this.columns),
      right: clamp(Math.ceil((right * scale + x + spare) / width), 0, this.columns),
      top: clamp(Math.floor((top * scale + y - spare) / height), 0, this.rows),
      bottom: clamp(Math.ceil((bottom * scale + y + spare) / height), 0, this.rows),
    }
  }

  /** How much of each cell lies between the lines. */
  private layLines(lines: readonly ArrayLike<number>[], { scale, x, y }: View, box: Box): void {
    const { columns, cover } = this
    const strip = this.size.height / STRIPS
    const [from, to] = [box.top * STRIPS, box.bottom * STRIPS]
    for (let s = from; s < to; s++) crossings[s]!.count = 0
    for (const line of lines) {
      let ax = (line[line.length - 2]! * scale + x) / this.size.width
      let ay = (line[line.length - 1]! * scale + y) / strip - 0.5
      for (let k = 0; k < line.length; k += 2) {
        const bx = (line[k]! * scale + x) / this.size.width
        const by = (line[k + 1]! * scale + y) / strip - 0.5
        const high = Math.min(to, Math.max(ay, by))
        for (let s = Math.max(from, Math.ceil(Math.min(ay, by))); s < high; s++) {
          const row = crossings[s]!
          if (row.count === 64) continue
          // Kept in order from the left. There are few, mostly two.
          const cut = ax + ((s - ay) / (by - ay)) * (bx - ax)
          let k = row.count++
          for (; k > 0 && row.at[k - 1]! > cut; k--) row.at[k] = row.at[k - 1]!
          row.at[k] = cut
        }
        ax = bx
        ay = by
      }
    }
    for (let s = from; s < to; s++) {
      const { at, count } = crossings[s]!
      const row = Math.floor(s / STRIPS) * columns
      for (let k = 0; k + 1 < count; k += 2) {
        const start = clamp(at[k]!, 0, columns)
        const end = clamp(at[k + 1]!, 0, columns)
        for (let i = Math.floor(start); i < end; i++) cover[row + i]! += (Math.min(end, i + 1) - Math.max(start, i)) / STRIPS
      }
    }
  }

  private layMask(mask: Mask, { scale, x, y }: View, box: Box): void {
    const { width, height, cell } = GRID
    for (let j = box.top; j < box.bottom; j++) {
      const v = clamp((((j + 0.5) * this.size.height - y) / scale / cell) - 0.5, 0, height - 1.001)
      const row = Math.floor(v)
      for (let i = box.left; i < box.right; i++) {
        const u = clamp((((i + 0.5) * this.size.width - x) / scale / cell) - 0.5, 0, width - 1.001)
        const k = row * width + Math.floor(u)
        const fx = u % 1
        const fy = v % 1
        const value = (mask[k]! * (1 - fx) + mask[k + 1]! * fx) * (1 - fy) + (mask[k + width]! * (1 - fx) + mask[k + width + 1]! * fx) * fy
        this.cover[j * this.columns + i] = value / 255
      }
    }
  }

  private layPieces(pieces: readonly Piece[], view: View, box: Box): void {
    const { cover, columns, size } = this
    const count = pieces.length
    // Further away than this from the edge of a piece nothing of it is left, and it changes no other piece either.
    const far0 = 26 + 3 * count
    for (let n = 0; n < count; n++) {
      const [ax, ay, bx, by, ra, rb] = pieces[n]!
      const o = n * 12
      const r = Math.max(ra, rb) + far0
      const [dx, dy] = [bx - ax, by - ay]
      piece[o] = ax
      piece[o + 1] = ay
      piece[o + 2] = dx
      piece[o + 3] = dy
      piece[o + 4] = dx * dx + dy * dy || 1
      piece[o + 5] = ra
      piece[o + 6] = rb - ra
      piece[o + 7] = Math.min(ax, bx) - r
      piece[o + 8] = Math.max(ax, bx) + r
      piece[o + 9] = Math.min(ay, by) - r
      piece[o + 10] = Math.max(ay, by) + r
    }
    for (let j = box.top; j < box.bottom; j++) {
      const py = ((j + 0.5) * size.height - view.y) / view.scale
      let near = 0
      for (let n = 0; n < count; n++) if (py > piece[n * 12 + 9]! && py < piece[n * 12 + 10]!) row[near++] = n * 12
      if (!near) continue
      for (let i = box.left; i < box.right; i++) {
        const px = ((i + 0.5) * size.width - view.x) / view.scale
        let far = 1e9
        for (let n = 0; n < near; n++) {
          const o = row[n]!
          if (px <= piece[o + 7]! || px >= piece[o + 8]!) continue
          const x = px - piece[o]!
          const y = py - piece[o + 1]!
          const dx = piece[o + 2]!
          const dy = piece[o + 3]!
          let t = (x * dx + y * dy) / piece[o + 4]!
          t = t < 0 ? 0 : t > 1 ? 1 : t
          const ex = x - dx * t
          const ey = y - dy * t
          const d = Math.sqrt(ex * ex + ey * ey) - piece[o + 5]! - piece[o + 6]! * t
          // Where two pieces meet the corner is filled a little.
          const apart = far > d ? far - d : d - far
          if (d < far) far = d
          if (apart < 12) far -= ((12 - apart) / 12) ** 2 * 3
        }
        cover[j * columns + i] = far > 11 ? 0 : clamp(0.5 - far / 22)
      }
    }
  }

  /** Averages every cell with its neighbors, across and then down. */
  private soften(spread: number, box: Box): void {
    const { columns, cover, size } = this
    const { left, top, right, bottom } = box
    for (let j = top; j < bottom; j++) blurAcross(cover, j * columns + left, right - left, spread / size.width)
    blurDown(cover, columns, box, spread / size.height)
  }

  /** Hands become balls. They grow and shrink instead of popping up, since hands are found and lost all the time. */
  private roundHands({ head, hands }: Shape, { scale, x, y }: View, box: Box): void {
    for (const side of SIDES) {
      const hand = hands[side]
      const sure = hand && hand.confidence > 0 ? smooth(hand.confidence * 1.6) : 0
      if (sure > 0 && hand) {
        // A ball that only trembles stays where it is, and one that moves is never further behind than this.
        const at = this.handAt[side]
        const off = Math.hypot(hand.x - at.x, hand.y - at.y)
        const part = this.holding[side] > 0 ? Math.max(0, 1 - (LAX * head!.r) / off) : 1
        at.x += (hand.x - at.x) * part
        at.y += (hand.y - at.y) * part
      }
      this.holding[side] = this.fresh ? sure : this.holding[side] + (sure - this.holding[side]) * 0.35
      const r = head!.r * HAND * this.holding[side] * scale
      if (r < 6) continue
      const [cx, cy] = [this.handAt[side].x * scale + x, this.handAt[side].y * scale + y]
      const { width, height } = this.size
      const soft = SOFT * 2 * scale
      for (let j = Math.max(box.top, Math.floor((cy - r - soft) / height)); j < Math.min(box.bottom, (cy + r + soft) / height); j++)
        for (let i = Math.max(box.left, Math.floor((cx - r - soft) / width)); i < Math.min(box.right, (cx + r + soft) / width); i++) {
          const cell = j * this.columns + i
          const dx = (i + 0.5) * width - cx
          const dy = (j + 0.5) * height - cy
          const cover = clamp(0.5 + (r - Math.sqrt(dx * dx + dy * dy)) / soft)
          if (cover > this.cover[cell]!) this.cover[cell] = cover
        }
    }
  }

  /** Inside or outside, with some give around the last answer. A cell that only sticks out from the rest is left off. */
  private decide(): void {
    const { columns, rows, cover, inside, starts, ends, box } = this
    const give = this.fresh ? 0 : GIVE
    starts.fill(0)
    ends.fill(0)
    for (let j = box.top; j < box.bottom; j++) {
      const row = j * columns
      starts[j] = box.right
      for (let i = box.left; i < box.right; i++) {
        const on = cover[row + i]! > (inside[row + i] ? 0.5 - give : 0.5 + give)
        inside[row + i] = on ? 1 : 0
        if (!on) continue
        if (i < starts[j]!) starts[j] = i
        ends[j] = i + 1
      }
    }
    const loose = 2
    for (let j = box.top; j < box.bottom; j++)
      for (let i = starts[j]!; i < ends[j]!; i++) {
        const cell = j * columns + i
        if (!inside[cell]) continue
        const beside = (i === 0 || inside[cell - 1] ? 1 : 0) + (i === columns - 1 || inside[cell + 1] ? 1 : 0) + (j === 0 || inside[cell - columns] ? 1 : 0) + (j === rows - 1 || inside[cell + columns] ? 1 : 0)
        if (beside < 2) inside[cell] = loose
      }
    for (let j = box.top; j < box.bottom; j++)
      for (let cell = j * columns + starts[j]!; cell < j * columns + ends[j]!; cell++) {
        if (inside[cell] !== loose) continue
        inside[cell] = 0
        // Of a corner of three cells the middle one would stay behind on its own, blinking like a broken cursor.
        for (const next of [cell - 1, cell + 1, cell - columns, cell + columns])
          if (inside[next] === 1 && !inside[next - 1] && !inside[next + 1] && !inside[next - columns] && !inside[next + columns]) inside[next] = 0
      }
  }

  /**
   * Takes away what does not hang together with the body. The arm of a fast hand is often too faint for the camera or too thin for `soften`,
   * and its hand would float beside the body. The head stays, also when nothing is seen of the neck.
   */
  private dropLoose(head: Point | null): void {
    const { columns, inside, starts, ends, box, size } = this
    const [headAt, headRow] = head ? [Math.floor(head.x / size.width), Math.floor(head.y / size.height)] : [-1, -1]
    /** The first run of the piece that a run belongs to. */
    const first = (run: number) => {
      while (runs[run * 4 + 3] !== run) run = runs[run * 4 + 3]!
      return run
    }
    let count = 0
    let above = 0
    let own = -1
    for (let j = box.top; j < box.bottom; j++) {
      const row = count
      for (let i = starts[j]!; i < ends[j]!; i++) {
        if (!inside[j * columns + i]) continue
        const from = i
        while (i < ends[j]! && inside[j * columns + i]) i++
        if (count === RUNS) return
        runs[count * 4] = j
        runs[count * 4 + 1] = from
        runs[count * 4 + 2] = i
        runs[count * 4 + 3] = count
        // Corners that touch hang together too
        for (let other = above; other < row; other++)
          if (runs[other * 4 + 1]! <= i && runs[other * 4 + 2]! >= from) {
            const [a, b] = [first(other), first(count)]
            runs[Math.max(a, b) * 4 + 3] = Math.min(a, b)
          }
        if (j === headRow && headAt >= from && headAt < i) own = count
        count++
      }
      above = row
    }
    pieceCells.fill(0, 0, count)
    let most = 0
    for (let run = 0; run < count; run++) most = Math.max(most, (pieceCells[first(run)]! += runs[run * 4 + 2]! - runs[run * 4 + 1]!))
    if (own >= 0) own = first(own)
    for (let run = 0; run < count; run++) {
      const piece = first(run)
      if (piece !== own && pieceCells[piece]! < most * OWN) inside.fill(0, runs[run * 4]! * columns + runs[run * 4 + 1]!, runs[run * 4]! * columns + runs[run * 4 + 2]!)
    }
  }

  /**
   * The depth of a body blown up from its outline: the surface u with an even curvature that is 0 along the edge, whose root
   * is a ball over a circle and a tube over a stripe. It starts from the last picture, so few rounds are enough.
   */
  private raise(rounds: number): void {
    const { columns, rows, inside, depth, starts, ends, box, size } = this
    const [wx, wy] = [1 / size.width ** 2, 1 / size.height ** 2]
    // Longer steps for wider shapes, the usual choice for this method.
    const over = 2 / (1 + Math.sin(Math.PI / clamp((box.right - box.left) * 0.8, 12, 90)))
    const share = over / (2 * (wx + wy))
    const stay = 1 - over
    const [besides, above, lift] = [wx * share, wy * share, 4 * share]
    for (let j = box.top; j < box.bottom; j++) for (let cell = j * columns + box.left; cell < j * columns + box.right; cell++) if (!inside[cell]) depth[cell] = 0
    for (let round = 0; round < rounds; round++)
      for (let j = box.top; j < box.bottom; j++)
        for (let i = starts[j]!; i < ends[j]!; i++) {
          const cell = j * columns + i
          if (!inside[cell]) continue
          const own = depth[cell]!
          const right = i < columns - 1 ? depth[cell + 1]! : own
          const y = (j > 0 ? depth[cell - columns]! : own) + (j < rows - 1 ? depth[cell + columns]! : own)
          // The cell to the left has only just been worked out, so it comes last and everything else is ready by then.
          depth[cell] = own * stay + right * besides + y * above + lift + (i > 0 ? depth[cell - 1]! : own) * besides
        }
  }

  private light({ head, hands, pieces }: Shape, { scale, x, y }: View): void {
    const { columns, rows, inside, depth, tone, level, starts, ends, box, size, fresh } = this
    const [lx, ly, lz] = LIGHTS[this.side]
    const most = TONES[this.side].length - 1
    const bright: [number, number, number, number][] = []
    if (head) {
      bright.push([head.x * scale + x, head.y * scale + y, head.r * scale, 1])
      for (const side of SIDES) {
        const hand = pieces ? hands[side] : this.handAt[side]
        if (hand) bright.push([hand.x * scale + x, hand.y * scale + y, head.r * scale * 0.72, pieces ? 1 : this.holding[side]])
      }
    }
    const [perX, perY] = [-1 / size.width / 2, -1 / size.height / 2]
    // How much each cell belongs to a head or a hand.
    parts.fill(0, box.top * columns, box.bottom * columns)
    for (const [bx, by, r, sure] of bright) {
      if (!sure) continue
      // Only the rim needs the exact distance: within it is 1, outside nothing.
      const [within, outside] = [(1.16 * r) ** 2, (1.36 * r) ** 2]
      for (let j = Math.max(box.top, Math.floor((by - r * 1.36) / size.height)); j < Math.min(box.bottom, (by + r * 1.36) / size.height); j++)
        for (let i = Math.max(box.left, Math.floor((bx - r * 1.36) / size.width)); i < Math.min(box.right, (bx + r * 1.36) / size.width); i++) {
          const dx = (i + 0.5) * size.width - bx
          const dy = (j + 0.5) * size.height - by
          const far = dx * dx + dy * dy
          if (far >= outside) continue
          const part = far <= within ? sure : sure * smooth((1.36 - Math.sqrt(far) / r) / 0.2)
          if (part > parts[j * columns + i]!) parts[j * columns + i] = part
        }
    }
    for (let j = box.top; j < box.bottom; j++)
      for (let i = starts[j]!; i < ends[j]!; i++) {
        const cell = j * columns + i
        if (!inside[cell]) continue
        const u = depth[cell]!
        const nx = ((i < columns - 1 ? depth[cell + 1]! : u) - (i > 0 ? depth[cell - 1]! : u)) * perX
        const ny = ((j < rows - 1 ? depth[cell + columns]! : u) - (j > 0 ? depth[cell - columns]! : u)) * perY
        const nz = 2 * Math.sqrt(Math.max(u, 1))
        const part = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz)
        const key = Math.max(0, (nx * lx + ny * ly + nz * lz) * part)
        const away = 1 - nz * part
        const value = CURVE[(1023 * Math.min(1, (0.07 + key + 0.08 * away * away * away) * (0.6 + 0.45 * parts[cell]!))) | 0]! * most
        const shown = tone[cell]!
        // No light is above the last tone, so only the first needs a limit.
        level[cell] = tone[cell] = fresh || !shown || Math.abs(value - shown) > GIVE_TONE ? Math.max(1, (value + 0.5) | 0) : shown
      }
  }

  /** Leaves the strokes of the face out of the head. The face has its own hold on the head, so it moves in one piece. */
  private cutFace({ head }: Shape, { scale, x, y }: View, face: Face | null): void {
    if (!face || !head) {
      this.face.fill(0)
      this.faceAt = null
      this.faceFor = ''
      return
    }
    const s = (head.r * scale) / 46
    const to = { x: head.x * scale + x, y: head.y * scale + y + 9 * s, s }
    const at = (this.faceAt ??= to)
    // Follows only what is more than the give, so a head that is held still has a face that is still.
    const follow = (from: number, goal: number, give: number) => from + Math.sign(goal - from) * Math.max(0, Math.abs(goal - from) - give)
    at.x = follow(at.x, to.x, 3)
    at.y = follow(at.y, to.y, 4)
    at.s = follow(at.s, to.s, 0.08)
    const { width, height } = this.size
    const now = [at.x, at.y, at.s, ...face.eyes, face.mouth].join()
    if (now !== this.faceFor) this.face.fill(0)
    for (let j = now === this.faceFor ? this.rows : Math.max(0, Math.floor((at.y - 40 * at.s) / height)); j < Math.min(this.rows, (at.y + 50 * at.s) / height); j++)
      for (let i = Math.max(0, Math.floor((at.x - 46 * at.s) / width)); i < Math.min(this.columns, (at.x + 46 * at.s) / width); i++)
        if (inFace(((i + 0.5) * width - at.x) / at.s, ((j + 0.5) * height - at.y) / at.s, face)) this.face[j * this.columns + i] = 1
    this.faceFor = now
    // A booth lights the face from the front, so its shadow side stays readable.
    const most = TONES[this.side].length - 1
    const reach = 1.42 * 46 * at.s
    const full = (1.3 * 46 * at.s) ** 2
    for (let j = Math.max(0, Math.floor((at.y - 9 * at.s - reach) / height)); j < Math.min(this.rows, (at.y - 9 * at.s + reach) / height); j++)
      for (let i = Math.max(0, Math.floor((at.x - reach) / width)); i < Math.min(this.columns, (at.x + reach) / width); i++) {
        const cell = j * this.columns + i
        if (!this.inside[cell]) continue
        const dx = (i + 0.5) * width - at.x
        const dy = (j + 0.5) * height - at.y + 9 * at.s
        const far = dx * dx + dy * dy
        if (far >= reach * reach) continue
        const lit = clamp(0.52 + (0.48 * this.level[cell]!) / most) * most
        this.level[cell] = Math.max(this.level[cell]!, Math.round(far <= full ? lit : lit * smooth((1.42 - Math.sqrt(far) / (46 * at.s)) / 0.12)))
      }
  }
}
