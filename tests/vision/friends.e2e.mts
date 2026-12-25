/** Two friends side by side, with the real model and drawn people. */
import { expect, test } from 'vitest'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

test.each([
  ['friends', 0, 1.8],
  ['friendsOne', 1, 2.6],
] as const)('%s: only the one who raises gets a side', async (name, who, limit) => {
  const { log, people } = await watch(name, { learn: true, to: 4.8 })
  expect(people[who]!.fullAfter).not.toBeNull()
  expect(people[who]!.fullAfter).toBeLessThan(limit)
  expect(people[1 - who]!.side).toBeNull()
  expect(new Set(log.frames.flatMap((frame) => frame.people.map(({ id }) => id))).size).toBe(2)
})
test('friends who meet, stand close for two seconds and part keep who they are', async () => {
  const { log } = await watch('meeting', { learn: true, to: 6.6 })
  const who = (from: number, to: number) =>
    [0, 1].map((actor) => [...new Set(log.frames.filter(({ at }) => at > from && at < to).flatMap((frame) => frame.people.filter((person) => person.actor === actor).map(({ id }) => id)))])
  expect(who(6.1, 6.6)).toEqual(who(1.3, 1.8))
})
