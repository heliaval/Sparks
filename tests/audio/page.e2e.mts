/** The listening page: it holds the sounds of today's code, opens without a server, and every button plays. */
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { expect, test } from 'vitest'
import { buildPage, PAGE } from '../../design/sound/build.mts'
import { CHROME } from '../../tools/fake-camera.mts'

test('the page was rebuilt after the last change in src/audio', async () => {
  const now = (await readFile(PAGE, 'utf8')).replaceAll('\r\n', '\n')
  expect(now === (await buildPage()), 'run: node --experimental-strip-types design/sound/build.mts').toBe(true)
})

test('opened by double-click, every effect and scene sounds, volume works, and stop is quick', async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--mute-audio'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const errors: string[] = []
    const asked: string[] = []
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('request', (request) => {
      if (!/^(file|data):/.test(request.url())) asked.push(request.url())
    })
    // Whatever goes to the speakers passes a meter first.
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode
      AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
        if (to instanceof AudioDestinationNode && !(this instanceof AnalyserNode)) {
          const meter = new AnalyserNode(this.context, { fftSize: 8192 })
          connect.call(this, meter)
          Object.assign(window, { meter })
        }
        return connect.call(this, to)
      } as typeof AudioNode.prototype.connect
    })
    await page.goto(pathToFileURL(PAGE).href)
    const level = () =>
      page.evaluate(() => {
        const { meter } = window as unknown as { meter?: AnalyserNode }
        if (!meter || meter.context.state !== 'running') return 0
        const samples = new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(samples)
        return samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
      })
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

    const effects = page.locator('.sounds button')
    const names = await effects.allTextContents()
    expect(names.length).toBe(37)
    for (let i = 0; i < names.length; i++) {
      await effects.nth(i).click()
      await expect.poll(level, { message: names[i], interval: 20 }).toBeGreaterThan(0.005)
      await page.locator('#stop').click()
    }

    for (const scene of await page.locator('#scenes button').all()) {
      await scene.click()
      await expect.poll(level, { message: await scene.innerText(), timeout: 4000 }).toBeGreaterThan(0.02)
      expect(await scene.getAttribute('aria-current')).toBe('true')
      await page.keyboard.press('Escape')
      await wait(250)
      expect(await level()).toBe(0)
      expect(await scene.getAttribute('aria-current')).toBeNull()
    }

    await page.locator('#volume').fill('0')
    await effects.first().click()
    await wait(100)
    expect(await level()).toBeLessThan(0.001)

    await page.setViewportSize({ width: 360, height: 740 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    expect(errors).toEqual([])
    expect(asked).toEqual([])
  } finally {
    await browser.close()
  }
})
