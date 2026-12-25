/** Does the figure do what the player does? Compares the drawn hand and head with the true ones, on Home and in a round for one. */
import { type Point } from '../../src/contracts'
import { FigureArt, personShape } from '../../src/render/figure'
import { BODY } from '../../src/render/look'
import { between, ease, headOf, rest, SETUPS, type Act, type Place, type Pose } from './people.mts'
import { drawnHand, onStage, Watch, type Seen } from './watch.mts'

/** All pixels are those of the stage. */
export interface Follow {
  /** How large the figure is for the body in the camera picture. */
  size: number
  /** Drawn movement for each pixel of the true one at that size: 1 is the same movement. */
  handAcross: number
  handUp: number
  headAcross: number
  /** Milliseconds behind the camera picture. */
  lateSlow: number
  lateFast: number
  /** The bright ball that is drawn at the hand, behind the line. */
  ballLate: number
  /** Movement that comes from the framing alone, for each pixel of true movement, and in pixels a second while nobody moves. */
  own: number
  ownStill: number
  /** Drawn hand in pixels a second while nobody moves. */
  trembles: number
  /** How unevenly the hand goes from picture to picture compared with the true one, slow: 0 is as even. */
  uneven: number
}

type Part = 'still' | 'reach' | 'lean and stay' | 'slow across' | 'slow up' | 'fast across' | 'fast up' | 'lean'
const PARTS: [Part, number][] = [['slow across', 6], ['still', 3], ['fast across', 3], ['still', 2], ['slow up', 6], ['fast up', 3], ['lean', 4], ['still', 2], ['reach', 5], ['still', 3], ['lean and stay', 5], ['still', 3]]
const TOTAL = PARTS.reduce((sum, [, seconds]) => sum + seconds, 0)

/** There and back again, `each` seconds one way. */
const swing = (time: number, each: number) => {
  const turn = Math.floor(time / each)
  const share = ease(time / each - turn)
  return turn % 2 ? 1 - share : share
}

function script(place: Place, from: number, setup: Watch['camera']['setup']): { act: Act; partAt: (time: number) => Part } {
  const { x, neck, size } = setup
  const at = (dx: number, dy: number): Point => ({ x: x + dx * size, y: neck + dy * size })
  // At a laptop the arm goes out as far as the picture allows
  const wide = place === 'laptop' ? 205 : 225
  const low = rest(setup)
  const near = at(125, 60)
  const partAt = (time: number): Part => {
    let left = (time - from) % TOTAL
    for (const [part, seconds] of PARTS) if ((left -= seconds) < 0) return part
    return 'still'
  }
  const act: Act = (time) => {
    let left = Math.max(0, time - from) % TOTAL
    let part: Part = 'still'
    for (const [one, seconds] of PARTS) {
      part = one
      if (left < seconds) break
      left -= seconds
    }
    const pose: Pose = { lean: { x: 0, y: 0 }, hands: [low[0], near] }
    if (part === 'slow across') pose.hands[1] = between(near, at(wide, 40), swing(left, 1.5))
    if (part === 'fast across') pose.hands[1] = between(near, at(wide, 40), swing(left, 0.25))
    if (part === 'slow up') pose.hands[1] = between(near, at(130, -75), swing(left, 1.5))
    if (part === 'fast up') pose.hands[1] = between(near, at(130, -75), swing(left, 0.25))
    if (part === 'reach') {
      // One hand toward the camera and out, held there: at a laptop such an arm looks as wide as a body
      const share = ease(left / 0.5) - ease((left - 4.5) / 0.5)
      pose.hands[1] = between(near, at(wide * 0.9, 60), share)
      pose.near = [1, 1 + (place === 'laptop' ? 0.9 : 0.3) * share]
    }
    if (part.startsWith('lean')) {
      pose.lean = { x: (part === 'lean' ? 45 : 62) * size * (part === 'lean' ? swing(left, 2) : ease(left / 1) - ease((left - 4) / 1)), y: 0 }
      pose.hands = [low[0], near].map((hand) => ({ x: hand.x + pose.lean.x, y: hand.y })) as [Point, Point]
    }
    return pose
  }
  return { act, partAt }
}

const sum = (list: readonly number[]) => list.reduce((all, one) => all + one, 0)
const mean = (list: readonly number[]) => sum(list) / (list.length || 1)

/** How late one line of values follows another, in seconds, and how much of its size it has. */
function compare(times: readonly number[], drawn: readonly number[], right: (time: number) => number): { late: number; gain: number } {
  let best = { late: 0, gain: 0 }
  let least = Infinity
  for (let late = -0.02; late <= 0.3; late += 0.0025) {
    const goal = times.map((time) => right(time - late))
    const [a, b] = [mean(goal), mean(drawn)]
    const across = sum(goal.map((one, k) => (one - a) * (drawn[k]! - b)))
    const own = sum(goal.map((one) => (one - a) ** 2))
    const gain = across / own
    const off = sum(goal.map((one, k) => (drawn[k]! - b - gain * (one - a)) ** 2))
    if (off < least) [least, best] = [off, { late, gain }]
  }
  return best
}

export function follow(place: Place, home: boolean, seed: number, clean = false): Follow {
  const watch = new Watch(place, seed, () => ({ lean: { x: 0, y: 0 }, hands: rest(SETUPS[place]) }))
  const { camera } = watch
  camera.clean = clean
  if (home) watch.until(2)
  else watch.enter()
  const from = watch.now
  const { act, partAt } = script(place, from, camera.setup)
  watch.act = act
  const seen = watch.until(from + TOTAL)
  const art = new FigureArt(BODY, 0)
  const rows = seen.map((one: Seen) => {
    const person = one.frame.people[0]
    if (person) art.update(personShape(person))
    const [, ball] = (art as unknown as { handAt: [Point, Point] }).handAt
    return { one, part: partAt(one.time), hand: person ? drawnHand(person.outline, camera, one, 1) : null, head: person?.head ?? null, ball: person && person.hands[1].confidence > 0.3 ? { ...ball } : null }
  })
  const scale = mean(seen.map(({ framing }) => framing.scale))
  const some = <K extends 'hand' | 'head' | 'ball'>(key: K, axis: 'x' | 'y', ...parts: Part[]) => {
    const list = rows.filter((row) => parts.includes(row.part) && row[key])
    const goal = (time: number) => {
      const pose = act(time)
      return (key === 'head' ? headOf(camera.setup, pose) : pose.hands[1])[axis] * scale
    }
    return compare(list.map(({ one }) => one.time), list.map((row) => row[key]![axis]), goal)
  }
  const moves = rows.slice(1).map((row, k) => {
    const before = rows[k]!
    const place = row.one.pose.hands[1]
    const [a, b] = [onStage(before.one.framing, place), onStage(row.one.framing, place)]
    const old = before.one.pose.hands[1]
    return {
      part: row.part,
      same: row.part === before.part,
      seconds: row.one.time - before.one.time,
      own: Math.hypot(a.x - b.x, a.y - b.y),
      right: Math.hypot(place.x - old.x, place.y - old.y) * scale,
      drawn: row.hand && before.hand ? Math.hypot(row.hand.x - before.hand.x, row.hand.y - before.hand.y) : null,
    }
  })
  const still = moves.filter(({ part, same }) => part === 'still' && same)
  const busy = moves.filter(({ part }) => part !== 'still')
  const slow = moves.filter(({ part, right, drawn }) => part.startsWith('slow') && drawn !== null && right > 1)
  const ratio = slow.map(({ right, drawn }) => drawn! / right).sort((a, b) => a - b)
  const seconds = sum(still.map((one) => one.seconds))
  const slowHand = some('hand', 'x', 'slow across')
  return {
    size: scale,
    handAcross: (slowHand.gain + some('hand', 'x', 'fast across').gain) / 2,
    handUp: (some('hand', 'y', 'slow up').gain + some('hand', 'y', 'fast up').gain) / 2,
    headAcross: some('head', 'x', 'lean').gain,
    lateSlow: 1000 * slowHand.late,
    lateFast: 1000 * some('hand', 'x', 'fast across').late,
    ballLate: 1000 * some('ball', 'x', 'slow across').late,
    own: sum(busy.map((one) => one.own)) / sum(busy.map((one) => one.right)),
    ownStill: sum(still.map((one) => one.own)) / seconds,
    trembles: sum(still.map((one) => one.drawn ?? 0)) / seconds,
    uneven: ratio.length ? (ratio[Math.floor(ratio.length * 0.9)]! - ratio[Math.floor(ratio.length * 0.1)]!) / 2 : NaN,
  }
}
