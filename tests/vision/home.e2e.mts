/** People passing by in the home view, with the real model and drawn people. */
import { expect, test } from 'vitest'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

test('four people at different distances', async () => {
  const { log, people } = await watch('distances', { learn: true, to: 3.5 })
  expect(log.frames.filter(({ at }) => at < 1).every((frame) => frame.people.length === 0)).toBe(true)
  for (const { shownAfter, ids, lineMoved } of people) {
    expect(shownAfter).toBeLessThan(0.34)
    expect(ids).toBe(1)
    expect(lineMoved[0]).toBeLessThan(1)
  }
  for (const { overlap, headOff } of people.slice(0, 3)) {
    expect(overlap[0]).toBeGreaterThan(0.82)
    expect(headOff[0]).toBeLessThan(0.3)
  }
})
test('one walks by close, another further back', async () => {
  const { people } = await watch('passersby', { learn: true, to: 6 })
  for (const { shownAfter, ids, raiseMost } of people) {
    expect(shownAfter).toBeLessThan(0.37)
    expect(ids).toBe(1)
    expect(raiseMost).toBeLessThan(0.5)
  }
  expect(people[0]!.overlap[0]).toBeGreaterThan(0.85)
})
test('two walk past each other', async () => {
  const { log } = await watch('crossing', { learn: true, to: 4.6 })
  const who = (from: number, to: number) =>
    [0, 1].map((actor) => {
      const ids = log.frames.filter(({ at }) => at > from && at < to).flatMap((frame) => frame.people.filter((person) => person.actor === actor).map(({ id }) => id))
      return [...new Set(ids)]
    })
  expect(who(1.3, 2.2)).toEqual(who(3.6, 4.6))
})
test('sweeping arms are followed', async () => {
  const { people } = await watch('sweeping', { learn: true, to: 5 })
  expect(people[0]!.handsFound).toBeGreaterThan(0.8)
  expect(people[0]!.handOff[0]).toBeLessThan(0.4)
  expect(people[0]!.raiseMost).toBeLessThan(0.5)
})
