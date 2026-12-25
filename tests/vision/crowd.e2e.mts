/** People behind, beside and around the one who plays, with the real model and drawn people. */
import { expect, test } from 'vitest'
import type { CastName } from '../../tools/scene.mts'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

// Arms take 0.45 s to go up, so 1.05 s is the earliest for both and 1.65 s for one
test.each([
  ['steppingUp', 4, 2.6, 6],
  ['crowdBehind', 0, 2, 4.6],
  ['crowdBehindOne', 0, 2.6, 4.8],
] as [CastName, number, number, number][])('%s: only the one who raises gets a side', async (name, who, limit, to) => {
  const { log, people } = await watch(name, { learn: true, to })
  expect(people[who]!.fullAfter).not.toBeNull()
  expect(people[who]!.fullAfter).toBeLessThan(limit)
  const chosen = new Set(log.frames.flatMap((frame) => frame.people.filter(({ side }) => side !== null).map(({ id }) => id)))
  expect(chosen.size).toBe(1)
})
