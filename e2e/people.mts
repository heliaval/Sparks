/** A simulated camera inside the page, for tests that decide on the way what people do. For a fixed scene Chrome plays a clip instead: see tools/fake-camera.mts. */
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import type { BrowserContext, Page } from 'playwright-core'
import type { Act, Actor } from '../tools/scene.mts'

/** Two players and two people further back: where they stand on the screen, how large they are, and where they come from. */
const PLACES = {
  left: { x: 330, size: 1, outside: -200 },
  right: { x: 950, size: 1, outside: 1480 },
  backLeft: { x: 90, size: 0.55, outside: -150 },
  backRight: { x: 1180, size: 0.5, outside: 1430 },
} as const
export type Who = keyof typeof PLACES
const WALK = 0.8

interface Simulated {
  /** One actor per person, so everybody keeps their clothes. */
  cast: Record<Who, Actor>
  /** While true there is no camera, as when it is pulled out. */
  unplugged: boolean
  stream: MediaStream | null
}
type SimulatedWindow = Window & { simulated: Simulated }

/** Runs in the page. `drawScene` comes from tools/scene.mts, which is put in front of it. */
function install(drawScene: typeof import('../tools/scene.mts').drawScene): void {
  const nobody = (): Actor => ({ x: 0, size: 1, from: 0, to: 0 })
  const simulated: Simulated = { cast: { left: nobody(), right: nobody(), backLeft: nobody(), backRight: nobody() }, unplugged: false, stream: null }
  Object.assign(window, { simulated })
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
  const context = canvas.getContext('2d')!
  setInterval(() => {
    if (simulated.stream && !simulated.unplugged) drawScene(context, performance.now() / 1000, { people: 0, place: 'left', seated: false, leaver: null, empty: 0, play: 0, cast: Object.values(simulated.cast) })
  }, 1000 / 30)
  // An empty page has no camera interface.
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => {
    if (simulated.unplugged) throw new DOMException('', 'NotFoundError')
    return (simulated.stream = canvas.captureStream(30))
  }
}

/** Every page of this context gets the camera. Nobody is in view at first. */
export async function simulateCamera(context: BrowserContext): Promise<void> {
  const scene = stripTypeScriptTypes(await readFile(new URL('../tools/scene.mts', import.meta.url), 'utf8')).replace(/^export /gm, '')
  await context.addInitScript({ content: `{\n${scene}\n;(${install})(drawScene)\n}` })
}

const change = (page: Page, who: Who, wish: { act?: Act; seconds?: number; walk?: 'in' | 'out' }) =>
  page.evaluate(
    ({ who, wish, walk, place: { x, size, outside } }) => {
      const { cast } = (window as unknown as SimulatedWindow).simulated
      const now = performance.now() / 1000
      const before = cast[who]
      const next: Actor = { ...before }
      if (wish.walk) {
        const comes = wish.walk === 'in'
        Object.assign(next, { size, speed: 1, from: comes ? now : before.from, to: comes ? Infinity : now + walk, path: comes ? [[now, outside], [now + walk, x]] : [[now, x], [now + walk, outside]] })
        delete next.act
      } else next.speed = 0
      if (wish.act) Object.assign(next, { act: wish.act, actFrom: now, actTo: now + wish.seconds! })
      cast[who] = next
    },
    { who, wish, walk: WALK, place: PLACES[who] },
  )

/** Walks in from the side and stays. */
export const enter = (page: Page, who: Who) => change(page, who, { walk: 'in' })
/** Walks out of the picture. */
export const leave = (page: Page, who: Who) => change(page, who, { walk: 'out' })
/** Walks to another place on the stage and stays there. */
export const walkTo = (page: Page, who: Who, x: number) =>
  page.evaluate(
    ({ who, x, walk }) => {
      const { cast } = (window as unknown as SimulatedWindow).simulated
      const now = performance.now() / 1000
      const before = cast[who]
      const next: Actor = { ...before, speed: 1, path: [[now, before.path?.at(-1)?.[1] ?? before.x], [now + walk, x]] }
      delete next.act
      cast[who] = next
    },
    { who, x, walk: WALK },
  )
/** Does something with the arms for some seconds. One raised hand, held, is what the game asks for. */
export const act = (page: Page, who: Who, what: Act, seconds: number) => change(page, who, { act: what, seconds })
/** Holds one hand up until the game answers, as somebody does who watches the ring, and takes it down again. */
export async function raiseHand(page: Page, who: Who, answer: () => Promise<unknown>): Promise<void> {
  await act(page, who, 'one', 8)
  await answer()
  await page.evaluate((who) => {
    const { cast } = (window as unknown as SimulatedWindow).simulated
    cast[who] = { ...cast[who], actTo: performance.now() / 1000 + 0.45 }
  }, who)
}

/** Pulls the camera out. */
export const unplugCamera = (page: Page) =>
  page.evaluate(() => {
    const { simulated } = window as unknown as SimulatedWindow
    simulated.unplugged = true
    for (const track of simulated.stream!.getTracks()) track.dispatchEvent(new Event('ended'))
  })
export const plugInCamera = (page: Page) =>
  page.evaluate(() => {
    ;(window as unknown as SimulatedWindow).simulated.unplugged = false
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
