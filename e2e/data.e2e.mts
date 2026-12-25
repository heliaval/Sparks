import { readFile } from 'node:fs/promises'
import jsQR from 'jsqr'
import { afterEach, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { BoardLink } from '../src/contracts'
import { openApp, type OpenedApp } from './browser.mts'

let app: OpenedApp | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

declare global {
  interface Window {
    data: typeof import('../src/data/index')
    render: typeof import('../src/render/index')
    fixture: typeof import('../src/data/strip.fixture')
  }
}

/** Puts the modules under test on the page. As text, because the test runner rewrites imports in functions. */
const load = (page: Page) =>
  page.evaluate(`Promise.all([import('/src/data/index.ts'), import('/src/render/index.ts'), import('/src/data/strip.fixture.ts')]).then(([data, render, fixture]) => { Object.assign(window, { data, render, fixture }) })`)

test('a code drawn by the page is read back, and the strip in it looks like the one on the laptop', async () => {
  app = await openApp({})
  await load(app.page)
  const pixels = await app.page.evaluate(() => {
    const { encodeStrip, qrCode } = window.data
    const code = qrCode(`https://sparkcatchers.github.io/spark-catchers/#/strip/${encodeStrip(window.fixture.STRIPS.two)}`)
    // The size design/layout gives a code: 296 pixels with its light border.
    const canvas = new OffscreenCanvas(344, 344)
    const context = canvas.getContext('2d')!
    context.fillRect(0, 0, 344, 344)
    context.translate(24, 24)
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 296, 296)
    context.scale(296 / (code.length + 8), 296 / (code.length + 8))
    context.fillStyle = '#000'
    const path = new Path2D()
    code.forEach((row, y) => row.forEach((dark, x) => dark && path.rect(x + 4, y + 4, 1, 1)))
    context.fill(path)
    return [...context.getImageData(0, 0, 344, 344).data]
  })
  const link = jsQR(new Uint8ClampedArray(pixels), 344, 344)!.data
  expect(link).toMatch(/^https:\/\/sparkcatchers\.github\.io\/spark-catchers\/#\/strip\/[0-9A-Z]+$/)
  const different = await app.page.evaluate(async (text) => {
    // As large as on a phone. Averaged over 6 by 6 pixels, since single characters say nothing.
    const small = async (strip: Parameters<typeof window.render.drawStrip>[1]) => {
      const canvas = document.createElement('canvas')
      await window.render.drawStrip(canvas, strip, 504)
      const [width, height] = [84, Math.round(canvas.height / 6)]
      const context = new OffscreenCanvas(width, height).getContext('2d')!
      context.imageSmoothingQuality = 'high'
      context.drawImage(canvas, 0, 0, width, height)
      return context.getImageData(0, 0, width, height).data
    }
    const [a, b] = [await small(window.fixture.STRIPS.two), await small(window.data.decodeStrip(text)!)]
    let sum = 0
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!)
    return sum / a.length / 255
  }, link.split('/strip/')[1]!)
  console.log(`average difference ${(different * 100).toFixed(2)}%`)
  expect(different).toBeLessThan(0.04)
  expect(app.errors).toEqual([])
})

test('the picture is a full size PNG and is downloaded or shared', async () => {
  app = await openApp({ viewport: { width: 390, height: 844 } })
  const { page } = app
  await load(page)
  const run = (touch: boolean, share: 'works' | 'cancelled' | 'refused') =>
    page.evaluate(
      async ({ touch, share }) => {
        const shared: string[] = []
        const real = window.matchMedia
        window.matchMedia = () => ({ matches: touch }) as MediaQueryList
        navigator.canShare = () => true
        navigator.share = async ({ files } = {}) => {
          if (share !== 'works') throw new DOMException('', share === 'cancelled' ? 'AbortError' : 'NotAllowedError')
          shared.push(files![0]!.name)
        }
        const answer = await window.data.savePicture(await window.render.createStripPicture(window.fixture.STRIPS.two))
        window.matchMedia = real
        return { answer, shared }
      },
      { touch, share },
    )
  const [download, saved] = await Promise.all([page.waitForEvent('download'), run(false, 'works')])
  expect(saved).toEqual({ answer: 'downloaded', shared: [] })
  expect(download.suggestedFilename()).toBe('sparks.png')
  const png = await readFile(await download.path())
  expect([png.toString('latin1', 1, 4), png.readUInt32BE(16)]).toEqual(['PNG', 1080])
  expect(await run(true, 'works')).toEqual({ answer: 'shared', shared: ['sparks.png'] })
  expect(await run(true, 'cancelled')).toEqual({ answer: 'cancelled', shared: [] })
  expect((await Promise.all([page.waitForEvent('download'), run(true, 'refused')]))[1].answer).toBe('downloaded')
  expect(app.errors).toEqual([])
})

test('two real windows share the board and the scores, also across reloads', async () => {
  app = await openApp({ route: '#/booth' })
  const game = app.page
  const board = await app.context.newPage()
  await board.goto(`${app.url}#/board`)
  const play = (id: string, score: number) =>
    game.evaluate(
      ({ id, score }) => {
        const { createBoardLink, createLeaderboard, savedStrip } = window.data
        const board = createLeaderboard()
        const places = board.add({ id, numbers: [board.takeNumber(), null], best: [score, 3], wins: [2, 0], winner: 0, players: ['person', 'computer'], endedAt: Date.now() })
        const holder = window as { link?: BoardLink }
        holder.link ??= createBoardLink()
        holder.link.publish({ entries: board.top(5), offer: savedStrip() })
        return places
      },
      { id, score },
    )
  const watch = async () => {
    await load(board)
    await board.evaluate(() => {
      const seen: number[][] = []
      Object.assign(window, { seen })
      window.data.createBoardLink().watch((state) => seen.push(state.entries.map((entry) => entry.score)))
    })
  }
  const shows = (scores: number[]) =>
    board.waitForFunction((wanted) => JSON.stringify((window as unknown as { seen: number[][] }).seen.at(-1)) === wanted, JSON.stringify(scores))

  await load(game)
  expect(await play('a', 5)).toEqual([1, null])
  await watch()
  await shows([5])
  await game.reload()
  await load(game)
  expect(await play('b', 9)).toEqual([1, null])
  await shows([9, 5])
  await board.reload()
  await watch()
  await shows([9, 5])
  expect(app.errors).toEqual([])
})
