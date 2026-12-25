import { SIDES, type Ember, type GameEvent, type PerSide } from '../contracts'
import { createRng } from '../core/rng'
import type { Sound } from './recipes'

/** A short piece of play, for the tests and the listening page. Not part of the app. */
export interface Scene {
  seconds: number
  /** What happens, in order of `at`, in seconds from the start. */
  events: readonly { at: number; sound: Sound }[]
  /** The embers held at a moment. */
  embers(at: number): PerSide<Ember | null>
}

/** Events arrive with the pictures of the game, 60 a second. */
const FRAME = 1 / 60
const place = { x: 640, y: 360 }

const none = (): PerSide<Ember | null> => [null, null]

/** An ember that is caught at `from` and held for `length` seconds: its events, and how it looks in between. */
const GROWS = [0, 0.68, 1.37, 3.2, 5.4]
function hold(side: 0 | 1, from: number, length: number) {
  const steps = GROWS.filter((after) => after <= length)
  const events = steps.map((after, i) => ({
    at: from + after,
    sound: { ...place, at: from + after, type: i === 0 ? 'emberCaught' : 'emberGrown', side, value: i + 1 } as GameEvent,
  }))
  const value = steps.length
  events.push({ at: from + length, sound: { ...place, at: from + length, type: 'emberLaunched', side, value } })
  events.push({ at: from + length + 0.55, sound: { ...place, at: from + length + 0.55, type: 'sparkScored', side, value } })
  const ember = (at: number): Ember | null =>
    at < from || at >= from + length ? null : { ...place, r: 20, value: GROWS.filter((after) => after <= at - from).length, burn: (at - from) / 8 }
  return { events, ember, side }
}

/** `rate` sparks a second for `seconds`, each caught, scored, thrown, blocked or grown by either side. */
export function shower(rate: number, seconds: number, seed = 1): Scene {
  const random = createRng(seed)
  const events = Array.from({ length: Math.round(rate * seconds) }, (_, i) => {
    const at = Math.floor(((i + random()) / rate) / FRAME) * FRAME
    const kind = random()
    const type = kind < 0.6 ? 'sparkScored' : kind < 0.75 ? 'emberCaught' : kind < 0.88 ? 'sparkThrown' : kind < 0.96 ? 'throwBlocked' : 'emberGrown'
    return { at, sound: { ...place, at, type, side: random() < 0.5 ? 0 : 1, value: type === 'emberGrown' ? 2 : 1 } as GameEvent }
  })
  return { seconds, events, embers: none }
}

function join(seconds: number, parts: readonly { events: readonly { at: number; sound: Sound }[]; ember?: (at: number) => Ember | null; side?: 0 | 1 }[]): Scene {
  return {
    seconds,
    events: parts.flatMap((part) => part.events).sort((a, b) => a.at - b.at),
    embers: (at) => SIDES.map((side) => parts.find((part) => part.side === side && part.ember?.(at))?.ember?.(at) ?? null) as PerSide<Ember | null>,
  }
}

/** The bomb: it lands, ticks faster and faster, crosses twice, bursts, and the round ends with a new best. */
export function bombEnding(from: number): { at: number; sound: Sound }[] {
  const events: { at: number; sound: Sound }[] = [{ at: from, sound: { ...place, at: from, type: 'bombDropped', value: 4 } }]
  const fuse = 12
  for (let at = 1; at < fuse; at += Math.max(0.12, (fuse - at) / 12)) {
    events.push({ at: from + at, sound: { ...place, at, type: 'bombTicked', secondsLeft: fuse - at } })
  }
  const add = (at: number, sound: object) => events.push({ at: from + at, sound: { ...place, at, ...sound } as Sound })
  add(3.4, { type: 'bombShoved', side: 0 })
  add(3.9, { type: 'bombCrossed', side: 1, value: 5 })
  add(7.6, { type: 'bombKnocked', side: 1, value: 3 })
  add(8.1, { type: 'bombCrossed', side: 0, value: 6 })
  add(10.9, { type: 'bombShoved', side: 0 })
  add(11.3, { type: 'bombCrossed', side: 1, value: 7 })
  add(fuse, { type: 'bombBurst', side: 0, value: 7 })
  add(fuse + 0.02, { type: 'roundEnded', side: 0 })
  events.push({ at: from + fuse + 0.04, sound: 'newBest' })
  return events
}

const event = (at: number, sound: object) => ({ at, sound: { ...place, at, ...sound } as Sound })

export const SCENES = {
  calm: join(12, [hold(0, 0.2, 3.6), shower(0.8, 11, 5)]),
  busy: join(12, [
    hold(0, 0.5, 5.7),
    hold(1, 3, 2),
    shower(6, 11.5, 2),
    { events: [event(4, { type: 'crownGained', side: 1 }), event(8, { type: 'crownHit', side: 0, value: 3 }), event(9, { type: 'emberKnocked', side: 1, value: 4 })] },
  ]),
  crowded: join(12, [hold(0, 2, 5.7), shower(60, 11.5, 3), { events: [event(5, { type: 'crownHit', side: 1, value: 3 })] }]),
  last: join(17, [{ events: bombEnding(0.5) }, shower(3, 11.5, 4), hold(1, 5, 3.4)]),
} satisfies Record<string, Scene>
