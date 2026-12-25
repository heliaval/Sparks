import { GRID, type Mask, type Point, type Pose } from '../contracts'

/** Highest coordinate of a pose. */
const EDGE = 63
/** Enough for head, hands and elbows. Each point costs about two and a half characters in a card link. */
const POINTS = 32
/** Smaller specks are not a person. */
const MIN_CELLS = 60

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

// This runs in the middle of a round, so it works on plain numbers and makes no objects on the way.
/** The number of the piece each cell belongs to, or 0. */
const piece = new Uint16Array(GRID.length)
/** Cells of the current piece whose neighbours have not been looked at. */
const stack = new Uint16Array(GRID.length)
let waiting = 0

function add(mask: Mask, cell: number, id: number) {
  if (piece[cell] || mask[cell]! < 128) return
  piece[cell] = id
  stack[waiting++] = cell
}

/** Marks the largest connected piece of the mask, so loose specks do not end up in the outline. */
function largestPiece(mask: Mask): { inside: (x: number, y: number) => boolean; first: number } | null {
  piece.fill(0)
  let best = 0
  let bestSize = MIN_CELLS - 1
  let first = 0
  let count = 0
  for (let start = 0; start < GRID.length; start++) {
    if (mask[start]! < 128 || piece[start]) continue
    const id = ++count
    let size = 0
    waiting = 0
    add(mask, start, id)
    while (waiting) {
      const cell = stack[--waiting]!
      const x = cell % GRID.width
      size++
      if (x > 0) add(mask, cell - 1, id)
      if (x < GRID.width - 1) add(mask, cell + 1, id)
      if (cell >= GRID.width) add(mask, cell - GRID.width, id)
      if (cell < GRID.length - GRID.width) add(mask, cell + GRID.width, id)
    }
    if (size > bestSize) [best, bestSize, first] = [id, size, start]
  }
  if (!best) return null
  return { inside: (x, y) => x >= 0 && y >= 0 && x < GRID.width && y < GRID.height && piece[y * GRID.width + x] === best, first }
}

/** A closed line, as one list for each axis. */
interface Line {
  xs: number[]
  ys: number[]
}

/** Walks around the piece along the cell edges, clockwise, one corner per step. */
function walkEdge({ inside, first }: NonNullable<ReturnType<typeof largestPiece>>): Line {
  const startX = first % GRID.width
  const startY = Math.floor(first / GRID.width)
  const edge: Line = { xs: [], ys: [] }
  let x = startX
  let y = startY
  let dx = 1
  let dy = 0
  do {
    edge.xs.push(x)
    edge.ys.push(y)
    x += dx
    y += dy
    // The cells ahead, right and left of the walking direction. The body stays on the right.
    const right = inside(x + (dx - dy - 1) / 2, y + (dy + dx - 1) / 2)
    const left = inside(x + (dx + dy - 1) / 2, y + (dy - dx - 1) / 2)
    if (!right) [dx, dy] = [-dy, dx]
    else if (left) [dx, dy] = [dy, -dx]
  } while (x !== startX || y !== startY)
  return edge
}

/** Evens out the stairs of the cells, and keeps every second point. */
function soften(edge: Line): Line {
  const count = edge.xs.length
  const soft: Line = { xs: [], ys: [] }
  for (let i = 0; i < count; i += 2) {
    let x = 0
    let y = 0
    for (let step = -2; step <= 2; step++) {
      const at = (i + step + count) % count
      x += edge.xs[at]! / 5
      y += edge.ys[at]! / 5
    }
    soft.xs.push(x)
    soft.ys.push(y)
  }
  return soft
}

/** Drops the point that changes the shape least, until few are left. */
function thinOut({ xs, ys }: Line): Line {
  /** How much of the shape goes with a point: the triangle with its neighbours, times two. */
  const area = (i: number) => {
    const a = i === 0 ? xs.length - 1 : i - 1
    const c = i === xs.length - 1 ? 0 : i + 1
    return Math.abs((xs[i]! - xs[a]!) * (ys[c]! - ys[a]!) - (xs[c]! - xs[a]!) * (ys[i]! - ys[a]!))
  }
  const areas = xs.map((_, i) => area(i))
  while (xs.length > POINTS) {
    let least = 0
    for (let i = 1; i < areas.length; i++) if (areas[i]! < areas[least]!) least = i
    for (const list of [xs, ys, areas]) list.splice(least, 1)
    // Only the two neighbours of the point have a new triangle.
    const before = (least || xs.length) - 1
    const after = least % xs.length
    areas[before] = area(before)
    areas[after] = area(after)
  }
  return { xs, ys }
}

/** The outline of a mask as a pose, or null when nobody is in it. `spark` is in stage pixels. Takes about a millisecond. */
export function maskToPose(mask: Mask, spark: (Point & { r: number }) | null = null): Pose | null {
  const largest = largestPiece(mask)
  if (!largest) return null
  const { xs, ys } = thinOut(soften(walkEdge(largest)))
  const left = Math.min(...xs)
  const width = Math.max(...xs) - left
  const bottom = Math.max(...ys)
  const scale = EDGE / Math.max(width, bottom - Math.min(...ys))
  const toX = (x: number) => EDGE / 2 + (x - left - width / 2) * scale
  const toY = (y: number) => EDGE + (y - bottom) * scale
  const fit = (value: number) => clamp(Math.round(value), -16, 79)
  return {
    points: xs.flatMap((x, i) => [clamp(Math.round(toX(x)), 0, EDGE), clamp(Math.round(toY(ys[i]!)), 0, EDGE)]),
    spark: spark && {
      x: fit(toX(spark.x / GRID.cell)),
      y: fit(toY(spark.y / GRID.cell)),
      r: clamp(Math.round((spark.r / GRID.cell) * scale), 1, EDGE),
    },
  }
}

/** The smooth curve through the points: for each point the two handles and the place where the piece ends. */
function curve({ points }: Pose): [Point, Point, Point][] {
  const count = points.length / 2
  const at = (i: number): Point => {
    const k = ((i + count) % count) * 2
    return { x: points[k]!, y: points[k + 1]! }
  }
  // A handle follows the line between the neighbours and is a third of its own piece, so the curve cannot loop.
  const handle = (i: number, toward: number): Point => {
    const from = at(i)
    const next = at(i + toward)
    const before = at(i - toward)
    const span = Math.hypot(next.x - before.x, next.y - before.y) || 1
    const reach = Math.hypot(next.x - from.x, next.y - from.y) / 3 / span
    return { x: from.x + (next.x - before.x) * reach, y: from.y + (next.y - before.y) * reach }
  }
  return Array.from({ length: count }, (_, i) => [handle(i, 1), handle(i + 1, -1), at(i + 1)])
}

/** The pose as path data for `<path d>` or `Path2D`, in its own units: 0 to 63 both ways. */
export function posePath(pose: Pose): string {
  const text = ({ x, y }: Point) => `${+x.toFixed(1)} ${+y.toFixed(1)}`
  return `M${pose.points[0]} ${pose.points[1]}${curve(pose)
    .map((piece) => `C${piece.map(text).join(' ')}`)
    .join('')}Z`
}

/** The pose as a mask again: as large as fits, centered, standing on the bottom edge. */
export function poseToMask(pose: Pose): Mask {
  const scale = GRID.height / EDGE
  const shift = (GRID.width - GRID.height) / 2
  const line: Point[] = []
  let from: Point = { x: pose.points[0]!, y: pose.points[1]! }
  for (const [a, b, to] of curve(pose)) {
    for (let step = 1; step <= 8; step++) {
      const t = step / 8
      const u = 1 - t
      const mix = (axis: 'x' | 'y') => u ** 3 * from[axis] + 3 * u * u * t * a[axis] + 3 * u * t * t * b[axis] + t ** 3 * to[axis]
      line.push({ x: mix('x') * scale + shift, y: mix('y') * scale })
    }
    from = to
  }
  const mask = new Uint8Array(GRID.length)
  for (let row = 0; row < GRID.height; row++) {
    const y = row + 0.5
    const crossings = line
      .flatMap((b, i) => {
        const a = line.at(i - 1)!
        return a.y <= y !== b.y <= y ? [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)] : []
      })
      .sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const start = Math.max(0, Math.round(crossings[i]!))
      const end = Math.min(GRID.width, Math.round(crossings[i + 1]!))
      if (end > start) mask.fill(255, row * GRID.width + start, row * GRID.width + end)
    }
  }
  return mask
}
