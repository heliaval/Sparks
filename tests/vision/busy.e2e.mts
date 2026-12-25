/** A hall that was never empty: the same gestures and false alarms without a learned room, with the real model and drawn people. */
import { expect, test } from 'vitest'
import type { CastName } from '../../tools/scene.mts'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

// Not in here: handUpSeated. A poster right behind the forearm is taken for a part of it, and without the empty room nothing corrects that.
test.each(['handsUp', 'handsUpCups', 'handsUpFar'] as CastName[])('%s', async (name) => {
  const { people } = await watch(name, { learn: false, to: 4.8 })
  for (const { fullAfter } of people) expect(fullAfter).toBeLessThan(2.6)
})
test.each(['waving', 'wavingBoth', 'phones'] as CastName[])('%s', async (name) => {
  const { log } = await watch(name, { learn: false, to: 5 })
  expect(Math.max(...log.frames.flatMap((frame) => frame.people.map(({ raise }) => raise)))).toBeLessThan(0.9)
})
