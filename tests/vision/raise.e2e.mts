/** The hands-up gesture in every form that must work, with the real model and drawn people. */
import { expect, test } from 'vitest'
import type { CastName } from '../../tools/scene.mts'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

// Arms take 0.45 s to go up, so 1.05 s is the earliest for both and 1.65 s for one
test.each([
  ['handsUp', 1.6, 2.1],
  ['handsUpCups', 2.3, 1.9],
  ['handsUpFar', 1.7, 2.1],
  ['handsUpSeated', 1.8],
  ['handUpSeated', 2.3],
] as [CastName, ...number[]][])('%s', async (name, ...limits) => {
  const { people } = await watch(name, { learn: true, to: 4.6 })
  people.forEach(({ fullAfter, side, ids }, k) => {
    expect(fullAfter).not.toBeNull()
    expect(fullAfter).toBeLessThan(limits[k]!)
    expect(ids).toBe(1)
    if (people.length > 1) expect(side).toBe(k)
  })
})
test('from the home view into a round the players stay who and where they are', async () => {
  const { log } = await watch('handsUp', { learn: true, to: 4.9, modes: [[0, 'all'], [4.5, 2]] })
  const k = log.frames.findIndex(({ mode }) => mode === 2)
  const [before, after] = [log.frames[k - 1]!, log.frames[k]!]
  console.log('line moved at the change', after.people.map(({ moved }) => moved?.slice(0, 2).map((v) => +v.toFixed(1))))
  expect(after.present).toEqual([true, true])
  expect(after.people.map(({ id, side }) => [id, side]).sort()).toEqual(before.people.map(({ id, side }) => [id, side]).sort())
  for (const { moved } of after.people) expect(moved![0]).toBeLessThan(3)
})
