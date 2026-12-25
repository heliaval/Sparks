/** How the 1280 wide world of the rules lies on a wider window: the middle as at 16:9, the sides further out, and sizes stay. See docs/framing.md. */
import { SIDES, STAGE, type PerSide, type Person } from './contracts'

const USUAL = STAGE.width / STAGE.height
/** Width to height of the widest window that is filled to its sides. */
const WIDEST = 2.25
/** Less than this is a window of 16:9 whose sides were rounded. */
const LEAST = 1.01

/** Where the two players stand on the stage. */
export const HOMES: Readonly<PerSide<number>> = [330, 950]

const { middle: MIDDLE } = STAGE
/** Up to this far from the middle everything is as at 16:9: there the arms of both players meet the sparks. */
const SAME = 250
const OUTSIDE = MIDDLE - SAME

/** How many times wider than 1280 by 720 the stage of this window is, from 1 on. */
export function stretchOf(width: number, height: number): number {
  const stretch = Math.min(WIDEST, width / height) / USUAL
  return stretch > LEAST ? stretch : 1
}

/** Where a place of the rules is on the wide stage. The additional width comes in evenly from `SAME` on, so nothing changes its speed at once. */
export function drawnAt(x: number, stretch: number): number {
  if (stretch === 1) return x
  const far = Math.abs(x - MIDDLE)
  const out = Math.max(0, far - SAME) / OUTSIDE
  return MIDDLE * stretch + Math.sign(x - MIDDLE) * (far + MIDDLE * (stretch - 1) * out * out)
}
/** The other way round: the place in the rules of something on the wide stage. */
export function ruleAt(x: number, stretch: number): number {
  if (stretch === 1) return x
  const far = Math.abs(x - MIDDLE * stretch)
  const more = (MIDDLE * (stretch - 1)) / OUTSIDE ** 2
  const out = Math.max(0, far - SAME)
  return MIDDLE + Math.sign(x - MIDDLE * stretch) * (Math.min(far, SAME) + (Math.sqrt(1 + 4 * more * out) - 1) / (2 * more))
}
/** How much faster than in the rules something at this place of the rules goes across the wide stage. */
export const spreadAt = (x: number, stretch: number) => 1 + (2 * MIDDLE * (stretch - 1) * Math.max(0, Math.abs(x - MIDDLE) - SAME)) / OUTSIDE ** 2

/** How far shoulders and hanging arms reach from the middle of the head, in head radii. */
export const REACH = 2.4
/** Seconds in which an anchor goes most of the way. The rules feel it as a movement of the body. */
const SLOW = 1
/** With less room than this beside a player, the anchor moves toward the border. */
const ROOM = 150

/**
 * The place on the stage that each player is moved out from in a wide window. It is the middle, so the two stand as far apart as at 16:9 and the
 * additional width lies outside of them. For somebody who stands half outside the camera picture it is the border, or the straight cut through their
 * body would stand inside the window.
 */
export class Anchors {
  readonly at: PerSide<number> = [MIDDLE, MIDDLE]
  private readonly seen: PerSide<boolean> = [false, false]

  /** The two players changed sides: each goes on from their own anchor, or a wide window would move them by a hand's breadth at once. */
  swap(): void {
    this.at.reverse()
    this.seen.reverse()
  }

  see(people: readonly Pick<Person, 'side' | 'head'>[], seconds: number): void {
    for (const side of SIDES) {
      const head = people.find((person) => person.side === side)?.head
      if (!head) {
        this.seen[side] = false
        continue
      }
      const border = side ? STAGE.width : 0
      const room = Math.abs(border - head.x) - REACH * head.r
      const goal = border + (MIDDLE - border) * Math.min(1, Math.max(0, room / ROOM))
      this.at[side] += (goal - this.at[side]) * (this.seen[side] ? 1 - Math.exp(-seconds / SLOW) : 1)
      this.seen[side] = true
    }
  }
}
