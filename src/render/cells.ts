/** A grid of characters: one per cell, each with a color from the palette. */
import { STAGE } from '../contracts'
import { PALETTE, type CellSize } from './look'

export interface Cells {
  size: CellSize
  columns: number
  rows: number
  /** Character codes. 0 is empty, a space is empty but hides what is behind it. */
  glyph: Uint8Array
  /** Index into `PALETTE`. */
  color: Uint8Array
  /** The text of every row as it was last drawn, and the cells it was made from: most rows stay the same for many pictures. */
  drawn: { glyph: Uint8Array; color: Uint8Array; rows: Piece[][] }
}
/** Characters of one color in one row, from column `from`. */
interface Piece {
  text: string
  from: number
  color: number
}

/** The finest characters across the widest stage. */
export const MOST_COLUMNS = 330
const SPACE = 32
const [SLASH, BACKSLASH, BAR, DASH, DOT, LOW] = ['/', '\\', '|', '-', '.', '_'].map((c) => c.charCodeAt(0)) as [number, number, number, number, number, number]

export function createCells(size: CellSize, columns = Math.ceil(STAGE.width / size.width), rows = Math.ceil(STAGE.height / size.height)): Cells {
  const cells = columns * rows
  return {
    size,
    columns,
    rows,
    glyph: new Uint8Array(cells),
    color: new Uint8Array(cells),
    drawn: { glyph: new Uint8Array(cells), color: new Uint8Array(cells), rows: Array.from({ length: rows }, () => []) },
  }
}

/** Empties every cell that reaches into a part of the stage. */
export function clearPart({ size, columns, rows, glyph }: Cells, left: number, top: number, right: number, bottom: number): void {
  const [from, to] = [Math.max(0, Math.floor(left / size.width)), Math.min(columns, Math.ceil(right / size.width))]
  for (let j = Math.max(0, Math.floor(top / size.height)); j < Math.min(rows, Math.ceil(bottom / size.height)); j++) glyph.fill(0, j * columns + from, j * columns + to)
}

/**
 * The character for a cell on the edge of a shape, following its direction, or 0 when the cell is not on the edge.
 * `bright` says whether a lower edge is in the light. A shape goes on below the last row.
 */
export function edge(inside: Uint8Array, columns: number, rows: number, i: number, j: number, bright: boolean): number {
  const on = (x: number, y: number) => (x < 0 || y < 0 || x >= columns ? 0 : y >= rows ? 1 : inside[y * columns + x]!)
  const [l, r, u, d] = [on(i - 1, j), on(i + 1, j), on(i, j - 1), on(i, j + 1)]
  if (l && r && u && d) return 0
  const [lu, ru, ld, rd] = [on(i - 1, j - 1), on(i + 1, j - 1), on(i - 1, j + 1), on(i + 1, j + 1)]
  const gx = ru + 2 * r + rd - lu - 2 * l - ld
  const gy = ld + 2 * d + rd - lu - 2 * u - ru
  if (Math.abs(gx) > 2 * Math.abs(gy)) return BAR
  if (Math.abs(gy) > 2 * Math.abs(gx)) return gy > 0 ? (bright ? DASH : DOT) : LOW
  return gx * gy > 0 ? SLASH : BACKSLASH
}

/** Shared room to work in: the ends of each color in a row, and the row in one color. */
const first = new Int16Array(PALETTE.length)
const last = new Int16Array(PALETTE.length)
const line = new Uint8Array(MOST_COLUMNS)

/** The text of row `j`, made again only when one of its characters has changed. */
function rowOf({ columns, glyph, color, drawn }: Cells, j: number): readonly Piece[] {
  const row = j * columns
  const pieces = drawn.rows[j]!
  const { glyph: glyphs, color: colors } = drawn
  let same = true
  // The color of an empty cell does not matter.
  for (let k = row; k < row + columns && same; k++) same = glyph[k] === glyphs[k] && (glyph[k]! <= SPACE || color[k] === colors[k])
  if (same) return pieces
  pieces.length = 0
  first.fill(-1)
  for (let i = 0; i < columns; i++) {
    const c = (colors[row + i] = color[row + i]!)
    if ((glyphs[row + i] = glyph[row + i]!) <= SPACE) continue
    if (first[c]! < 0) first[c] = i
    last[c] = i
  }
  for (let c = 0; c < PALETTE.length; c++) {
    const from = first[c]!
    if (from < 0) continue
    const to = last[c]! + 1
    for (let i = from; i < to; i++) line[i] = color[row + i] === c ? Math.max(SPACE, glyph[row + i]!) : SPACE
    pieces.push({ text: String.fromCharCode.apply(null, line.subarray(from, to) as unknown as number[]), from, color: c })
  }
  return pieces
}

/** Draws the grid with its top left corner at `x`, `y`: one piece of text per row and color, which the browser draws from its own glyph atlas. `bold` thickens the letters by this many pixels. */
export function drawCells(ctx: CanvasRenderingContext2D, cells: Cells, x = 0, y = 0, bold = 0): void {
  const { size, rows } = cells
  ctx.font = size.font
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fontKerning = 'none'
  ctx.lineWidth = bold
  for (let j = 0; j < rows; j++)
    for (const { text, from, color } of rowOf(cells, j)) {
      ctx.fillStyle = PALETTE[color]!
      ctx.fillText(text, x + from * size.width, y + j * size.height + size.base)
      if (!bold) continue
      ctx.strokeStyle = PALETTE[color]!
      ctx.strokeText(text, x + from * size.width, y + j * size.height + size.base)
    }
}
