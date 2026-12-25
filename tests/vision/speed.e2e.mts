/** How long a picture takes in the home view, and what still works on a slow computer, with the real model and drawn people. */
import { expect, test } from 'vitest'
import { castBrowser } from './cast.mts'

const watch = castBrowser()

// Prints the times. Other programs slow everything down, so only what would make the worker give up the graphics chip fails.
test.each(['handsUp', 'fourUp'] as const)('%s with the real clock', async (name) => {
  const { log, took } = await watch(name, { learn: true, to: 4.6, clock: 'real' })
  expect(log.method).toBe('gpu')
  expect(took).toBeLessThan(70)
})
test('a round never leaves the graphics chip because it is slow', async () => {
  const { log, took } = await watch('handsUp', { learn: false, to: 5, modes: [[0, 2]], clock: 'verySlow' })
  expect(took).toBeGreaterThan(70)
  expect(log.method).toBe('gpu')
})
test('a slow computer looks closer less often: people still appear soon and can still start', async () => {
  const { log, people, took } = await watch('handsUpFar', { learn: true, to: 4.6, clock: 'slow' })
  expect(log.method).toBe('gpu')
  expect(took).toBeGreaterThan(25)
  for (const { shownAfter, fullAfter, ids } of people) {
    expect(shownAfter).toBeLessThan(0.34)
    expect(fullAfter).toBeLessThan(2.6)
    expect(ids).toBe(1)
  }
})
