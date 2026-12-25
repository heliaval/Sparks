/** Hats, hoods, hair, tall people and things put into the room later, with the real model and drawn people. */
import { expect, test } from 'vitest'
import type { CastName } from '../../tools/scene.mts'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

test.each([
  ['hatAndHood', 4.8],
  ['hairAndHat', 4.8],
  ['tall', 4.8],
  ['banner', 8],
] as [CastName, number][])('%s: the gesture works', async (name, to) => {
  const { people } = await watch(name, { learn: true, to })
  for (const { fullAfter } of people) {
    expect(fullAfter).not.toBeNull()
    expect(fullAfter).toBeLessThan(2.6)
  }
})
