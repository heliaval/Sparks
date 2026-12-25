/** How well the outlines fit the simulated people, with the real model. The limits are a little below what was measured. */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { openApp, type OpenedApp } from '../../e2e/browser.mts'
import type { Trial } from './measure.mts'
import type { KeptWindow } from './page.mts'

let app: OpenedApp
beforeAll(async () => {
  app = await openApp({ route: '#/board' })
  await app.page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
})
afterAll(() => app.close())

async function run(name: string, trial: Trial) {
  const result = await app.page.evaluate((trial) => (window as unknown as KeptWindow).measure(trial), trial)
  console.log(name, JSON.stringify(result))
  return result
}
const playing = { from: 9.5, to: 17.5 }
/** Overlap, wrong cells and presence that every ordinary round must reach. */
function expectGood(result: Awaited<ReturnType<typeof run>>, overlap: number) {
  expect(result.method).not.toBe('room')
  expect(result.overlap[0]).toBeGreaterThan(overlap)
  expect(result.wrongOwner[1]).toBeLessThan(160)
  expect(result.presence.at(-1)!.slice(1)).toEqual([true, true])
  expect(result.presence.length).toBeLessThanOrEqual(3)
}

test('an empty room stays empty, also when someone small walks behind the players', async () => {
  const result = await run('walker', { learn: true, walker: true, from: 0, to: 17.5 })
  expect(result.falseCells).toBe(0)
  expectGood(result, 0.85)
})
test.each([
  ['navy and red', ['#24455f', '#8d2f3c'], 0.88],
  ['white and black', ['#f2f0ea', '#161616'], 0.88],
  ['skin and yellow', ['#c39a7c', '#d9c23a'], 0.88],
  ['near the wall and green', ['#7a776f', '#4d7a45'], 0.8],
] as [string, [string, string], number][])('shirts: %s', async (name, shirts, overlap) => {
  expectGood(await run(name, { learn: true, shirts, ...playing }), overlap)
})
test('without the empty room', async () => {
  expectGood(await run('no room', { ...playing }), 0.83)
})
test('15 pictures a second', async () => {
  expectGood(await run('15 a second', { learn: true, fps: 15, ...playing }), 0.88)
})
test.each([['dark', 0.83], ['lampOff', 0.85], ['exposure', 0.85]] as const)('light: %s', async (light, overlap) => {
  expectGood(await run(light, { learn: true, light, ...playing }), overlap)
})
test('a pushed camera: the room is learned again by itself', async () => {
  const { room } = await run('pushed', { learn: true, pushed: 1, from: 0, to: 7.5 })
  expect(room.map(([, state]) => state)).toEqual(['learned', 'changed', 'learned'])
})
test('without the model the empty room is enough', async () => {
  const limited = await openApp({ route: '#/board' })
  try {
    await limited.context.route(/\.tflite$/, (route) => route.abort())
    await limited.page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
    const result = await limited.page.evaluate((trial) => (window as unknown as KeptWindow).measure(trial), { noModel: true, learn: true, from: 6, to: 17.5 })
    console.log('no model', JSON.stringify(result))
    expect(result.method).toBe('room')
    expect(result.overlap[0]).toBeGreaterThan(0.88)
    expect(result.falseCells).toBe(0)
  } finally {
    await limited.close()
  }
})
