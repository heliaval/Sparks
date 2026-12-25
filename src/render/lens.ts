/** The virtual camera of Home and joining: one slow pan and zoom for everybody in view. See docs/framing.md. */
import { STAGE, type Person } from '../contracts'
import { REACH } from '../wide'
import type { View } from './figure'

/** How far it goes in, and the size up to which it does. 1 is a player at the booth. */
const NEAREST = 1.4
const SMALL = 0.72
/** Stage pixels kept free at the sides when there is room, and when there is little. */
const BESIDE = 150
const LEAST = 40
/** Heads are not brought higher than this. */
const TOP = 170
/** Smaller corrections are not made: stage pixels, and share of the zoom. */
const LOOSE = 40
const LOOSE_ZOOM = 0.08
/** Speed of the two steps that follow the goal one after the other: with them it starts and ends gently, and arrives after about a second. */
const PACE = 4.7
/** Seconds in which the place of a person is evened out, for spreading them. */
const EVEN = 0.3

/** `x * zoom + x0`, and down the same from the lower border, `drop` lower. */
interface Shot {
  zoom: number
  x: number
  drop: number
}
const PLAIN: Shot = { zoom: 1, x: 0, drop: 0 }
type Seen = Pick<Person, 'id' | 'head' | 'size'>
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const mix = (a: Shot, b: Shot, part: number): Shot => ({ zoom: a.zoom + (b.zoom - a.zoom) * part, x: a.x + (b.x - a.x) * part, drop: a.drop + (b.drop - a.drop) * part })

/** The shot for these people: as the camera sees them, unless they are all far away or at the side. */
export function shotFor(people: readonly Seen[]): Shot {
  if (!people.length) return PLAIN
  const { width, height } = STAGE
  const left = clamp(Math.min(...people.map(({ head }) => head.x - REACH * head.r)), 0, width)
  const right = clamp(Math.max(...people.map(({ head }) => head.x + REACH * head.r)), 0, width)
  const largest = Math.max(...people.map(({ size }) => size))
  const zoom = Math.max(1, Math.min(NEAREST, SMALL / largest, (width - 2 * LEAST) / (right - left || 1)))
  // Room at both sides, as much as there is
  const free = Math.max(0, Math.min(BESIDE, (width - (right - left) * zoom) / 2))
  let x = clamp((width / 2) * (1 - zoom), free - left * zoom, width - free - right * zoom)
  // The border of the camera picture stays out of view beside somebody who stands on it
  x = clamp(x, width - 2 * (width - right) - width * zoom, 2 * left)
  const top = Math.min(...people.map(({ head }) => head.y))
  return { zoom, x, drop: Math.max(0, Math.min(TOP, top) - height + (height - top) * zoom) }
}
const near = (a: Shot, b: Shot) => {
  const middle = STAGE.width / 2
  return Math.abs(a.zoom / b.zoom - 1) < LOOSE_ZOOM && Math.abs(middle * (a.zoom - b.zoom) + a.x - b.x) < LOOSE && Math.abs(a.drop - b.drop) < LOOSE
}

export class Lens {
  private goal = PLAIN
  private halfway = PLAIN
  private now = PLAIN
  private stretch = 1
  /** Where each person is spread from, evened out. */
  private readonly places = new Map<number, { x: number; r: number }>()

  /** Takes in a new picture. `hidden`: nobody is drawn now, so it goes to its place at once. */
  see(people: readonly Seen[], seconds: number, stretch: number, hidden = false): void {
    this.stretch = stretch
    for (const id of this.places.keys()) if (!people.some((person) => person.id === id)) this.places.delete(id)
    const even = 1 - Math.exp(-seconds / EVEN)
    for (const { id, head } of people) {
      const place = this.places.get(id)
      if (!place) this.places.set(id, { x: head.x, r: head.r })
      else {
        place.x += (head.x - place.x) * even
        place.r += (head.r - place.r) * even
      }
    }
    // With nobody in view it stays where it is, for whoever comes back
    if (people.length) {
      const shot = shotFor(people)
      const wanted = near(shot, PLAIN) ? PLAIN : shot
      if (!near(wanted, this.goal) || wanted === PLAIN) this.goal = wanted
    } else if (hidden) this.goal = PLAIN
    if (hidden) this.halfway = this.now = this.goal
    // Small steps, so that a slow computer sees the same movement
    for (let left = seconds; left > 1e-6; left -= 1 / 60) {
      const part = 1 - Math.exp(-PACE * Math.min(left, 1 / 60))
      this.halfway = mix(this.halfway, this.goal, part)
      this.now = mix(this.now, this.halfway, part)
    }
    // Arrived, so that nothing has to be drawn again
    if (Math.abs(this.now.x - this.goal.x) + Math.abs(this.now.drop - this.goal.drop) < 0.3 && Math.abs(this.now.zoom - this.goal.zoom) < 0.0003) this.halfway = this.now = this.goal
  }

  /** How to draw this person on the wide stage: moved apart from the others, and as large as in a narrow window. */
  viewOf({ id, head }: Pick<Person, 'id' | 'head'>): View {
    const { now, stretch } = this
    const y = STAGE.height * (1 - now.zoom) + now.drop
    if (stretch === 1) return { scale: now.zoom, x: now.x, y }
    const { x, r } = this.places.get(id) ?? head
    const { width } = STAGE
    const apart = now.x + (x * now.zoom + now.x) * (stretch - 1)
    const low = width * stretch - 2 * Math.max(0, width - x - REACH * r) - width * now.zoom
    return { scale: now.zoom, x: clamp(apart, low, 2 * Math.max(0, x - REACH * r)), y }
  }
}
