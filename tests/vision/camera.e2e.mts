/** The camera source in a real browser with the simulated camera: a whole visit, then everything that can go wrong with a camera. */
import { rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { afterEach, expect, test } from 'vitest'
import { openApp, type OpenedApp, type OpenOptions } from '../../e2e/browser.mts'
import { CHROME, castScene, makeClip } from '../../tools/fake-camera.mts'
import type { KeptWindow } from './page.mts'

const root = fileURLToPath(new URL('../..', import.meta.url))
/** A page of the app that does not use the camera itself. */
const QUIET = '#/board'
let app: OpenedApp | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

/** Opens the app and starts a camera source that keeps a log. */
async function begin(options: OpenOptions, players: 1 | 2 | 'all' = 2) {
  app = await openApp({ route: QUIET, ...options })
  await app.page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
  await app.page.evaluate((players) => (window as unknown as KeptWindow).begin(players), players)
  return app.page
}
type Page = OpenedApp['page']
const status = (page: Page, wanted: string, timeout = 30_000) =>
  page.waitForFunction((wanted) => (window as unknown as KeptWindow).source.latest().status === wanted, wanted, { timeout })
const log = (page: Page) => page.evaluate(() => (window as unknown as KeptWindow).log)

test('a whole visit: learn the room, two players come, one leaves', async () => {
  const clip = await makeClip({ empty: 14, play: 8, leaver: 'left' })
  const page = await begin({ camera: clip })
  await status(page, 'ready')
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.learnRoom())).toBe('learned')
  const main = await page.evaluate(() => ((window as unknown as KeptWindow).main = []))
  expect(main).toEqual([])
  await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().present.join() === 'true,true', null, { timeout: 30_000 })
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.learnRoom())).toBe('occupied')
  await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().present.join() === 'false,true', null, { timeout: 15_000 })
  const frames = await log(page)
  const ready = frames.filter((frame) => frame.status === 'ready')
  const nobody = ready.filter((frame) => !frame.present[0] && !frame.present[1])
  expect(Math.max(...nobody.slice(0, 60).map((frame) => frame.cells[0] + frame.cells[1]))).toBeLessThan(20)
  expect(ready.at(-1)!.room).toBe('learned')
  const both = ready.filter((frame) => frame.present[0] && frame.present[1])
  const sorted = (list: number[]) => list.sort((a, b) => a - b)
  const middle = (list: number[], share = 0.5) => sorted(list)[Math.floor(list.length * share)]!
  const info = await page.evaluate(() => (window as unknown as KeptWindow).source.info())
  const times = await page.evaluate(() => (window as unknown as KeptWindow).main)
  const report = {
    method: info.method,
    fps: Math.round((both.length - 1) / ((both.at(-1)!.time - both[0]!.time) / 1000)),
    delay: [middle(both.map((frame) => frame.delay)), middle(both.map((frame) => frame.delay), 0.95)].map(Math.round),
    mainPerPicture: +((times.reduce((a, b) => a + b, 0) / ready.length).toFixed(2)),
    mainWorst: +middle(times, 0.99).toFixed(2),
  }
  console.log(report)
  expect(report.fps).toBeGreaterThan(20)
  expect(report.mainPerPicture).toBeLessThan(4)
  // Going away and coming back once each: presence does not flicker
  const turns = ready.filter((frame, k) => k > 0 && frame.present.join() !== ready[k - 1]!.present.join()).length
  expect(turns).toBeLessThanOrEqual(3)
  expect(app!.outside).toEqual([])
})

test('the home view shows passersby from the camera and learns the empty room by itself', async () => {
  const clip = await makeClip({ ...castScene('handsUp'), empty: 4 })
  const page = await begin({ camera: clip }, 'all')
  // The clip repeats, so a slow start only means waiting for the next time around
  await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().people.some((person) => person.side !== null), null, { timeout: 40_000 })
  const seen = await page.evaluate(() => {
    const { source, main } = window as unknown as KeptWindow
    const { people, present, masks } = source.latest()
    return { present, sides: people.map(({ side }) => side), points: people.map(({ outline }) => outline.length), cells: masks.map((mask) => mask.some((v) => v > 127)), main: main.length }
  })
  expect(seen.points.every((count) => count === 384)).toBe(true)
  for (const side of [0, 1]) expect(seen.present[side]).toBe(seen.sides.includes(side as 0 | 1))
  await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().room === 'learned', null, { timeout: 30_000 })
  // Not even a picture of the empty room leaves the worker
  expect(await page.evaluate(() => (window as unknown as KeptWindow).heard)).toEqual({
    learned: ['result', 'type'],
    result: ['heads', 'masks', 'method', 'people', 'present', 'room', 'time', 'took', 'type', 'usable'],
  })
  const { delays, mainPerPicture } = await page.evaluate(() => {
    const { log, main } = window as unknown as KeptWindow
    const frames = log.filter(({ people }) => people > 0)
    return { delays: frames.map(({ delay }) => delay).sort((a, b) => a - b), mainPerPicture: main.reduce((a, b) => a + b, 0) / log.length }
  })
  console.log({ homeDelay: [0.5, 0.95].map((share) => Math.round(delays[Math.floor(delays.length * share)]!)), mainPerPicture: +mainPerPicture.toFixed(2) })
  // Nobody from before is left after the camera is closed
  expect(await page.evaluate(() => { const { source } = window as unknown as KeptWindow; source.stop(); return source.latest().people.length })).toBe(0)
})

test('one player at a desk is brought to the left half', async () => {
  const clip = await makeClip({ people: 1, place: 'middle', seated: true, empty: 1, play: 14 })
  const page = await begin({ camera: clip }, 1)
  await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().present[0], null, { timeout: 40_000 })
  await page.waitForTimeout(3000)
  const center = await page.evaluate(() => {
    const [mask, other] = (window as unknown as KeptWindow).source.latest().masks
    let [sum, count] = [0, 0]
    // The torso: rows near the bottom
    for (let i = 75 * 160; i < 90 * 160; i++) if (mask[i]! > 127) [sum, count] = [sum + (i % 160) * 8, count + 1]
    return { x: sum / count, other: other.some((v) => v > 0) }
  })
  expect(center.x).toBeGreaterThan(250)
  expect(center.x).toBeLessThan(410)
  expect(center.other).toBe(false)
})

test('refused and missing cameras are named', async () => {
  let page = await begin({ camera: 'refused' })
  await status(page, 'refused')
  await app!.close()
  page = await begin({ camera: 'missing' })
  await status(page, 'missing')
})

test('a camera that never starts is named, and still counts when it comes late', async () => {
  const clip = await makeClip({ empty: 2, play: 14 })
  const page = await begin({ camera: clip })
  await status(page, 'ready')
  await page.evaluate(() => {
    const page = window as unknown as KeptWindow & { late: () => void }
    page.camera = () => new Promise((_, refuse) => (page.late = () => refuse(new DOMException('', 'NotReadableError'))))
    for (const track of page.streams.at(-1)!.getTracks()) track.dispatchEvent(new Event('ended'))
  })
  await status(page, 'silent', 12_000)
  await page.evaluate(() => {
    const page = window as unknown as KeptWindow & { late: () => void }
    page.camera = null
    page.late()
  })
  await status(page, 'ready', 8000)
})

test('comes back by itself after every problem, without another start', async () => {
  const clip = await makeClip({ empty: 2, play: 14 })
  const page = await begin({ camera: clip })
  await status(page, 'ready')
  const broken = (name: string) =>
    page.evaluate((name) => {
      const page = window as unknown as KeptWindow
      page.camera = () => Promise.reject(new DOMException('', name))
      for (const track of page.streams.at(-1)!.getTracks()) track.dispatchEvent(new Event('ended'))
    }, name)
  const repair = () =>
    page.evaluate(() => {
      ;(window as unknown as KeptWindow).camera = null
    })

  // Pulled out, still out after the next try, then plugged in again
  await broken('NotFoundError')
  await status(page, 'unplugged')
  await page.waitForTimeout(3000)
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.latest())).toMatchObject({ status: 'unplugged', present: [false, false] })
  await repair()
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await status(page, 'ready', 2000)

  // Taken by another program, then free again
  await broken('NotReadableError')
  await status(page, 'busy', 5000)
  await repair()
  await status(page, 'ready', 5000)

  // Connected but silent
  await page.evaluate(() => {
    const page = window as unknown as KeptWindow
    page.camera = async () => document.createElement('canvas').captureStream(0)
    for (const track of page.streams.at(-1)!.getTracks()) track.dispatchEvent(new Event('ended'))
  })
  await status(page, 'stalled', 12_000)
  await repair()
  await status(page, 'ready', 10_000)
})

/** The worker no longer hears of new pictures, as if it was stuck. A new worker does. */
const jam = (page: Page) =>
  page.evaluate(() => {
    const send = Worker.prototype.postMessage as (this: Worker, message: unknown, transfer: Transferable[]) => void
    const stuck = new Set<Worker>()
    Worker.prototype.postMessage = function (this: Worker, message: unknown, transfer: unknown) {
      if (!stuck.size) stuck.add(this)
      if (!stuck.has(this)) send.call(this, message, transfer as Transferable[])
    }
  })

test('a slow computer looks at every second picture, and at all of them again when it can', async () => {
  const page = await begin({ camera: await makeClip({ empty: 2, play: 14 }) })
  await status(page, 'ready')
  const perSecond = (on: boolean) =>
    page.evaluate(async (on) => {
      const { source, log } = window as unknown as KeptWindow
      source.slowDown!(on)
      await new Promise((done) => setTimeout(done, 500))
      const [from, before] = [performance.now(), log.length]
      await new Promise((done) => setTimeout(done, 4000))
      return ((log.length - before) * 1000) / (performance.now() - from)
    }, on)
  const [all, half, again] = [await perSecond(false), await perSecond(true), await perSecond(false)]
  console.log({ all, half, again })
  expect(all).toBeGreaterThan(24)
  expect(half).toBeGreaterThan(14)
  expect(half).toBeLessThan(17)
  expect(again).toBeGreaterThan(24)
})

test('a stuck worker is replaced within seconds', async () => {
  const page = await begin({ camera: await makeClip({ empty: 2, play: 14 }) })
  await status(page, 'ready')
  await jam(page)
  const from = Date.now()
  await status(page, 'starting', 4000)
  await status(page, 'ready', 20_000)
  console.log('ready again after', Date.now() - from, 'ms')
  expect(Date.now() - from).toBeLessThan(15_000)
})

test('a camera without pictures while the model is prepared is not called stalled', async () => {
  app = await openApp({ route: QUIET, camera: 'pattern' })
  const { page } = app
  await page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
  await jam(page)
  await page.evaluate(() => {
    const kept = window as unknown as KeptWindow
    // One picture, then silence
    kept.camera = async () => {
      const canvas = document.createElement('canvas')
      canvas.getContext('2d')!.fillRect(0, 0, 10, 10)
      return canvas.captureStream(0)
    }
    kept.begin('all')
  })
  await page.waitForTimeout(6000)
  expect((await log(page)).map((frame) => frame.status)).not.toContain('stalled')
})

test('a hidden page is no camera problem', async () => {
  const page = await begin({ camera: await makeClip({ empty: 2, play: 14 }) })
  await status(page, 'ready')
  await page.evaluate(() => {
    const page = window as unknown as KeptWindow
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true })
    for (const track of page.streams.at(-1)!.getTracks()) track.stop()
  })
  await page.waitForTimeout(5000)
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.latest().status)).toBe('ready')
  // Shown again with a camera that went silent meanwhile, as after sleep
  await page.evaluate(() => Reflect.deleteProperty(document, 'hidden'))
  await status(page, 'stalled', 6000)
  await status(page, 'ready', 10_000)
})

test('stop releases the camera, start works again and keeps the room', async () => {
  const page = await begin({ camera: await makeClip({ empty: 14, play: 8, leaver: 'left' }) })
  await status(page, 'ready')
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.learnRoom())).toBe('learned')
  const states = await page.evaluate(async () => {
    const { source, streams } = window as unknown as KeptWindow
    source.stop()
    const off = source.latest().status
    const tracks = streams.at(-1)!.getTracks().map((track) => track.readyState)
    const learning = await source.learnRoom()
    // Quick changes of mind
    void source.start({ players: 1 })
    source.stop()
    void source.start({ players: 2 })
    return { off, tracks, learning }
  })
  expect(states).toEqual({ off: 'off', tracks: ['ended'], learning: 'failed' })
  await status(page, 'ready')
  expect(await page.evaluate(() => (window as unknown as KeptWindow).source.latest().room)).toBe('learned')
  expect(await page.evaluate(() => (window as unknown as KeptWindow).streams.filter((stream) => stream.active).length)).toBe(1)
})

test('goes on after the graphics chip restarts, as after sleep', async () => {
  const page = await begin({ camera: await makeClip({ empty: 2, play: 14 }) })
  await status(page, 'ready')
  const before = (await log(page)).length
  await (await app!.context.browser()!.newBrowserCDPSession()).send('Browser.crashGpuProcess')
  // Preparing the model again takes seconds, and the round must not run on without players meanwhile
  await page.waitForFunction((before) => (window as unknown as KeptWindow).log.slice(before).some((frame) => frame.status === 'starting'), before, { timeout: 15_000 })
  await status(page, 'ready')
  const from = (await log(page)).length
  await page.waitForFunction((from) => (window as unknown as KeptWindow).log.slice(from).some((frame) => frame.cells[0] > 500 && frame.cells[1] > 500), from, { timeout: 40_000 })
  console.log('after the restart:', await page.evaluate(() => (window as unknown as KeptWindow).source.info()))
})

test('a finished build finds people without asking anybody else', async () => {
  const folder = `${root}generated/vision-build-${process.pid}`
  await build({ root, configFile: false, base: './', logLevel: 'error', worker: { format: 'es' }, build: { outDir: folder, emptyOutDir: true, rolldownOptions: { input: `${root}tests/vision/page.html` } } })
  const server = await preview({ root, configFile: false, build: { outDir: folder }, preview: { port: 0, host: '127.0.0.1' } })
  const url = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}/`
  const clip = await makeClip({ empty: 2, play: 14 })
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${clip.file}`] })
  try {
    const page = await browser.newPage()
    const asked: string[] = []
    page.context().on('request', (request) => void (/^http/.test(request.url()) && asked.push(request.url())))
    await page.goto(`${url}tests/vision/page.html`)
    await page.evaluate(() => (window as unknown as KeptWindow).begin(2))
    await page.waitForFunction(() => (window as unknown as KeptWindow).source.latest().present.join() === 'true,true', null, { timeout: 40_000 })
    expect(await page.evaluate(() => (window as unknown as KeptWindow).source.info().method)).not.toBe('room')
    expect(asked.some((file) => file.endsWith('.wasm'))).toBe(true)
    expect(asked.filter((file) => !file.startsWith(url))).toEqual([])
  } finally {
    await browser.close()
    await server.close()
    await rm(folder, { recursive: true, force: true })
  }
})
