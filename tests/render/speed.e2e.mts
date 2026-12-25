/** Script time per picture at 1920 by 1080, in headless Chrome on this computer. */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { openDrawing } from './open.mts'
import type { Tools } from './page.mts'

let drawing: Awaited<ReturnType<typeof openDrawing>>
beforeAll(async () => {
  drawing = await openDrawing({ width: 1920, height: 1080 })
})
afterAll(() => drawing?.close())

const rank = (values: number[], share: number) => values.sort((a, b) => a - b)[Math.floor((values.length - 1) * share)]!

test.each([
  ['home', 9, 6],
  ['round', 5, 6],
  ['masks', 3, 6],
  ['intro2', 5, 6],
  ['booth', 4, 6],
  // The booth with people who do not hold still. No rules run then, so it may use the 8 ms the plan gives a whole picture.
  ['moving', 6, 8],
])('%s takes at most its share of script time, for 95 of 100 pictures', async (name, seconds, most) => {
  const { script, between } = await drawing.page.evaluate(([name, seconds]) => (window as unknown as { tools: Tools }).tools.measure(name as string, seconds as number), [name, seconds] as const)
  // The browser is still compiling during the first second. It is shown, not judged.
  const start = rank(script.splice(0, 60), 1)
  const row = { name, pictures: script.length, middle: rank(script, 0.5), p95: rank(script, 0.95), worst: rank(script, 1), start, apart: rank(between, 0.5), apart95: rank(between, 0.95) }
  process.stdout.write(JSON.stringify(row, (_, v: unknown) => (typeof v === 'number' ? +v.toFixed(2) : v)) + '\n')
  expect(row.p95).toBeLessThan(most)
  expect(drawing.errors).toEqual([])
})
