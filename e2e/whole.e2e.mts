/** The finished build, played from Home to Home with a simulated camera. Pictures go to generated/joined. */
import jsQR from 'jsqr'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, expect, test } from 'vitest'
import type { BoardState } from '../src/contracts'
import { makeClip, visitScene } from '../tools/fake-camera.mts'
import { openApp, type OpenedApp } from './browser.mts'
import { enter, leave, raiseHand } from './people.mts'
import { arrive, asked, LAPTOP, noteScreens, playUntil, says, seenScreens, shoot, stripShown } from './visit.mts'

const PUBLIC_URL = 'https://sparks.example/'
let app: OpenedApp | undefined

beforeAll(() => {
  process.env.VITE_PUBLIC_URL = PUBLIC_URL
})
afterEach(async () => {
  await app?.close()
  app = undefined
})

/** What the game window last told the second screen, asked for the way a new second screen asks. */
const boardState = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<BoardState>((done) => {
        const channel = new BroadcastChannel('sparks:board')
        channel.onmessage = ({ data }) => {
          if (data.type !== 'state') return
          channel.close()
          done(data.state)
        }
        channel.postMessage({ type: 'hello' })
      }),
  )

/** Reads the code from a picture of the screen, as a phone would. */
async function scan(page: Page): Promise<string | undefined> {
  const picture = (await page.getByRole('img', { name: 'Code for the photo strip' }).screenshot()).toString('base64')
  const { data, width, height } = await page.evaluate(async (picture) => {
    const image = new Image()
    image.src = `data:image/png;base64,${picture}`
    await image.decode()
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    return { data: [...context.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height }
  }, picture)
  return jsQR(new Uint8ClampedArray(data), width, height)?.data
}

test('two people play a whole game at the booth, take the strip to a phone and walk away', async () => {
  app = await openApp({ built: true, route: '#/booth', camera: 'people', viewport: LAPTOP, before: noteScreens })
  const { page, context, url } = app
  await says(page, 'Come closer')
  await page.waitForTimeout(1500)
  await shoot(page, 'home-eye')
  // A new browser stands still a few times while it prepares the models, and the light would be over before its picture
  await page.waitForFunction(() => performance.now() > 12_000)
  for (const who of ['left', 'right', 'backLeft', 'backRight'] as const) await enter(page, who)
  await says(page, 'loading...')
  await page.waitForTimeout(1300)
  await shoot(page, 'home-light')
  await asked(page)
  await page.waitForTimeout(300)
  await shoot(page, 'home')
  await raiseHand(page, 'left', async () => {
    await page.waitForTimeout(1000)
    await shoot(page, 'home-raising')
    await arrive(page, 'joining')
  })
  await page.waitForTimeout(500)
  await shoot(page, 'joining')
  await raiseHand(page, 'right', () => says(page, 'Get ready'))

  const count: Record<string, number> = {}
  await playUntil(page, 'strip', ['left', 'right'], async (screen) => {
    const nth = (count[screen] = (count[screen] ?? 0) + 1)
    // The first opening is long enough for a picture before it is skipped.
    const late = { intro: nth === 1 ? 4000 : 500, round: 6000, roundEnd: 900, posing: 2200 }[screen as string]
    if (!late) return
    if (screen === 'round') return void setTimeout(() => void shoot(page, `round-${nth}`).catch(() => {}), late)
    await page.waitForTimeout(late)
    await shoot(page, `${screen}-${nth}`)
  })

  await stripShown(page)
  await page.waitForTimeout(3000)
  await shoot(page, 'strip')
  expect(await page.locator('li', { hasText: 'You' }).count()).toBe(2)
  const link = await scan(page)
  expect(link).toMatch(/^https:\/\/sparks\.example\/#\/strip\/[0-9A-Z]{50,500}$/)

  // The second screen opens only now, and knows everything. In a window of its own, since a tab would cover the game.
  const [board] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => void open('#/board', 'late', 'popup,width=1280,height=720'))])
  await stripShown(board)
  await board.waitForTimeout(500)
  await shoot(board, 'board')
  const { entries, offer } = await boardState(board)
  expect(entries.map(({ number }) => number).sort()).toEqual([1, 2])
  expect(offer!.url).toBe(link)
  expect(offer!.strip.frames).toHaveLength(4)
  expect(offer!.strip.frames.map(({ close, figures }) => [close, figures.length])).toEqual([[false, 2], [false, 2], [true, 2], [true, 2]])

  const phoneContext = await context.browser()!.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const phone = await phoneContext.newPage()
  const asks: string[] = []
  phone.on('request', (request) => asks.push(request.url()))
  await phone.goto(url + link!.slice(PUBLIC_URL.length))
  await stripShown(phone)
  await phone.waitForTimeout(500)
  await shoot(phone, 'phone')
  // The share sheet itself belongs to the phone, so a stand-in takes the file.
  await phone.evaluate(() => {
    navigator.share = async (data) => void Object.assign(window, { shared: data!.files![0]!.name })
  })
  await phone.getByRole('button', { name: 'Save strip' }).tap()
  const shared = await phone.waitForFunction(() => (window as unknown as { shared?: string }).shared)
  expect(await shared.jsonValue()).toBe('sparks.png')
  // Neither the camera part nor the ten megabytes that read faces are fetched for one page.
  await phone.waitForTimeout(1000)
  expect(asks.filter((address) => /wasm|tflite|binarypb|worker|sw\.js|data$/.test(address))).toEqual([])
  await phoneContext.close()

  await says(page, 'Raise a hand to play')
  await shoot(page, 'strip-asks')
  for (const who of ['left', 'right', 'backLeft', 'backRight'] as const) await leave(page, who)
  await arrive(page, 'home', 8000)
  await says(page, 'Come closer')
  await page.waitForTimeout(1500)
  await shoot(page, 'home-eye-scores')
  expect(await page.locator('li').allTextContents()).toHaveLength(2)

  const names = (await seenScreens(page)).map(({ name }) => name)
  expect(names.slice(0, 4)).toEqual(['home', 'joining', 'intro', 'round'])
  expect(names.slice(-4)).toEqual(['roundEnd', 'posing', 'strip', 'home'])
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
}, 220_000)

test('without a network one person plays the computer to the strip, and a raised hand starts the next game', async () => {
  app = await openApp({ built: true, camera: await makeClip(visitScene({ alone: true })), viewport: LAPTOP, before: noteScreens })
  await app.page.waitForFunction(() => navigator.serviceWorker.controller, undefined, { timeout: 20_000 })
  await app.page.close()
  await app.unplug()
  const page = (app.page = await app.context.newPage())
  await page.goto(app.url)
  await arrive(page, 'joining', 40_000)
  await page.waitForTimeout(1500)
  await shoot(page, 'alone-joining')
  await arrive(page, 'intro')
  await page.waitForTimeout(1500)
  await shoot(page, 'alone-intro')
  await arrive(page, 'round')
  await page.waitForTimeout(5000)
  await shoot(page, 'alone-round')
  await arrive(page, 'posing', 150_000)
  await page.waitForTimeout(2000)
  await shoot(page, 'alone-posing')
  await arrive(page, 'strip')
  await stripShown(page)
  await page.waitForTimeout(2500)
  await shoot(page, 'alone-strip')
  // The computer gets no number and no row.
  expect(await page.locator('li').count()).toBe(1)
  expect(await scan(page)).toMatch(/#\/strip\//)
  await arrive(page, 'joining', 30_000)
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
}, 240_000)
