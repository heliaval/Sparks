/** Who stands in front, and where a head is while hands cover it: both keep their last answer until a change is clear. */
import type { Landmark, Person, Side } from '../contracts'

/** Somebody must look this much larger before they step in front of another. */
const NEARER = 1.1

/** Sorts people from the back to the front. Two at the same distance keep their order, so they do not flicker through each other. */
export class Depth {
  private before: number[] = []

  sort(people: readonly Person[]): Person[] {
    const place = (person: Person) => this.before.indexOf(person.id)
    // Those already known in their last order, newcomers in the order given.
    const all = people.filter((person) => place(person) >= 0).sort((a, b) => place(a) - place(b))
    for (const person of people)
      if (place(person) < 0) {
        const at = all.findIndex((other) => other.size > person.size)
        all.splice(at < 0 ? all.length : at, 0, person)
      }
    for (let end = all.length - 1; end > 0; end--)
      for (let k = 0; k < end; k++) if (all[k]!.size > all[k + 1]!.size * NEARER) [all[k], all[k + 1]] = [all[k + 1]!, all[k]!]
    this.before = all.map((person) => person.id)
    return all
  }

  /** Both sides from the back to the front. A side without a person, such as the computer, is behind. */
  sides(people: readonly Person[]): readonly [Side, Side] {
    const sorted = this.sort(people)
    const place = (side: Side) => sorted.findIndex((person) => person.side === side)
    return place(0) > place(1) ? [1, 0] : [0, 1]
  }
}

/** A head cannot grow or shrink by more than this from one picture to the next. */
const JUMP = 1.2
/** Seconds after which a jump is believed. Hands on the head make it look larger, and that may last for a whole pose. */
const LARGER = 5
const SMALLER = 0.5

/** The head for the photo booth, where its size decides the view. During a jump it keeps its size and only moves along. */
export class SteadyHead {
  private r = 0
  private offX = 0
  private offY = 0
  private x = 0
  private y = 0
  private jumping = 0

  see(head: Landmark & { r: number }, seconds: number): Landmark & { r: number } {
    const grown = this.r ? head.r / this.r : 1
    const waits = grown > JUMP ? LARGER : grown < 1 / JUMP ? SMALLER : 0
    if (this.jumping >= waits) {
      this.r = head.r
      this.jumping = this.offX = this.offY = 0
    } else {
      if (!this.jumping) {
        this.offX = this.x - head.x
        this.offY = this.y - head.y
      }
      this.jumping += seconds
    }
    this.x = head.x + this.offX
    this.y = head.y + this.offY
    return { x: this.x, y: this.y, r: this.r, confidence: head.confidence }
  }
}
