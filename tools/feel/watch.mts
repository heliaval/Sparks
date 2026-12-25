/** The camera part of the game, fed by a drawn player: from what they do to the frame that is on the screen. */
import { GRID, type Mask, type PerSide, type Point, type VisionFrame } from '../../src/contracts'
import { Players } from '../../src/vision/players'
import { between, Camera, ease, HAND, rest, shoulder, type Act, type Place, type Pose } from './people.mts'

/** How the camera picture is put on the stage. */
export interface Framing {
  x: number
  scale: number
}
export interface Seen {
  /** When the picture was taken, and when its outline is there. */
  time: number
  ready: number
  pose: Pose
  frame: VisionFrame
  framing: Framing
}
const HOME = 330 / GRID.cell

export class Watch {
  readonly camera: Camera
  /** What is on the screen now. */
  shown: Seen | null = null
  now = 0
  private readonly players = new Players()
  private readonly masks: PerSide<Mask> = [new Uint8Array(GRID.length), new Uint8Array(GRID.length)]
  private waiting: Seen[] = []
  private last = 0
  private next = 0
  mode: 1 | 'all' = 'all'
  act: Act

  constructor(place: Place, seed: number, act: Act) {
    this.camera = new Camera(place, seed)
    this.act = act
  }

  /** On to this moment. Returns the pictures that were taken on the way. */
  until(time: number): Seen[] {
    const taken: Seen[] = []
    while (this.next <= time) {
      const at = this.next
      const gap = Math.max(0.001, at - this.last) || 1 / 30
      const pose = this.act(at)
      const present = [...this.players.update(this.camera.take(at, gap, pose), gap, this.mode, this.masks)] as PerSide<boolean>
      const own = (this.players as unknown as { framing: Framing | null }).framing
      const seen: Seen = {
        time: at,
        ready: at + this.camera.setup.late,
        pose,
        frame: { time: at * 1000, status: 'ready', room: 'unknown', masks: [this.masks[0].slice(), this.masks[1].slice()], present, people: structuredClone(this.players.people), hand: null },
        framing: own ? { x: own.x, scale: own.scale } : { x: HOME, scale: 1 },
      }
      this.waiting.push(seen)
      taken.push(seen)
      this.last = at
      this.next = at + this.camera.gap()
    }
    this.now = time
    while (this.waiting[0] && this.waiting[0].ready <= time) this.shown = this.waiting.shift()!
    return taken
  }

  /** From the home view into a round for one, the way it happens: a hand goes up, then a few seconds of the opening. */
  enter(): void {
    const { setup } = this.camera
    const [left, right] = rest(setup)
    const up = { x: setup.x + 150 * setup.size, y: setup.neck - 100 * setup.size }
    this.act = (time) => ({ lean: { x: 0, y: 0 }, hands: [left, between(right, up, ease((time - 0.5) / 0.4) - ease((time - 3) / 0.5))] })
    this.until(2.6)
    this.mode = 1
    this.until(7)
  }
}

/** From the camera picture to the stage. */
export const onStage = ({ x, scale }: Framing, at: Point): Point => ({ x: 330 + (at.x - x * GRID.cell) * scale, y: 720 - (720 - at.y) * scale })

/** The middle of the hand as the line shows it: the end of the line the way the arm points, near where the hand can be. Null when no arm is seen there. */
export function drawnHand(line: ArrayLike<number>, camera: Camera, { pose, framing }: Pick<Seen, 'pose' | 'framing'>, side: 0 | 1): Point | null {
  const [from, to] = [onStage(framing, shoulder(camera.setup, pose, side)), onStage(framing, pose.hands[side])]
  const long = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const [ux, uy] = [(to.x - from.x) / long, (to.y - from.y) / long]
  const r = HAND * camera.setup.size * framing.scale
  let most = -Infinity
  const points: [number, number, number][] = []
  for (let i = 0; i < line.length; i += 2) {
    const [dx, dy] = [line[i]! - from.x, line[i + 1]! - from.y]
    if (Math.abs(dx * uy - dy * ux) > 1.6 * r) continue
    const far = dx * ux + dy * uy
    points.push([far, line[i]!, line[i + 1]!])
    most = Math.max(most, far)
  }
  const tip = points.filter(([far]) => far > most - 0.35 * r)
  if (!tip.length || most < 0.4 * long) return null
  const middle = (k: 1 | 2) => tip.reduce((sum, one) => sum + one[k], 0) / tip.length
  return { x: middle(1) - ux * r, y: middle(2) - uy * r }
}
