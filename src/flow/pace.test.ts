import { expect, test } from 'vitest'
import { createRng } from '../core/rng'
import { createPace, MOST_PATIENCE, PATIENCE, SAVINGS, saves, WINDOW, type Pace, type PaceLevel } from './pace'

const SMOOTH = 1 / 60

/** Plays pictures whose length in seconds depends on the level and the time, and notes what the level does. */
function live(pace: Pace, seconds: number, picture: (level: PaceLevel, time: number) => number, free: (time: number) => boolean = () => true) {
  const changes: [second: number, level: PaceLevel][] = []
  const at = [0, 0, 0, 0, 0]
  let level = pace.frame(0)
  for (let time = 0; time < seconds; ) {
    const length = picture(level, time)
    time += length
    at[level]! += length
    const next = pace.frame(length, free(time))
    if (next !== level) changes.push([time, next])
    level = next
  }
  /** Share of the time at each level. */
  return { changes, share: at.map((time) => time / seconds), last: level }
}
/** The same few lengths in ms, over and over. */
function play(pace: Pace, seconds: number, ...lengths: number[]) {
  let i = 0
  return live(pace, seconds, () => lengths[i++ % lengths.length]! / 1000).changes
}
const level = (pace: Pace) => pace.frame(0)
const HOUR = 3600

test('smooth pictures keep everything, on screens of 50 to 240 pictures a second', () => {
  for (const rate of [50, 60, 75, 120, 144, 240]) expect(play(createPace(), 300, 1000 / rate), `${rate}`).toEqual([])
})

test('one hiccup, a hidden tab and useless numbers change nothing', () => {
  const pace = createPace()
  for (const hiccup of [100, 300, 499, 3000, 600_000, -5, NaN, Infinity]) {
    play(pace, 3, 16.7)
    expect(pace.frame(hiccup / 1000)).toBe(0)
    expect(play(pace, 3, 16.7)).toEqual([])
  }
})

test('every sixth picture dropped is too much, one in fifty is not', () => {
  expect(play(createPace(), 5, 16.7, 16.7, 16.7, 16.7, 16.7, 33.4)).toHaveLength(1)
  expect(play(createPace(), 120, ...Array(49).fill(16.7), 33.4)).toEqual([])
})

test('a slow computer gives up the first level after four seconds and then one every two, until it is smooth', () => {
  const { changes } = live(createPace(), PATIENCE, (level) => (level >= 3 ? SMOOTH : 2 * SMOOTH))
  expect(changes.map(([, level]) => level)).toEqual([1, 2, 3])
  changes.forEach(([second], i) => expect(Math.abs(second - WINDOW * (i + 2))).toBeLessThan(0.2))
})

// The three cases of the independent check, an hour each. Saving cannot help in any of them.
test.each([1, 2, 3, 4, 5, 6])('pictures dropped at random, 6 in 100, cost next to nothing (chance %i)', (seed) => {
  const random = createRng(seed)
  const { share, changes } = live(createPace(), HOUR, () => (random() < 0.06 ? 2 : 1) * SMOOTH)
  expect(share[0]).toBeGreaterThan(0.9)
  expect(changes.length).toBeLessThan(30)
})

test.each([45, 20, 33, 35, 40, 60, 66, 90])('three slow seconds every %i are not answered for long, wherever they start', (every) => {
  for (let shift = 0; shift < every; shift += 2)
    for (const slow of [2, 3]) {
      const { share, last } = live(createPace(), HOUR, (_, time) => ((time + shift) % every < 3 ? slow : 1) * SMOOTH)
      expect(share[0], `${shift} ${slow}: ${share}`).toBeGreaterThan(0.75)
      expect(share[4], `${shift} ${slow}: ${share}`).toBeLessThan(0.05)
      expect(last).toBe(0)
    }
})

test.each([30, 25, 24])('a screen of %i pictures a second is learned, and everything given back', (rate) => {
  const { changes } = live(createPace(), HOUR, () => 1 / rate)
  expect(changes.map(([, level]) => level)).toEqual([1, 2, 3, 4, 0])
  expect(changes.at(-1)![0]).toBeLessThan(20)
})

test('on a slow screen real trouble still counts, and a faster one is noticed', () => {
  const pace = createPace()
  live(pace, 60, () => 1 / 30)
  expect(live(pace, 60, (level) => (level >= 1 ? 1 : 2) / 30).changes.map(([, level]) => level)).toEqual([1, 0, 1])
  live(pace, 120, () => SMOOTH)
  expect(level(pace)).toBe(0)
  expect(live(pace, 20, (level) => (level >= 2 ? 1 : 2) * SMOOTH).last).toBe(2)
})

test('only the last saving helps: it is found, and kept', () => {
  const { share, last } = live(createPace(), HOUR, (level) => (level === 4 ? 1 : 2) * SMOOTH)
  expect(last).toBe(4)
  expect(share[4]).toBeGreaterThan(0.95)
})

test('a level that brought nothing goes back even when the pictures stay late', () => {
  // The first saving helps a little, the others not at all.
  const { share } = live(createPace(), HOUR, (level) => (level >= 1 ? 2 : 4) * SMOOTH)
  expect(share[1]! + share[0]!, `${share}`).toBeGreaterThan(0.9)
  expect(share[1]).toBeGreaterThan(0.8)
})

test('levels come back one at a time and only after a long calm', () => {
  const pace = createPace()
  live(pace, 3 * WINDOW + 1, (level) => (level >= 2 ? 1 : 2) * SMOOTH)
  expect(level(pace)).toBe(2)
  const changes = play(pace, 3 * PATIENCE, 16.7)
  expect(changes.map(([, level]) => level)).toEqual([1, 0])
  expect(changes[0]![0]).toBeGreaterThanOrEqual(PATIENCE - 2 * WINDOW)
  expect(changes[1]![0] - changes[0]![0]).toBeGreaterThanOrEqual(PATIENCE)
})

test('nothing is given back during a round', () => {
  const between = (time: number) => time % 45 > 35
  const { changes } = live(createPace(), HOUR, (level) => (level >= 2 ? 1 : 2) * SMOOTH, between)
  let before = 0
  for (const [time, level] of changes) {
    if (level < before) expect(between(time)).toBe(true)
    before = level
  }
  const slow = live(createPace(), HOUR, () => 1 / 30, between)
  expect(slow.last).toBe(0)
  expect(slow.changes.at(-1)![0]).toBeLessThan(45)
})

test('a computer that is only smooth while it saves does not flap', () => {
  const { changes } = live(createPace(), 4 * HOUR, (level) => (level >= 2 ? 1 : 2) * SMOOTH)
  const waits = changes.flatMap(([time, level], i) => (i && level < changes[i - 1]![1] ? [time - changes[i - 1]![0]] : []))
  // Four hours: each try waits twice as long as the one before, up to ten minutes.
  expect(waits.length).toBeLessThan(35)
  expect(waits[1]! / waits[0]!).toBeGreaterThan(1.7)
  expect(Math.max(...waits)).toBeLessThan(MOST_PATIENCE + 2 * WINDOW)
})

test('the savings add up in the order of the plan', () => {
  const on = (level: PaceLevel) => SAVINGS.filter((saving) => saves(level, saving))
  expect(on(0)).toEqual([])
  expect(on(1)).toEqual(['smallerCanvas'])
  expect(on(2)).toEqual(['smallerCanvas', 'slowerBackground'])
  expect(on(3)).toEqual(['smallerCanvas', 'slowerBackground', 'fewerEffects'])
  expect(on(4)).toEqual([...SAVINGS])
})
