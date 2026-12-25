/** What the tests of whole visits share: following the screens, playing along, pictures, and listening. */
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright-core'
import type { Screen } from '../src/contracts'
import { act, raiseHand, type Who } from './people.mts'

type Name = Screen['name']
/** The screen at the booth. */
export const LAPTOP = { width: 1920, height: 1080 }
const pictures = fileURLToPath(new URL('../generated/joined/', import.meta.url))

/** Waits for a screen of the game. */
export const arrive = (page: Page, name: Name, timeout = 20_000) => page.waitForSelector(`[data-screen="${name}"]`, { timeout })
/** Waits until the tab says this. */
export const says = (page: Page, words: string, timeout = 20_000) => page.waitForFunction((words) => document.querySelector('[role=status]')?.textContent === words, words, { timeout })
/** From a click-free Home with people in view: waits until the game asks for a hand. */
export const asked = (page: Page) => says(page, 'Raise a hand to play')

export const stripShown = (page: Page) => page.getByRole('img', { name: 'Photo strip', exact: true }).waitFor()

export async function shoot(page: Page, name: string) {
  await mkdir(pictures, { recursive: true })
  await page.screenshot({ path: `${pictures}${name}.png` })
}

/** Runs in the page before the app: notes every screen, also those that pass quickly, and with it how long the page has been open. */
export function noteScreens() {
  const seen: { name: string; at: number }[] = []
  Object.assign(window, { seen })
  const note = () => {
    const name = document.querySelector<HTMLElement>('[data-screen]')?.dataset.screen
    if (name && name !== seen.at(-1)?.name) seen.push({ name, at: performance.now() / 1000 })
  }
  new MutationObserver(note).observe(document, { subtree: true, childList: true, attributeFilter: ['data-screen'] })
}
export const seenScreens = (page: Page) => page.evaluate(() => (window as unknown as { seen: { name: string; at: number }[] }).seen)

/** Plays with these people until a screen opens: skips every opening with a raised hand and sweeps the arms in every round. `on` is told of each new screen. */
export async function playUntil(page: Page, goal: Name, people: Who[], on: (screen: Name) => Promise<void> | void = () => {}): Promise<void> {
  let was = ''
  for (const end = Date.now() + 170_000; Date.now() < end; await page.waitForTimeout(50)) {
    const { name, at } = (await seenScreens(page)).at(-1)!
    if (`${name} ${at}` === was) continue
    was = `${name} ${at}`
    await on(name as Name)
    if (name === goal) return
    if (name === 'intro') {
      // A hand counts only after it was seen down, and never in the first half second
      await page.waitForTimeout(700)
      await raiseHand(page, people[0]!, () => page.waitForSelector('[data-screen=round]', { timeout: 15_000 }))
    }
    if (name === 'round') for (const who of people) await act(page, who, 'sweep', 28)
  }
  throw new Error(`"${goal}" did not open`)
}

/**
 * Runs in the page before the app: says in the console five times a second which screen is open and how loud it was since the last time.
 * Playwright's own questions to a page count as a click, so a test of sound without one can only listen: see `listen`.
 */
export function reportSound() {
  let meter: AnalyserNode | undefined
  const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode
  AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
    if (!(to instanceof AudioDestinationNode) || this instanceof AnalyserNode) return connect.call(this, to)
    meter = new AnalyserNode(this.context, { fftSize: 16384 })
    connect.call(this, meter)
    return connect.call(meter, to)
  } as typeof AudioNode.prototype.connect
  const samples = new Float32Array(16384)
  setInterval(() => {
    if (meter?.context.state === 'running') meter.getFloatTimeDomainData(samples)
    const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
    console.debug('sound', document.querySelector<HTMLElement>('[data-screen]')?.dataset.screen, loudest)
  }, 200)
}
/** Collects what `reportSound` says, as the loudest sample per screen. Does not touch the page. */
export function listen(page: Page): Record<string, number> {
  const heard: Record<string, number> = {}
  page.on('console', (message) => {
    const [word, screen, loudest] = message.text().split(' ')
    if (word === 'sound') heard[screen!] = Math.max(heard[screen!] ?? 0, Number(loudest))
  })
  return heard
}
