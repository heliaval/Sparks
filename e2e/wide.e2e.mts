/** Windows wider than 16:9: the game reaches both sides, the page's own words stay in place, and the mouse hits where the pointer is. */
import { afterEach, expect, test } from 'vitest'
import { openApp, type OpenedApp } from './browser.mts'
import { arrive, shoot } from './visit.mts'

let app: OpenedApp | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

test.each([[1280, 720], [1536, 730], [1536, 691], [1280, 800]])('at %i by %i the hand of the mouse player is under the pointer and the openings stand at the sides', async (width, height) => {
  app = await openApp({ camera: 'missing', viewport: { width, height } })
  const { page } = app
  await page.getByRole('button', { name: 'Play with the mouse' }).click()
  await arrive(page, 'intro')
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Skip' }).click()
  await arrive(page, 'round')
  const scale = Math.min(width / 1280, height / 720)
  /** Share of lit pixels in a part of the window. */
  const lit = (left: number, top: number, wide: number, high: number) =>
    page.evaluate(
      ([left, top, wide, high]) => {
        const canvas = document.querySelector('canvas')!
        const { data } = canvas.getContext('2d')!.getImageData(left!, top!, wide!, high!)
        let count = 0
        for (let i = 3; i < data.length; i += 4) if (data[i]! > 100) count++
        return count / (data.length / 4)
      },
      [left, top, wide, high].map(Math.round),
    )
  const y = height - 720 * scale + 330 * scale
  for (const x of [0.42, 0.12]) {
    await page.mouse.move(width * x, y)
    await page.waitForTimeout(900)
    const r = 30 * scale
    expect(await lit(width * x - r, y - r, 2 * r, 2 * r), `hand at ${x}`).toBeGreaterThan(0.15)
  }
  const middle = height - 720 * scale + 430 * scale
  expect(await lit(13 * scale, middle - 20, 4 * scale, 40)).toBeGreaterThan(0.9)
  expect(await lit(width - 17 * scale, middle - 20, 4 * scale, 40)).toBeGreaterThan(0.9)
  await shoot(page, `mouse-${width}x${height}`)
  expect(app.errors).toEqual([])
})
