/** What happens on the home screen: who is bright, and how the eye lets the first person in. */
import { STAGE, type Person, type Point, type Side } from '../contracts'
import { Gaze, letIn } from './eye'
import { clamp, smooth, type Shade } from './look'

/** People smaller than this are far away: the eye looks at them, but nobody has arrived yet. */
const NEAR = 0.35
/** Stage pixels past the middle before somebody changes color. */
const MIDDLE_GIVE = 40
/** A hand must be this far on its way before it selects somebody. */
const RAISED = 0.1

export interface Standing {
  person: Person
  side: Side
  shade: Shade
}

/** Gives everybody a side and a shade. Remembers both, so nobody flickers at the middle. */
export class Crowd {
  private readonly sides = new Map<number, Side>()

  stand(people: readonly Person[]): Standing[] {
    for (const id of this.sides.keys()) if (!people.some((person) => person.id === id)) this.sides.delete(id)
    const all = people.map((person) => {
      const known = this.sides.get(person.id)
      const middle = STAGE.middle + (known === undefined ? 0 : known === 0 ? MIDDLE_GIVE : -MIDDLE_GIVE)
      const side = person.side ?? (person.head.x < middle ? 0 : 1)
      this.sides.set(person.id, side)
      return { person, side, chosen: person.side !== null || person.raise > RAISED }
    })
    // The first two in view are next in line. For each one selected, one of them steps back, first the one on the same side.
    const chosen = all.filter((one) => one.chosen)
    const next = all
      .filter((one) => !one.chosen)
      .sort((a, b) => a.person.id - b.person.id)
      .slice(0, 2)
      .sort((a, b) => Number(chosen.some((one) => one.side === a.side)) - Number(chosen.some((one) => one.side === b.side)))
      .slice(0, Math.max(0, 2 - chosen.length))
    return all.map((one) => ({ person: one.person, side: one.side, shade: one.chosen ? 0 : next.includes(one) ? 1 : 2 }))
  }
}

/** What the words should say: come closer, loading, or raise a hand. */
export type HomePhase = 'eye' | 'loading' | 'ready'

/** Seconds somebody must be there before the eye lets them in, and be gone before it returns. */
const ARRIVED = 0.2
const LEFT = 1.5
/** The eye is shut after this long, gone after this long, and then the light starts. */
const SHUT = 0.65
const GONE = 1.4
const DARK = 1.45
/** Seconds the light stays with one person, and at most in all. */
const STAY = 0.46
const MOST = 2

export class Home {
  phase: HomePhase = 'eye'
  readonly gaze = new Gaze()
  /** Seconds since the eye started to let somebody in, or came back. */
  private time = 1
  private here = 0
  private gone = 0
  /** Whom the light visits, from left to right. */
  private visits: number[] | null = null
  private people: readonly Person[] = []

  step(people: readonly Person[], seconds: number, still: boolean): HomePhase {
    this.people = people
    const someone = people.some((person) => person.size >= NEAR)
    this.here = someone ? this.here + seconds : 0
    this.gone = someone ? 0 : this.gone + seconds
    this.time += seconds
    if (!this.visits) this.stops.clear()
    if (this.phase === 'eye') {
      const target = people.reduce<Person | null>((near, person) => (person.size > (near?.size ?? 0) ? person : near), null)
      if (still) this.gaze.rest()
      else this.gaze.look(target?.head ?? null, seconds)
      this.gaze.open = Math.min(this.gaze.open, still ? 1 : clamp(this.time / 0.2))
      if (someone && (still || this.here > ARRIVED)) {
        this.phase = still ? 'ready' : 'loading'
        this.time = 0
      }
    } else if (this.gone > LEFT) {
      this.phase = 'eye'
      this.time = 0
      this.visits = null
    } else if (this.phase === 'loading') {
      this.gaze.open = letIn(this.time)
      if (this.time >= DARK) this.visits ??= [...people].sort((a, b) => a.head.x - b.head.x).map((person) => person.id)
      // A hand raised during the light counts at once.
      if (this.visits && (this.time >= DARK + this.visits.length * this.stay() || people.some((person) => person.side !== null))) {
        this.phase = 'ready'
        this.visits = null
      }
    }
    // The words change only when the eye is shut.
    return this.phase === 'loading' && this.time < SHUT ? 'eye' : this.phase
  }

  eyeShown(): boolean {
    return this.phase === 'eye' || (this.phase === 'loading' && this.time < GONE)
  }

  /** Whether the light has found this person. Whoever came after it started is shown at once. */
  found(id: number): boolean {
    if (this.phase !== 'loading') return this.phase === 'ready'
    const turn = this.visits?.indexOf(id)
    return turn !== undefined && (turn < 0 || this.passed() > turn + 0.1)
  }

  /** The round light, going from one person to the next, or null. */
  light(): (Point & { r: number }) | null {
    if (!this.visits?.length) return null
    const passed = this.passed()
    const last = this.visits.length - 1
    const turn = clamp(Math.floor(passed), 0, last)
    const from = this.stop(turn)
    const to = this.stop(Math.min(last, turn + 1))
    const go = turn < last ? smooth((passed - turn - 0.3) / 0.7) : 0
    const size = Math.min(clamp(passed / 0.35), clamp((last + 1 - passed) / 0.4))
    const mix = (a: number, b: number) => a + (b - a) * go
    return { x: mix(from.x, to.x), y: mix(from.y, to.y), r: mix(from.r, to.r) * size }
  }

  private stay = () => Math.min(STAY, MOST / (this.visits?.length || 1))
  private passed = () => (this.time - DARK) / this.stay()
  private readonly stops = new Map<number, Point & { r: number }>()
  /** Around head and chest, fitted to the four people of the layout. Somebody who left is still visited where they were. */
  private stop(turn: number): Point & { r: number } {
    const id = this.visits![turn]!
    const person = this.people.find((one) => one.id === id)
    if (person) this.stops.set(id, { x: person.head.x, y: person.head.y + Math.min(120, 4 * person.head.r), r: Math.min(215, 88 + 2 * person.head.r) })
    return this.stops.get(id) ?? { x: STAGE.middle, y: 400, r: 0 }
  }
}
