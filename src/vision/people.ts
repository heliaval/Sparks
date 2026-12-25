/** People as plain numbers in one buffer, so the worker can hand them over without copying or making new objects of them. */
import { GAP_POINTS, MOST_PEOPLE, OUTLINE_POINTS, type Landmark, type PerSide, type Person, type Side } from '../contracts'

const WAYS = [null, 'both', 'one'] as const
/** id, side, size, raise, way, gaps, then the head with its radius and four places of three numbers. */
const HEADER = 6 + 4 + 4 * 3
const LINE = OUTLINE_POINTS * 2
const GAP = GAP_POINTS * 2
const EACH = HEADER + LINE + 2 * GAP
export const PEOPLE_LENGTH = 1 + MOST_PEOPLE * EACH

export function packPeople(people: readonly Person[], out: Float32Array): void {
  out[0] = people.length
  people.forEach((person, k) => {
    let at = 1 + k * EACH
    const put = (...values: number[]) => {
      for (const value of values) out[at++] = value
    }
    put(person.id, person.side ?? -1, person.size, person.raise, WAYS.indexOf(person.raising), person.gaps.length)
    put(person.head.x, person.head.y, person.head.confidence, person.head.r)
    for (const { x, y, confidence } of [...person.shoulders, ...person.hands]) put(x, y, confidence)
    out.set(person.outline, at)
    person.gaps.forEach((gap, g) => out.set(gap, at + LINE + g * GAP))
  })
}

/** The outlines are views of the buffer. */
export function unpackPeople(from: Float32Array): Person[] {
  return Array.from({ length: from[0]! }, (_, k): Person => {
    const base = 1 + k * EACH
    const v = (n: number) => from[base + n]!
    const place = (n: number): Landmark => ({ x: v(n), y: v(n + 1), confidence: v(n + 2) })
    const pair = (n: number): PerSide<Landmark> => [place(n), place(n + 3)]
    const line = base + HEADER
    return {
      id: v(0),
      side: v(1) < 0 ? null : (v(1) as Side),
      size: v(2),
      raise: v(3),
      raising: WAYS[v(4)]!,
      outline: from.subarray(line, line + LINE),
      gaps: Array.from({ length: v(5) }, (_, g) => from.subarray(line + LINE + g * GAP, line + LINE + (g + 1) * GAP)),
      head: { ...place(6), r: v(9) },
      shoulders: pair(10),
      hands: pair(16),
    }
  })
}

/** Where somebody's head is in the camera picture. */
export type Spotted = Pick<Person, 'side' | 'head'>
