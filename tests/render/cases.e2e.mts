/** Single moments that once looked wrong, checked in the pixels of the real canvas. */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { openDrawing } from './open.mts'
import type { Tools } from './page.mts'

let drawing: Awaited<ReturnType<typeof openDrawing>>
beforeAll(async () => {
  drawing = await openDrawing()
})
afterAll(() => drawing?.close())
type Page = typeof globalThis & { tools: Tools }

test('a figure never blinks when its person is missing from the list for a moment', async () => {
  const lit = await drawing.page.evaluate(() => {
    const { tools } = window as unknown as Page
    return tools.once('round', tools.PLAYERS(0), 60, (frame, k) => (k >= 40 && k < 46 ? { ...frame, people: [] } : frame))
  })
  for (const now of lit.slice(30)) expect(now / lit[30]!).toBeGreaterThan(0.85)
})

test('nor on a slow computer, where a new figure takes long and the next one has to wait', async () => {
  const lit = await drawing.page.evaluate(() => {
    const { tools } = window as unknown as Page
    const { FigureArt } = tools
    const update = FigureArt.prototype.update
    const known = new WeakSet<object>()
    FigureArt.prototype.update = function (...all) {
      const from = performance.now()
      update.apply(this, all)
      if (known.has(this)) return
      known.add(this)
      let now = from
      while (now - from < 6) now = performance.now()
    }
    const lit = tools.once('round', tools.PLAYERS(0), 60, (frame, k) => (k >= 40 && k < 46 ? { ...frame, people: [] } : frame))
    FigureArt.prototype.update = update
    return lit
  })
  for (const now of lit.slice(30)) expect(now / lit[30]!).toBeGreaterThan(0.85)
})

test('the booth works out one figure per picture, however people move', async () => {
  const updates = await drawing.page.evaluate(() => {
    const { tools } = window as unknown as Page
    const { FigureArt } = tools
    const update = FigureArt.prototype.update
    const counts: number[] = []
    let count = 0
    FigureArt.prototype.update = function (...all) {
      count++
      // Longer than half the time for one picture, whatever this computer can do.
      const from = performance.now()
      update.apply(this, all)
      let now = from
      while (now - from < 1.2) now = performance.now()
    }
    tools.once('booth', tools.MOVING(0), 80, (frame) => {
      counts.push(count)
      count = 0
      return frame
    })
    FigureArt.prototype.update = update
    return counts.slice(20)
  })
  expect(Math.max(...updates)).toBe(1)
  // Nobody is left behind either: both figures are new for every picture of the camera.
  expect(updates.reduce((sum, n) => sum + n, 0)).toBeGreaterThanOrEqual(updates.length - 1)
})

test('the nearer player covers the other, on either side', async () => {
  const colors = await drawing.page.evaluate(() => {
    const { tools } = window as unknown as Page
    const both = tools.PLAYERS(0)
    return [[1.7, 1], [1, 1.7]].map(([left, right]) => {
      tools.once('round', [{ ...both[0]!, x: 500, s: 1.1 * left!, arms: tools.DOWN }, { ...both[1]!, x: 760, s: 1.1 * right!, arms: tools.DOWN }], 40, (frame) => ({
        ...frame,
        // The outlines are pushed together, as the camera would only show the front one whole.
        people: frame.people.map((person) => ({ ...person, outline: person.outline.map((v, i) => (i % 2 ? v : v + (person.side ? -70 : 70))) })),
      }))
      const { data } = document.querySelector('canvas')!.getContext('2d')!.getImageData(600, 480, 60, 200)
      let [white, blue] = [0, 0]
      for (let i = 0; i < data.length; i += 4) if (data[i + 2]! > 100) {
        if (data[i]! > 200) white++
        else blue++
      }
      return white > blue ? 'left' : 'right'
    })
  })
  expect(colors).toEqual(['left', 'right'])
})

test('somebody very near stands on the lower border of the booth', async () => {
  const lit = await drawing.page.evaluate(() => {
    const { tools } = window as unknown as Page
    tools.once('booth', [{ x: 640, y: 330, s: 2.3, arms: tools.DOWN }], 60)
    const { data } = document.querySelector('canvas')!.getContext('2d')!.getImageData(0, 708, 1280, 12)
    let sum = 0
    for (let i = 3; i < data.length; i += 4) sum += data[i]! > 128 ? 1 : 0
    return sum
  })
  expect(lit).toBeGreaterThan(300)
})
