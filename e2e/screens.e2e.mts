import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { openApp, type OpenedApp } from './browser.mts'

const folder = (path: string) => fileURLToPath(new URL(`../${path}/`, import.meta.url))
const pictures = folder('generated/screens')
let app: OpenedApp

beforeAll(async () => {
  await mkdir(pictures, { recursive: true })
  app = await openApp()
  await app.page.addScriptTag({ type: 'module', content: "import { show } from '/e2e/gallery.tsx'; window.show = show" })
  await app.page.waitForFunction(() => 'show' in window)
})
afterAll(() => app.close())

async function show(name: string, width = 1280, height = 720) {
  await app.page.setViewportSize({ width, height })
  await app.page.evaluate(async (name) => {
    ;(window as unknown as typeof import('./gallery.tsx')).show(name)
    await document.fonts.ready
    // What has an end reaches it, the tab does not breathe, and the words of a round's end stay.
    for (const animation of document.getAnimations()) {
      const endless = animation.effect!.getTiming().iterations === Infinity
      if (endless || (animation as CSSAnimation).animationName === 'leave') animation.cancel()
      else animation.finish()
    }
  }, name)
}
const shoot = async (name: string) => (await app.page.screenshot({ path: `${pictures}${name}.png` })).toString('base64')

type Box = [x: number, y: number, width: number, height: number]
/** Share of pixels in a part of a screen that differ clearly from its approved picture in design/layout. */
async function difference(picture: string, layout: string, box: Box) {
  const approved = (await readFile(`${folder('design/layout')}${layout}.png`)).toString('base64')
  return app.page.evaluate(
    async ({ sources, box }) => {
      const [a, b] = await Promise.all(
        sources.map(async (source) => {
          const image = new Image()
          image.src = `data:image/png;base64,${source}`
          await image.decode()
          const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
          context.drawImage(image, 0, 0)
          return context.getImageData(...box).data
        }),
      )
      let count = 0
      for (let i = 0; i < a!.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a![i + c]! - b![i + c]!) > 60)) count++
      return count / (a!.length / 4)
    },
    { sources: [picture, approved], box },
  )
}

/** What sticks out of the window or its own box, and buttons that are too small to hit. */
const findFaults = () =>
  app.page.evaluate(() => {
    const faults: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) faults.push('page scrolls sideways')
    for (const element of document.querySelectorAll<HTMLElement>('h1, h2, p, button, a, li')) {
      if (element.closest('[inert], .sr-only') || !element.textContent) continue
      const name = `${element.tagName} ${element.textContent.slice(0, 30)}`
      const box = element.getBoundingClientRect()
      if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) faults.push(`${name} is cut off`)
      if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') faults.push(`${name} overflows`)
      if (!element.matches('button, a')) continue
      const reach = Math.min(0, parseFloat(getComputedStyle(element, '::before').top) || 0)
      const scale = box.height / element.offsetHeight
      if (box.height - 2 * reach * scale < 43.5) faults.push(`${name} is ${Math.round(box.height)} px high`)
    }
    return faults
  })

/** The people are drawn on the canvas and checked in tests/render. This is about what the page itself shows, so it compares only those parts. */
const PARTS: [screen: string, layout: string, part: string, box: Box, limit: number][] = [
  ['Home', 'HomeBack', 'logo', [20, 20, 140, 45], 0.01],
  ['Home', 'HomeBack', 'best three', [1070, 24, 190, 90], 0.01],
  ['Home', 'HomeBack', 'words in the tab', [462, 636, 300, 48], 0.01],
  ['Joining', 'Joining', 'tab', [462, 636, 356, 48], 0.01],
  ['Posing', 'Posing', 'tab', [462, 636, 356, 48], 0.01],
  ['Strip', 'Strip', 'scores', [870, 160, 310, 350], 0.01],
  ['Strip', 'Strip', 'words under the code', [470, 470, 310, 70], 0.01],
  ['Phone', 'Phone', 'button', [0, 740, 390, 104], 0.02],
]
test.each(PARTS)('%s looks like %s: %s', async (screen, layout, part, box, limit) => {
  await (screen === 'Phone' ? show(screen, 390, 844) : show(screen))
  const share = await difference(await shoot(screen), layout, box)
  console.log(`${screen}, ${part}: ${(share * 100).toFixed(2)}% of the pixels differ`)
  expect(share).toBeLessThan(limit)
})

const STAGE_SCREENS = ['Home', 'Trouble', 'TroubleLong', 'Joining', 'Intro', 'Round', 'RoundEnd', 'RoundEndLong', 'Posing', 'Strip', 'StripHigh', 'Mouse', 'Board', 'BoardEmpty']
test.each([[1024, 576], [1024, 768], [1366, 650], [1920, 1080], [2560, 1080]])('every stage screen fits %d by %d', async (width, height) => {
  for (const name of STAGE_SCREENS) {
    await show(name, width, height)
    if (width === 1920) await shoot(`${name}-1920`)
    expect(await findFaults(), name).toEqual([])
  }
})

test.each([[390, 844], [360, 640], [430, 932], [360, 740]])('the phone pages fit %d by %d', async (width, height) => {
  for (const name of ['Phone', 'PhoneBroken']) {
    await show(name, width, height)
    if (width === 360) await shoot(`${name}-${height}`)
    expect(await findFaults(), name).toEqual([])
  }
})

test('no errors and nothing asked for outside the app', () => {
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
})
