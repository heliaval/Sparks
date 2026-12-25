/** Drawn people with elbows who raise a hand the way people do, or do something that only looks like it. Places are measured from the neck at size 1, where the head has a radius of 48. */
import { GRID } from '../contracts'
import { shaky } from './draw.fixture'
import { emptyMasks } from './feed'
import type { Mode } from './messages'
import { Players } from './players'

const { width: W, height: H, cell: CELL } = GRID
type XY = readonly [number, number]
/** A thick line from one place to another, with its radius. */
export type Line = [number, number, number, number, number]
/** An arm of the person on the right of the screen: the elbow, then the hand. */
export type Arm = readonly [XY, XY]
/** Both arms at a moment, in seconds after they started to move. */
export type Pose = (t: number) => { right: Arm; left?: Arm; x?: number; more?: Line[] }

export const HANGS: Arm = [[88, 130], [92, 225]]
/** On a desk or in the lap. */
const RESTS: Arm = [[92, 125], [40, 190]]

export const RAISES: Record<string, Arm> = {
  'high, as in school': [[95, -70], [95, -190]],
  'straight up beside the head': [[80, -75], [70, -190]],
  'beside the top of the head': [[115, -15], [82, -135]],
  'beside the forehead': [[125, 0], [105, -120]],
  'beside the face, as a greeting': [[130, 30], [110, -85]],
  'wide, at the height of the face': [[150, 25], [150, -90]],
  'wide and high': [[140, -20], [170, -130]],
  'in front of the shoulder': [[100, 70], [98, -60]],
  'in front of the shoulder, at the chin': [[105, 85], [108, -38]],
}
const wave = (t: number, hertz: number, reach: number) => Math.sin(t * hertz * 2 * Math.PI) * reach
const still = (right: Arm, left?: Arm): Pose => () => (left ? { right, left } : { right })
/** For a moment, then down again. */
const brief = (pose: Pose, seconds: number): Pose => (t) => (t < seconds ? pose(t) : { right: HANGS })
export const OTHERS: Record<string, Pose> = {
  'scratching the top of the head': (t) => ({ right: [[112, -62], [28 + wave(t, 2, 5), -128 + wave(t, 2, 6)]] }),
  'scratching the side of the head': (t) => ({ right: [[118, -20], [48, -100 + wave(t, 2, 8)]] }),
  'a phone at the ear': still([[108, 45], [50, -72]]),
  'a phone at the ear, elbow out': still([[135, 10], [52, -75]]),
  'drinking': still([[118, 35], [18, -52]]),
  'drinking, elbow up': still([[130, -30], [20, -62]]),
  'drinking from a bottle, tipped up': () => ({ right: [[128, -15], [48, -85]], more: [[20, -64, 75, -118, 13]] }),
  'talking with both hands beside the face': (t) => ({ right: [[130, 40], [135 + wave(t, 0.8, 35), -50 + wave(t, 0.7, 30)]], left: [[130, 40], [135 + wave(t, 0.8, 35), -45 + wave(t, 0.9, 30)]] }),
  'adjusting glasses': still([[112, 30], [42, -88]]),
  'adjusting glasses with both hands': still([[112, 30], [42, -88]], [[112, 30], [42, -88]]),
  'adjusting a hat with both hands': still([[115, -40], [46, -128]], [[115, -40], [46, -128]]),
  'hands behind the head': still([[140, -70], [30, -85]], [[140, -70], [30, -85]]),
  'folded arms': still([[95, 120], [-40, 100]], [[95, 125], [-40, 110]]),
  'chin on the hand': still([[70, 90], [22, -40]]),
  'a stretch, hands together': still([[75, -110], [14, -205]], [[75, -110], [14, -205]]),
  'pointing at the screen': still([[95, 90], [60, 30]]),
  'pointing to the side': still([[130, 30], [210, 10]]),
  'walking past with a swinging arm': (t) => ({ right: [[88 + wave(t, 1, 20), 125], [92 + wave(t, 1, 55), 215]], left: [[88 - wave(t, 1, 20), 125], [92 - wave(t, 1, 55), 215]], x: t * 330 }),
  'walking past with a raised hand': (t) => ({ right: RAISES['high, as in school']!, x: t * 330 }),
  'waving beside the face': (t) => ({ right: [[130, 25], [140 + wave(t, 1.4, 45), -80]] }),
  'waving high': (t) => ({ right: [[110, -60], [110 + wave(t, 1.4, 50), -175]] }),
  'waving fast': (t) => ({ right: [[130, 25], [135 + wave(t, 2.4, 40), -95]] }),
  'waving for a moment': brief((t) => ({ right: [[130, 20], [130 + wave(t, 1.8, 30), -100]] }), 1),
  'cheering': (t) => {
    const arm: Arm = [[115, -50], [130, -165 + wave(t, 1.4, 35)]]
    return { right: arm, left: arm }
  },
  'cheering for a moment': brief(still([[115, -60], [120, -180]], [[115, -60], [120, -180]]), 0.45),
  'a hand up for a moment': brief(still(RAISES['high, as in school']!), 0.6),
}

export interface Scene {
  /** How large, and where the neck is on the stage. */
  size?: number
  x?: number
  neck?: number
  /** Stage pixels the arm trembles by to each side. */
  tremble?: number
  /** Pictures in which the raised forearm is missing, about twice a second. */
  lost?: number
  /** Which hand. */
  hand?: 'left' | 'right' | 'both'
  /** Makes the head hard to find. */
  wear?: 'hood' | 'hair' | 'chair' | 'afro' | 'cap'
  /** How far the head leans to the right of the screen. */
  lean?: number
  /** Turns the whole person into softer, wider lines. */
  blur?: number
  /** The model fills the gap between the raised arm and the head. */
  web?: boolean
  /** Something on the wall right above the head is taken for a part of the body. */
  lamp?: boolean
  mode?: Mode
}
export const PLACES: Record<string, Scene> = {
  'at a laptop, very close': { size: 2.1, neck: 480 },
  'at a laptop': { size: 1.6, neck: 420 },
  'at a laptop, head high in the picture': { size: 1.7, neck: 270 },
  'at a laptop, the hand leaves the picture at the side': { size: 1.9, neck: 440, x: 1010 },
  'at a laptop, the head cut off at the top': { size: 2, neck: 190 },
  'standing at 1 m': { size: 1.25, neck: 330 },
  'standing at 2 m': { size: 0.8, neck: 280 },
  'standing at 3 m': { size: 0.55, neck: 265 },
}

const random = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}
/** Goes from one random value to the next ten times a second, -1 to 1. */
const drift = (t: number, seed: number) => {
  const at = t * 10
  const [a, b] = [random(Math.floor(at) + seed), random(Math.floor(at) + 1 + seed)]
  return (a + (b - a) * (at % 1)) * 2 - 1
}
const WEAR: Record<NonNullable<Scene['wear']>, Line[]> = {
  hood: [[0, -90, 0, -76, 60], [-30, -30, 30, -30, 40]],
  hair: [[-26, -70, -34, 10, 26], [26, -70, 34, 10, 26]],
  chair: [[-50, -10, 50, -10, 45]],
  afro: [[0, -98, 0, -88, 74]],
  cap: [[-10, -122, 58, -118, 10]],
}

/** One picture of one person. `arms` are given for the right and the left of the screen, null for a missing forearm. */
export function picture(arms: readonly { arm: Arm; whole: boolean }[], { size = 1, neck = 300, x = 640, wear, blur = 14, web, lamp, lean = 0 }: Scene, seed: number, more: readonly Line[] = []): Float32Array {
  const body = new Float32Array(W * H)
  const piece = (ax: number, ay: number, bx: number, by: number, r: number) => {
    const [x0, x1] = [Math.max(0, Math.floor((x + (Math.min(ax, bx) - r) * size - blur) / CELL)), Math.min(W - 1, Math.ceil((x + (Math.max(ax, bx) + r) * size + blur) / CELL))]
    const [y0, y1] = [Math.max(0, Math.floor((neck + (Math.min(ay, by) - r) * size - blur) / CELL)), Math.min(H - 1, Math.ceil((neck + (Math.max(ay, by) + r) * size + blur) / CELL))]
    const [dx, dy] = [bx - ax, by - ay]
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const [px, py] = [((cx + 0.5) * CELL - x) / size, ((cy + 0.5) * CELL - neck) / size]
        const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
        const far = (Math.hypot(px - ax - dx * t, py - ay - dy * t) - r) * size
        const i = cy * W + cx
        body[i] = Math.max(body[i]!, Math.min(1, Math.max(0, 0.5 - far / blur)))
      }
  }
  piece(lean, -90, lean, -76, 46)
  piece(lean * 0.6, -40, 0, 10, 21)
  piece(-46, 34, 46, 34, 30)
  piece(0, 66, 0, 220, 76)
  for (const side of [-1, 1]) piece(34 * side, 250, 34 * side, 640, 28)
  if (lamp) piece(0, -215, 0, -160, 30)
  if (wear) for (const line of WEAR[wear]) piece(...line)
  for (const line of more) piece(...line)
  arms.forEach(({ arm: [[ex, ey], [hx, hy]], whole }, k) => {
    const side = k ? -1 : 1
    piece(60 * side, 34, ex * side, ey, 23)
    if (!whole) return
    piece(ex * side, ey, hx * side, hy, 17)
    if (web && hy < 0) piece(ex * side * 0.75, Math.min(ey, 0), 36 * side, Math.max(hy, -90), 26)
    // An open hand goes on in the direction of the forearm
    const long = Math.hypot(hx - ex, hy - ey) || 1
    const [ux, uy] = [(hx - ex) / long, (hy - ey) / long]
    piece((hx - ux * 10) * side, hy - uy * 10, (hx + ux * 14) * side, hy + uy * 14, 22)
  })
  return shaky(body, seed)
}

const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v))
  return t * t * (3 - 2 * t)
}
export const RISE = 0.45
const BEFORE = 0.6
/** Shows somebody who sits or stands still for a moment and then moves the arms. Seconds count from the start of the movement; `full` is null when the ring never closed. */
export function perform(pose: Pose, scene: Scene = {}, seconds = 3.5, fps = 30, watch?: (players: Players, t: number) => void) {
  const { size = 1, tremble = 0, lost = 0, hand = 'right', mode = 'all', x = 640 } = scene
  const players = new Players()
  const masks = emptyMasks()
  const rest = size > 1.3 ? RESTS : HANGS
  let [full, first, most]: [number | null, number | null, number] = [null, null, 0]
  /** Pictures after the first half second with more than this one person. */
  let others = 0
  for (let k = 0; k < Math.round((BEFORE + seconds) * fps); k++) {
    const t = (k + 1) / fps - BEFORE
    const now = pose(Math.max(0, t))
    const up = smooth(t / RISE)
    // A hand on its way up passes in front of the body
    const mix = (to: Arm, seed: number): Arm => {
      const [dx, dy] = [(drift(t, seed) * tremble) / size, (drift(t, seed + 50) * tremble) / size]
      return to.map(([px, py], n) => [rest[n]![0] + (px - rest[n]![0]) * up + dx * (n ? 1 : 0.4), rest[n]![1] + (py - rest[n]![1]) * up + dy * (n ? 1 : 0.4)] as const) as unknown as Arm
    }
    const gone = lost > 0 && t > RISE && (k * 30) / fps % 17 < lost
    const [right, left] = [hand === 'left' ? (now.left ?? rest) : now.right, hand === 'right' ? (now.left ?? rest) : now.right]
    const arms = [right, left].map((arm, n) => ({ arm: arm === rest ? rest : mix(arm, 300 * n), whole: !gone || arm === rest }))
    players.update(picture(arms, { ...scene, x: x + (t > 0 ? (now.x ?? 0) : 0) }, k, up === 1 ? now.more : []), 1 / fps, mode, masks)
    const raise = Math.max(0, ...players.people.map((person) => person.raise))
    most = Math.max(most, raise)
    if (raise > 0.05) first ??= t
    if (raise >= 1 || (mode === 'all' && players.people.some(({ side }) => side !== null))) full ??= t
    if (t > 0 && players.people.length > 1) others++
    watch?.(players, t)
    if (full !== null) break
  }
  return { full, first, most, others }
}
export const raising = (arm: Arm): Pose => () => ({ right: arm })
