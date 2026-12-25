/** The pages around a game: playing without a camera, sound, the second screen, a phone with a wrong link, and calm for those who ask for it. */
import { spawn } from 'node:child_process'
import { copyFile, mkdir, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { afterEach, expect, test } from 'vitest'
import { makeClip, visitScene } from '../tools/fake-camera.mts'
import { openApp, type OpenedApp } from './browser.mts'
import { enter } from './people.mts'
import { arrive, LAPTOP, listen, noteScreens, reportSound, says, seenScreens, shoot, stripShown } from './visit.mts'

const root = fileURLToPath(new URL('..', import.meta.url))
let app: OpenedApp | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

test('with the camera refused a whole game is played with the mouse, started by keyboard alone', async () => {
  app = await openApp({ built: true, camera: 'refused', viewport: LAPTOP, before: noteScreens })
  const { page } = app
  await says(page, 'The camera is blocked. Allow it next to the address of this page.')
  await shoot(page, 'mouse')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineWidth)).toBe('3px')
  await page.keyboard.press('Enter')
  await arrive(page, 'intro')
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Skip' }).click()
  await arrive(page, 'round')
  let done = false
  /** Swings the hand to the player's own side, over and over. */
  const play = (async () => {
    for (let k = 0; !done; k++) {
      const swing = Math.sin(k / 3)
      await page.mouse.move(500 - swing * 300, 500 + Math.cos(k / 7) * 240)
      await page.waitForTimeout(30)
      if (k === 200) await shoot(page, 'mouse-round')
      await page.getByRole('button', { name: 'Skip' }).click({ timeout: 1, force: true }).catch(() => {})
    }
  })()
  await arrive(page, 'strip', 170_000)
  done = true
  await play
  await stripShown(page)
  await page.waitForTimeout(1500)
  await shoot(page, 'mouse-strip')
  // Nobody can pose with a mouse.
  expect((await seenScreens(page)).map(({ name }) => name)).not.toContain('posing')
  await page.getByRole('button', { name: 'Play with the mouse' }).click({ timeout: 10_000 })
  await arrive(page, 'intro')
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
}, 200_000)

test('without a camera home offers the mouse and the booth only says what is wrong', async () => {
  app = await openApp({ camera: 'missing', viewport: LAPTOP })
  await says(app.page, 'No camera found. Connect a webcam.')
  await app.page.getByRole('button', { name: 'Play with the mouse' }).waitFor()
  await app.page.goto(`${app.url}#/booth`)
  await app.page.waitForSelector('main[data-route=booth]')
  await says(app.page, 'No camera found. Connect a webcam.')
  expect(await app.page.getByRole('button').count()).toBe(0)
  await shoot(app.page, 'booth-no-camera')
  expect(app.errors).toEqual([])
})

test('when the part that finds people cannot load, home says so and offers the mouse', async () => {
  app = await openApp({ route: '#/board', camera: 'people', viewport: LAPTOP })
  await app.context.route(/\.tflite/, (route) => route.abort())
  await app.page.goto(`${app.url}#/`)
  await says(app.page, 'The camera did not start. Trying again.')
  await app.page.getByRole('button', { name: 'Play with the mouse' }).click()
  await arrive(app.page, 'intro')
})

/** A port that is free now. */
const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => done(port))
    })
  })

test("the booth's own starter opens the game with sound and camera, without a click", async () => {
  // A copy, with a profile of its own: scores and settings of the booth on this computer stay as they are.
  const folder = `${root}generated/booth-${process.pid}`
  await mkdir(`${folder}/booth`, { recursive: true })
  await copyFile(`${root}booth/start.mjs`, `${folder}/booth/start.mjs`)
  const before = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  await build({ root, configFile: `${root}vite.config.mts`, logLevel: 'warn', build: { outDir: `${folder}/dist` } })
  process.env.NODE_ENV = before
  const { file } = await makeClip(visitScene())
  const port = await freePort()
  const starter = spawn(process.execPath, [`${folder}/booth/start.mjs`, '--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`], {
    env: { ...process.env, LOCALAPPDATA: `${folder}/profile` },
    stdio: 'pipe',
  })
  let said = ''
  for (const stream of [starter.stdout, starter.stderr]) stream.on('data', (text) => (said += text))
  const ended = new Promise((done) => starter.once('exit', done))
  try {
    await expect.poll(() => fetch(`http://127.0.0.1:${port}/json/version`).then((answer) => answer.ok, () => false), { timeout: 20_000, message: said }).toBe(true)
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    const context = browser.contexts()[0]!
    const page = context.pages()[0]!
    expect(page.url()).toBe('http://127.0.0.1:47810/#/booth')
    await context.addInitScript(reportSound)
    const heard = listen(page)
    const system = await browser.newBrowserCDPSession()
    expect((await system.send('SystemInfo.getInfo')).commandLine).toContain('--autoplay-policy=no-user-gesture-required')
    await page.reload()
    await expect.poll(() => heard.roundEnd, { timeout: 100_000 }).toBeDefined()
    console.log(heard)
    for (const screen of ['joining', 'round']) expect(heard[screen], screen).toBeGreaterThan(0.02)
    // Ends the browser as Alt+F4 does, and the starter with it.
    await system.send('Browser.close').catch(() => {})
    expect(await ended).toBe(0)
  } finally {
    starter.kill()
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
}, 150_000)

test('the running camera is enough for sound, also in a browser that waits for a click', async () => {
  app = await openApp({ route: '#/board', camera: await makeClip(visitScene()), before: reportSound, flags: ['--autoplay-policy=document-user-activation-required'] })
  const heard = listen(app.page)
  await app.page.goto('about:blank')
  await app.page.goto(`${app.url}#/booth`)
  await expect.poll(() => heard.intro, { timeout: 40_000 }).toBeDefined()
  expect(heard.joining).toBeGreaterThan(0.02)
})

test('a wrong or old link on a phone says so, and an empty second screen too', async () => {
  app = await openApp({ route: '#/strip/NOTASTRIP', viewport: { width: 390, height: 844 } })
  const { page, url } = app
  await page.getByRole('heading', { name: 'This link has no photo strip' }).waitFor()
  await shoot(page, 'phone-wrong-link')
  await page.goto(`${url}#/card/abc`)
  await page.getByRole('heading', { name: 'This link has no photo strip' }).waitFor()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`${url}#/board`)
  await page.getByRole('heading', { name: 'Open the booth first' }).waitFor()
  const booth = await app.context.newPage()
  await booth.goto(`${url}#/booth`)
  await page.getByRole('heading', { name: 'No scores yet today' }).waitFor()
  expect(app.errors).toEqual([])
})

test('with reduced motion nothing in the page moves by itself, and people are there at once', async () => {
  app = await openApp({ camera: 'people', reducedMotion: true })
  const { page } = app
  const moving = () => page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length)
  await says(page, 'Come closer')
  // An animation cut to a thousandth of a second still takes one picture.
  await page.waitForTimeout(100)
  expect(await moving()).toBe(0)
  // Until then a new browser may still say that it loads
  await page.waitForFunction(() => performance.now() > 15_000)
  await enter(page, 'left')
  await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent !== 'Come closer')
  expect(await page.textContent('[role=status]')).toBe('Raise a hand to play')
  await page.waitForTimeout(100)
  expect(await moving()).toBe(0)
  expect(app.errors).toEqual([])
})
