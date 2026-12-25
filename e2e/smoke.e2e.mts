import { afterEach, expect, test } from 'vitest'
import { NAME } from '../src/name.ts'
import { makeClip } from '../tools/fake-camera.mts'
import { openApp, type OpenedApp } from './browser.mts'

let app: OpenedApp | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

/** Opens the camera and reads pictures at the given moments: size, average brightness, and how much changed since the first. */
const readCamera = (app: OpenedApp, moments: number[]) =>
  app.page.evaluate(async (moments) => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    const video = Object.assign(document.createElement('video'), { srcObject: stream, muted: true })
    await video.play()
    const { videoWidth: width, videoHeight: height } = video
    const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
    const started = performance.now()
    let first: Uint8ClampedArray | undefined
    const pictures = []
    for (const moment of moments) {
      await new Promise((done) => setTimeout(done, moment * 1000 - (performance.now() - started)))
      context.drawImage(video, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      first ??= data
      let sum = 0
      let changed = 0
      for (let i = 0; i < data.length; i += 4) {
        sum += data[i + 1]!
        if (Math.abs(data[i + 1]! - first[i + 1]!) > 40) changed++
      }
      pictures.push({ width, height, brightness: sum / (width * height), changed: changed / (width * height) })
    }
    for (const track of stream.getTracks()) track.stop()
    return pictures
  }, moments)

const cameraError = (app: OpenedApp) =>
  app.page.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ video: true }).then(
      () => 'opened',
      (error: DOMException) => error.name,
    ),
  )

test('the page opens with its own fonts and reads the simulated camera', async () => {
  const clip = await makeClip({ empty: 2, play: 4 })
  app = await openApp({ camera: clip })
  expect(await app.page.title()).toBe(NAME)
  expect(await app.page.locator('h1').getByLabel(NAME).count()).toBe(1)
  const fonts = await app.page.evaluate(async () => {
    await document.fonts.load('700 72px Satoshi')
    await document.fonts.load('700 72px "Inconsolata Variable"')
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''))
  })
  expect(fonts).toEqual(expect.arrayContaining(['Satoshi', 'Inconsolata Variable']))

  const [empty, stillEmpty, playing] = await readCamera(app, [0, 1, clip.times.arrived + 0.5])
  expect(empty).toMatchObject({ width: 640, height: 360 })
  expect(empty!.brightness).toBeGreaterThan(60)
  expect(stillEmpty!.changed).toBeLessThan(0.01)
  expect(playing!.changed).toBeGreaterThan(0.1)
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
})

test('a finished build works from its own folder', async () => {
  app = await openApp({ built: true, route: '#/board' })
  expect(await app.page.getAttribute('main', 'data-route')).toBe('board')
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
})

test('a refused and a missing camera can be simulated', async () => {
  app = await openApp({ camera: 'refused' })
  expect(await cameraError(app)).toBe('NotAllowedError')
  await app.close()
  app = await openApp({ camera: 'missing' })
  expect(await cameraError(app)).toBe('NotFoundError')
})
