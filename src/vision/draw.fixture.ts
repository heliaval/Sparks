/** Draws people into a picture of 0 to 1 for tests, in stage pixels and with soft edges, as the model gives them. */
import { GRID } from '../contracts'

export interface Drawn {
  /** Middle of the body, and how large: 1 is a player at the booth. */
  x: number
  size?: number
  /** Neck. */
  y?: number
  /** Hands from the neck, at size 1. Left and right as seen on the screen. */
  left?: [number, number]
  right?: [number, number]
  /** More pieces from the neck, at size 1, such as a hat: from x, y to x, y with this radius. */
  more?: [number, number, number, number, number][]
}
export const HAT: Drawn['more'] = [[-72, -112, 72, -112, 14], [-22, -135, 22, -135, 25]]
export const HOOD: Drawn['more'] = [[0, -90, 0, -76, 60], [-30, -30, 30, -30, 40]]
export const DOWN: [[number, number], [number, number]] = [[-100, 220], [100, 220]]
export const UP: [[number, number], [number, number]] = [[-135, -190], [135, -190]]

/** Distance from a piece with round ends. */
function piece(px: number, py: number, ax: number, ay: number, bx: number, by: number, r: number) {
  const [dx, dy] = [bx - ax, by - ay]
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - ax - dx * t, py - ay - dy * t) - r
}

export function draw(...people: Drawn[]): Float32Array {
  const body = new Float32Array(GRID.length)
  for (const { x, size = 1, y = 230 + 70 * size, left = DOWN[0], right = DOWN[1], more = [] } of people)
    for (let i = 0; i < GRID.length; i++) {
      const px = (((i % GRID.width) + 0.5) * GRID.cell - x) / size
      if (Math.abs(px) > 260) continue
      const py = ((Math.floor(i / GRID.width) + 0.5) * GRID.cell - y) / size
      const far = Math.min(
        Math.hypot(px, py + 82) - 48,
        piece(px, py, 0, -40, 0, 10, 20),
        piece(px, py, 0, 60, 0, 220, 76),
        piece(px, py, -34, 250, -34, 640, 28),
        piece(px, py, 34, 250, 34, 640, 28),
        piece(px, py, -58, 32, ...left, 21),
        piece(px, py, 58, 32, ...right, 21),
        ...more.map((line) => piece(px, py, ...line)),
      )
      body[i] = Math.max(body[i]!, Math.min(1, Math.max(0, 0.5 - (far * size) / 14)))
    }
  return body
}
/** Small random changes, the same for the same seed. */
export function shaky(body: Float32Array, seed: number, amount = 0.12): Float32Array {
  return body.map((v, i) => {
    const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
    return v > 0.02 && v < 0.98 ? Math.min(1, Math.max(0, v + (s - Math.floor(s) - 0.5) * 2 * amount)) : v
  })
}
