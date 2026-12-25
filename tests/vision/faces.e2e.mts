/** Reading faces from the running camera, with the real model and drawn faces. It shows that the parts work together, not how well real faces are read. */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { openApp, type OpenedApp } from '../../e2e/browser.mts'
import { FACES } from '../../src/render/faces.ts'
import type { KeptWindow } from './page.mts'

let app: OpenedApp
beforeAll(async () => {
  app = await openApp({ route: '#/board' })
  await app.page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
  await app.page.evaluate(() => (window as unknown as KeptWindow).beginFaces())
  await app.page.waitForFunction(() => {
    const { source, faces } = window as unknown as KeptWindow
    return source.latest().present.join() === 'true,true' && faces.info().ready
  })
})
afterAll(() => app.close())

/** Lets the two make faces for a second and counts what was read in the next one. */
const make = (left: string | null, right: string | null) =>
  app.page.evaluate(async (made) => {
    const kept = window as unknown as KeptWindow
    kept.made = made as KeptWindow['made']
    await new Promise((done) => setTimeout(done, 1000))
    const seen: Record<string, number>[] = [{}, {}]
    for (let k = 0; k < 20; k++) {
      await new Promise((done) => setTimeout(done, 50))
      kept.faces.latest().forEach((face, side) => {
        const name = JSON.stringify(face)
        seen[side]![name] = (seen[side]![name] ?? 0) + 1
      })
    }
    return { seen, took: kept.faces.info().took }
  }, [left, right])

test('nothing is read before start', async () => {
  const { seen } = await make('laugh', 'laugh')
  expect(seen).toEqual([{ null: 20 }, { null: 20 }])
})
test('each of the five faces is read, for the right person', async () => {
  await app.page.evaluate(() => (window as unknown as KeptWindow).faces.start())
  const names = Object.keys(FACES) as (keyof typeof FACES)[]
  for (const [k, name] of names.entries()) {
    const other = names[(k + 1) % names.length]!
    const { seen, took } = await make(name, other)
    console.log(name, other, seen, took)
    expect(seen[0]![JSON.stringify(FACES[name])] ?? 0).toBeGreaterThan(17)
    expect(seen[1]![JSON.stringify(FACES[other])] ?? 0).toBeGreaterThan(17)
  }
})
test('only the names of the two faces leave the worker', async () => {
  const { faces, ready } = await app.page.evaluate(() => (window as unknown as KeptWindow).heard)
  expect({ faces, ready }).toEqual({ faces: ['faces', 'took', 'type'], ready: ['type'] })
})
test('after stop nothing is read, and start goes on with the same model', async () => {
  const { page } = app
  await page.evaluate(() => (window as unknown as KeptWindow).faces.stop())
  expect((await make('smile', 'smile')).seen).toEqual([{ null: 20 }, { null: 20 }])
  await page.evaluate(() => (window as unknown as KeptWindow).faces.start())
  expect((await make('smile', 'smile')).seen[0]![JSON.stringify(FACES.smile)]).toBeGreaterThan(17)
})
test('no camera, no faces', async () => {
  await app.page.evaluate(() => (window as unknown as KeptWindow).source.stop())
  expect((await make('smile', 'smile')).seen).toEqual([{ null: 20 }, { null: 20 }])
  expect(app.outside).toEqual([])
})
