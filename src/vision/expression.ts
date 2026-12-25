/** Chooses one of the drawn faces from points on a real one. Only shapes are compared: how far the lids are apart and what the lips do. */
import type { FACES } from '../render/faces'

export type FaceName = keyof typeof FACES
export interface Spot {
  x: number
  y: number
}

/** Numbers of the points, as in the face model. The picture is mirrored, so `left` is left on the screen. */
const EYES = {
  left: { corners: [33, 133], lids: [[159, 145], [158, 153], [160, 144]] },
  right: { corners: [362, 263], lids: [[386, 374], [385, 380], [387, 373]] },
} as const
const NOSE = 1
const LIPS = { corners: [61, 291], inner: [13, 14] } as const

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

/** What is measured. Lengths are shares of the distance between the outer corners of the eyes, which no expression changes. */
export interface Measures {
  /** How far the lids are apart, as a share of the width of the eye: about 0.24 in the model's calm face. */
  left: number
  right: number
  /** Width of the mouth, about 0.55 in the calm face, and the gap between the lips. */
  wide: number
  open: number
  /** How far the corners of the mouth are above its middle. */
  lift: number
  /** Where the nose is between the eyes: 0.5 for a face turned to the camera. */
  turn: number
  /** Distance between the outer corners of the eyes in points of the picture. */
  size: number
}

export function measure(points: readonly Spot[]): Measures {
  const at = (n: number) => points[n]!
  const [from, to] = [at(EYES.left.corners[0]), at(EYES.right.corners[1])]
  const size = apart(from, to) || 1
  // Along the line of the eyes, and across it toward the chin, so a tilted head changes nothing
  const [ax, ay] = [(to.x - from.x) / size, (to.y - from.y) / size]
  const along = (p: Spot) => ((p.x - from.x) * ax + (p.y - from.y) * ay) / size
  const down = (p: Spot) => ((p.y - from.y) * ax - (p.x - from.x) * ay) / size
  const eye = ({ corners, lids }: (typeof EYES)['left' | 'right']) => lids.reduce((sum, [a, b]) => sum + apart(at(a), at(b)), 0) / 3 / (apart(at(corners[0]), at(corners[1])) || 1)
  const [upper, lower] = LIPS.inner.map(at) as [Spot, Spot]
  const [one, other] = LIPS.corners.map(at) as [Spot, Spot]
  return {
    left: eye(EYES.left),
    right: eye(EYES.right),
    wide: apart(one, other) / size,
    open: apart(upper, lower) / size,
    lift: (down(upper) + down(lower) - down(one) - down(other)) / 2,
    turn: along(at(NOSE)),
    size,
  }
}

/** Points of the picture between the eyes below which a face is too small to tell. */
const SMALL = 40
/** Between two limits a face is unsure. */
const EYE = { shut: 0.13, open: 0.19 }
const MOUTH = { shut: 0.09, open: 0.14, narrow: 0.6, wide: 0.66, flat: 0.02, lifted: 0.04 }

/** The face to draw, or null when it is not clear. */
export function choose({ left, right, wide, open, lift, turn, size }: Measures): FaceName | null {
  if (size < SMALL || turn < 0.3 || turn > 0.7) return null
  // Only the width counts here: a falling chin leaves the corners behind, which looks like a smile
  if (open > MOUTH.open) return wide > MOUTH.wide ? 'laugh' : wide < MOUTH.narrow ? 'surprise' : null
  if (open > MOUTH.shut) return null
  if (Math.min(left, right) < EYE.shut && Math.max(left, right) > EYE.open) return 'wink'
  if (wide > MOUTH.wide || lift > MOUTH.lifted) return 'smile'
  return wide < MOUTH.narrow && lift < MOUTH.flat ? 'straight' : null
}
