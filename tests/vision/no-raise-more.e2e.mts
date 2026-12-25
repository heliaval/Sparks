/** The rest of what looks a little like hands up and must not start a game, with the real model and drawn people. */
import { expect, test } from 'vitest'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

test.each(['child', 'handsUpWalking', 'cheering'] as const)('%s', async (name) => {
  const { log } = await watch(name, { learn: true, to: 5 })
  const raised = log.frames.flatMap((frame) => frame.people.map(({ raise }) => raise))
  expect(raised.length).toBeGreaterThan(50)
  expect(Math.max(...raised)).toBeLessThan(0.9)
})
