/** The faces of the photo booth: two eyes and a mouth, a few bold strokes left out of the head's characters and wrapped around its curve. */

/** One eye as drawn: smiling, wide, calm, closed, or squeezed shut toward the nose from the left or the right. */
export type Eye = '^' | 'o' | '0' | '-' | '>' | '<'
/** Smiling, laughing, round, hardly smiling. */
export type Mouth = 'u' | 'D' | 'o' | '~'
/** Left and right as seen on the screen. */
export interface Face {
  eyes: readonly [Eye, Eye]
  mouth: Mouth
}

export const FACES = {
  smile: { eyes: ['^', '^'], mouth: 'u' },
  laugh: { eyes: ['>', '<'], mouth: 'D' },
  surprise: { eyes: ['o', 'o'], mouth: 'o' },
  wink: { eyes: ['^', '-'], mouth: 'u' },
  /** Friendly on purpose: closed eyes with a flat mouth looked stern. */
  straight: { eyes: ['0', '0'], mouth: '~' },
} satisfies Record<string, Face>

type Stroke = (x: number, y: number) => boolean
const squeezed: Stroke = (x, y) => x > -9 && x < 9 && Math.abs(Math.abs(y) - (8 - x) * 0.55) < 3.1
const EYES: Record<Eye, Stroke> = {
  '^': (x, y) => Math.abs(x) < 10.5 && Math.abs(y + 6 - Math.abs(x) * 0.95) < 4,
  o: (x, y) => Math.hypot(x / 6.4, y / 6.8) < 1,
  '0': (x, y) => Math.hypot(x / 4.6, y / 7.6) < 1,
  '-': (x, y) => Math.abs(x) < 10 && Math.abs(y) < 2.9,
  '>': squeezed,
  '<': (x, y) => squeezed(-x, y),
}
const MOUTHS: Record<Mouth, Stroke> = {
  u: (x, y) => Math.abs(x) < 16 && Math.abs(y - 8 + (x / 16) ** 2 * 10) < 3.2,
  D: (x, y) => Math.abs(x) < 18 && y > -4 && y < -4 + 18 * Math.sqrt(1 - (x / 18) ** 2),
  o: (x, y) => Math.hypot(x / 5.6, (y - 3) / 6) < 1,
  '~': (x, y) => Math.abs(x) < 12 && Math.abs(y - 5.5 + (x / 12) ** 2 * 5) < 2.9,
}

/** Whether a place on the head belongs to a stroke. `x`, `y` are measured from just below the middle of a head with a radius of 46. */
export function inFace(x: number, y: number, face: Face): boolean {
  // No stroke is higher or lower than this.
  if (y < -18 || y > 37) return false
  const round = Math.sqrt(Math.max(200, 47 * 47 - (y + 4) * (y + 4) * 0.5))
  if (Math.abs(x) >= round) return false
  const around = Math.asin(x / round) * 44
  return EYES[face.eyes[0]](around + 18, y + 5) || EYES[face.eyes[1]](around - 18, y + 5) || MOUTHS[face.mouth](around, y - 21)
}

/** Seconds an expression must hold before it is shown. */
const HOLD = 0.15

/** Shows a new expression only once it has held for a moment, so faces do not flicker. A smile when no face can be read. */
export class SettledFace {
  shown: Face = FACES.smile
  private name = ''
  private next = ''
  private held = 0

  see(face: Face | null, seconds: number): Face {
    const seen = face ?? FACES.smile
    const name = [...seen.eyes, seen.mouth].join('')
    if (name !== this.next) {
      this.next = name
      this.held = 0
    } else this.held += seconds
    // The same object as long as the face stays the same, so nothing is worked out again.
    if (this.held >= HOLD && name !== this.name) {
      this.shown = seen
      this.name = name
    }
    return this.shown
  }
}
