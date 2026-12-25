/** Four people who all raise their hands, and a row of six right behind the one who plays, with the real model and drawn people. */
import { expect, test } from 'vitest'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

test('four people raise their hands at once: each is seen doing it, two get a side', async () => {
  const { log, people } = await watch('fourUp', { learn: true, to: 4.6 })
  for (const { fullAfter } of people) expect(fullAfter).not.toBeNull()
  expect(log.frames.at(-1)!.present).toEqual([true, true])
})
test('a row of six right behind: nobody else gets the turn', async () => {
  const { log, people } = await watch('rowBehind', { learn: true, to: 4.8 })
  expect(people[0]!.ids).toBe(1)
  const chosen = log.frames.flatMap((frame) => frame.people.filter(({ side }) => side !== null))
  for (const { size } of chosen) expect(size).toBeGreaterThan(0.8)
})
