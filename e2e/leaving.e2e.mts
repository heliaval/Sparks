/** People who come late, leave or come back, and a camera that stops, in every part of a visit. The camera part, the rules and the drawing are the ones of the app. */
import type { Page } from 'playwright-core'
import { afterEach, expect, test } from 'vitest'
import { openApp, type OpenedApp } from './browser.mts'
import { act, enter, leave, plugInCamera, raiseHand, unplugCamera, walkTo, type Who } from './people.mts'
import { arrive, asked, LAPTOP, noteScreens, playUntil, says, seenScreens, shoot } from './visit.mts'

let app: OpenedApp | undefined
afterEach(async () => {
  expect(app?.errors).toEqual([])
  await app?.close()
  app = undefined
})

/** Opens Home with these people in view, once the game asks for a hand. */
async function open(people: Who[], route = '#/booth'): Promise<Page> {
  app = await openApp({ built: true, route, camera: 'people', viewport: LAPTOP, before: noteScreens })
  const { page } = app
  await says(page, 'Come closer')
  for (const who of people) await enter(page, who)
  await asked(page)
  return page
}
const names = async (page: Page) => (await seenScreens(page)).map(({ name }) => name)
/** Until Home is back, in seconds. */
async function goneHome(page: Page, who: Who): Promise<number> {
  const from = Date.now()
  await leave(page, who)
  await arrive(page, 'home', 15_000)
  return (Date.now() - from) / 1000
}

test('someone alone leaves while joining, in the opening, in the round and at its end: always back to Home', async () => {
  const page = await open(['left'])
  const again = async () => {
    // The eye is back first
    await says(page, 'Come closer')
    await enter(page, 'left')
    await asked(page)
  }
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  expect(await goneHome(page, 'left')).toBeLessThan(7)

  await again()
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await arrive(page, 'intro')
  expect(await goneHome(page, 'left')).toBeLessThan(7)

  await again()
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await playUntil(page, 'round', ['left'])
  expect(await goneHome(page, 'left')).toBeLessThan(7)

  await again()
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await playUntil(page, 'roundEnd', ['left'])
  expect(await goneHome(page, 'left')).toBeLessThan(7)
  expect(await names(page)).not.toContain('posing')
}, 120_000)

test('one of two leaves in the round: the computer takes over and gives the side back. When both leave while posing, Home follows', async () => {
  const page = await open(['left', 'right'])
  const wins = () => page.evaluate(() => document.querySelector('[data-screen]')!.textContent)
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await raiseHand(page, 'right', () => says(page, 'Get ready'))
  let left = false
  const said: string[] = []
  await playUntil(page, 'posing', ['right', 'left'], async (screen) => {
    if (screen === 'roundEnd') said.push((await wins())!)
    if (screen !== 'round' || left) return
    left = true
    await page.waitForTimeout(3000)
    await leave(page, 'left')
    await page.waitForTimeout(5000)
    await shoot(page, 'round-one-left')
    await enter(page, 'left')
    await page.waitForTimeout(1500)
    await shoot(page, 'round-came-back')
  })
  expect(said.length).toBeGreaterThan(1)
  await leave(page, 'left')
  expect(await goneHome(page, 'right')).toBeLessThan(8)
  // Both had finished the last round, so both have a number of today.
  expect(await page.locator('li').count()).toBe(2)
}, 200_000)

/** Characters in the color of each side on a part of the stage. */
const colors = (page: Page, left: number, right: number) =>
  page.evaluate(
    ([left, right]) => {
      const canvas = document.querySelector('canvas')!
      const scale = canvas.width / 1280
      const { data } = canvas.getContext('2d')!.getImageData(left! * scale, 330 * scale, (right! - left!) * scale, 250 * scale)
      const lit = [0, 0]
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 128) lit[data[i + 2]! > data[i]! + 40 ? 1 : 0]!++
      return lit as [white: number, blue: number]
    },
    [left, right],
  )

/** Both scores, as the app writes them in the corners: the digits of one picture, once no number rolls. */
const scores = (page: Page) =>
  page.evaluate(async () => {
    const picture = () => new Promise((next) => requestAnimationFrame(next))
    const draw = CanvasRenderingContext2D.prototype.fillText
    let digits: { x: number; text: string }[] = []
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number) {
      // Where a spark lies on a score, its digits are drawn once more in black
      if (this.font.includes('96px') && this.fillStyle !== '#0a0a0a') digits.push({ x, text })
      draw.call(this, text, x, y)
    }
    try {
      for (;;) {
        await picture()
        digits = []
        await picture()
        if (digits.length < 2 || new Set(digits.map(({ x }) => x)).size < digits.length) continue
        digits.sort((a, b) => a.x - b.x)
        return [digits.filter(({ x }) => x < 640), digits.filter(({ x }) => x > 640)].map((number) => Number(number.map(({ text }) => text).join(''))) as [number, number]
      }
    } finally {
      CanvasRenderingContext2D.prototype.fillText = draw
    }
  })

test('whoever is left alone keeps color and score past the middle, and the other one gets theirs back', async () => {
  const page = await open(['left', 'right'])
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await raiseHand(page, 'right', () => says(page, 'Get ready'))
  await playUntil(page, 'round', ['left', 'right'])
  await leave(page, 'left')
  await page.waitForTimeout(4500)
  const before = await scores(page)
  await walkTo(page, 'right', 500)
  // Right after the walk they are shown where they went. Only their middle counts: the computer, white, plays on beside them and reaches past
  await page.waitForTimeout(800)
  let [white, blue] = await colors(page, 500, 560)
  for (const end = Date.now() + 700; (blue <= 500 || white >= blue / 10) && Date.now() < end; ) [white, blue] = await colors(page, 500, 560)
  expect(blue).toBeGreaterThan(500)
  expect(white).toBeLessThan(blue / 10)
  const walked = await scores(page)
  await shoot(page, 'round-past-middle')
  // Then the game brings them back to their own half
  await page.waitForTimeout(4000)
  ;[white, blue] = await colors(page, 890, 1010)
  expect(blue).toBeGreaterThan(500)
  expect(white).toBeLessThan(blue / 10)
  expect((await colors(page, 440, 560))[1]).toBeLessThan(blue / 10)
  const back = await scores(page)
  await shoot(page, 'round-back-home')
  // In the first round nobody loses points, so each number stays or grows on its own side
  for (const side of [0, 1] as const) {
    expect(walked[side]).toBeGreaterThanOrEqual(before[side])
    expect(back[side]).toBeGreaterThanOrEqual(walked[side])
  }
  expect((await names(page)).at(-1)).toBe('round')
})

test('someone alone on the right plays on after the camera was gone for a moment', async () => {
  const page = await open(['right'])
  await raiseHand(page, 'right', () => arrive(page, 'joining'))
  await playUntil(page, 'round', ['right'])
  await page.waitForTimeout(3000)
  await unplugCamera(page)
  await says(page, 'The camera is unplugged. Plug it back in.')
  await page.waitForTimeout(2000)
  await plugInCamera(page)
  await page.waitForFunction(() => !document.querySelector('[role=status]'))
  // Longer than somebody can be missing before Home opens
  await page.waitForTimeout(8000)
  expect((await names(page)).at(-1)).toBe('round')
  const [white, blue] = await colors(page, 840, 1060)
  expect(blue).toBeGreaterThan(500)
  expect(white).toBeLessThan(blue / 10)
}, 80_000)

test('whoever has joined keeps their place when the camera is gone for a moment, and the second one can still join', async () => {
  const page = await open(['left', 'right'])
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await says(page, 'Player 2, raise a hand')
  await unplugCamera(page)
  await says(page, 'The camera is unplugged. Plug it back in.')
  await page.waitForTimeout(3000)
  await plugInCamera(page)
  await says(page, 'Player 2, raise a hand', 5000)
  await raiseHand(page, 'right', () => says(page, 'Get ready', 5000))
  await arrive(page, 'intro', 4000)
  // The first one is still a player: their hand skips the opening
  await page.waitForTimeout(700)
  await raiseHand(page, 'left', () => arrive(page, 'round', 2500))
}, 60_000)

test('after Home gave up on the camera nobody has a place any more', async () => {
  const page = await open(['left', 'right'])
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await unplugCamera(page)
  await arrive(page, 'home', 15_000)
  await plugInCamera(page)
  await asked(page)
  await page.waitForTimeout(1000)
  await raiseHand(page, 'right', () => arrive(page, 'joining'))
  await says(page, 'Player 1, raise a hand', 2000)
}, 60_000)

test('a second player can join until the last moment, and nobody can once the game has begun', async () => {
  const page = await open(['left'])
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await says(page, 'Player 2, raise a hand')
  await page.waitForTimeout(2200)
  await enter(page, 'right')
  await page.waitForTimeout(1000)
  await raiseHand(page, 'right', () => says(page, 'Get ready', 5000))
  await arrive(page, 'intro', 4000)
  await leave(page, 'left')
  await leave(page, 'right')
  await arrive(page, 'home')

  await says(page, 'Come closer')
  await enter(page, 'left')
  await asked(page)
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await arrive(page, 'intro', 12_000)
  await enter(page, 'right')
  await page.waitForTimeout(1000)
  await raiseHand(page, 'right', () => page.waitForTimeout(3000))
  // A stranger's hand does not skip the opening either.
  expect((await names(page)).at(-1)).toBe('intro')
  await shoot(page, 'intro-stranger')
}, 60_000)

test('walking by and waving starts nothing', async () => {
  const page = await open(['left', 'right'])
  await act(page, 'left', 'wave', 5)
  await act(page, 'right', 'phone', 5)
  await page.waitForTimeout(5500)
  expect(await names(page)).toEqual(['home'])
  await leave(page, 'left')
  await leave(page, 'right')
  await says(page, 'Come closer')
})

test('a camera that is pulled out in a round: the game waits, goes on with it, and gives up after ten seconds', async () => {
  const page = await open(['left', 'right'])
  await raiseHand(page, 'left', () => arrive(page, 'joining'))
  await raiseHand(page, 'right', () => says(page, 'Get ready'))
  await playUntil(page, 'round', ['left', 'right'])
  await page.waitForTimeout(3000)
  await unplugCamera(page)
  await says(page, 'The camera is unplugged. Plug it back in.')
  const picture = () => page.evaluate(() => document.querySelector('canvas')!.toDataURL())
  const still = await picture()
  await page.waitForTimeout(3000)
  expect((await picture()) === still).toBe(true)
  await shoot(page, 'round-camera-lost')
  await plugInCamera(page)
  await page.waitForFunction(() => !document.querySelector('[role=status]'))
  await page.waitForTimeout(500)
  expect((await picture()) === still).toBe(false)
  expect((await names(page)).at(-1)).toBe('round')

  await unplugCamera(page)
  await arrive(page, 'home', 15_000)
  // The booth never waits for a click: it says what is wrong and goes on by itself.
  await says(page, 'The camera is unplugged. Plug it back in.')
  expect(await page.getByRole('button').count()).toBe(0)
  await plugInCamera(page)
  await asked(page)
}, 80_000)
