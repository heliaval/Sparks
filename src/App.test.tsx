// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import type { BoardState, GameEngine, GameEvent, Person, RoundOptions, RoundSnapshot, TestSource } from './contracts'
import { createLeaderboard } from './data'
import { STRIPS } from './data/strip.fixture'
import { createSession, type Modules } from './flow'
import type { HomePhase } from './render'
import { createTestSource } from './vision'

// jsdom has no canvas to draw on.
vi.mock('./render', async (original) => ({ ...(await original<typeof import('./render')>()), drawStrip: async () => {} }))

let root: Root
let page: HTMLElement
let frame: FrameRequestCallback | null
let now: number
let camera: TestSource
let mouse: TestSource
let game: ReturnType<typeof fakes>

/** Modules without devices. The engine ends when told to. */
function fakes() {
  const heard: string[] = []
  const board: BoardState[] = []
  const rounds: { options: RoundOptions; steps: number; happened: GameEvent[]; over: boolean; broken: boolean; players: string[] }[] = []
  const calls = { unlocks: 0, homes: 0, cameras: 0, closed: 0, renderers: 0, disposed: 0, prepared: 0, confetti: 0, faces: [] as string[], limits: [] as number[], facesReady: true, phase: 'ready' as HomePhase, picture: 0, newDay: () => {} }
  let muted = false
  const modules: Modules = {
    createEngine(options): GameEngine {
      const round = { options, steps: 0, happened: [] as GameEvent[], over: false, broken: false, players: [...options.players] as [never, never] }
      rounds.push(round)
      return {
        step() {
          if (round.broken) throw new Error('broken on purpose')
          round.steps++
          return round.happened.splice(0)
        },
        snapshot: () => ({ secondsLeft: 30 - round.steps / 20, bodies: [null, null] as [null, null] }) as RoundSnapshot,
        setPlayer: (side, kind) => (round.players[side] = kind as never),
        outcome: () => (round.over ? { score: [22, 15], winner: 0, players: round.players, poses: [null, null] } : null),
      }
    },
    createRenderer: () => (calls.renderers++, {
      drawHome: () => (calls.homes++, calls.phase),
      drawPlayers: () => {}, drawIntro: () => {}, drawRound: () => {}, drawBooth: () => {}, drawConfetti: () => void calls.confetti++, limitWidth: (pixels) => void calls.limits.push(pixels), clear: () => {}, dispose: () => void calls.disposed++,
      moment: () => (calls.picture < 0 ? null : { ...STRIPS.two.frames[0]!, picture: calls.picture }),
    }),
    createCameraSource: () => (calls.cameras++, camera),
    createMouseSource: () => mouse,
    createBoardLink: () => ({ publish: (state) => void board.push(state), watch: () => () => {}, close: () => calls.closed++ }),
    leaderboard: createLeaderboard(localStorage),
    sounds: { unlock: () => void calls.unlocks++, play: (sound) => void heard.push(typeof sound === 'string' ? sound : sound.type), update: () => {}, muted: () => muted, setMuted: (value) => (muted = value) },
    offerStrip: (strip) => ({ strip, url: `https://sparks.example/#/strip/A${strip.frames.length}` }),
    prepareStrip: async () => void calls.prepared++,
    readFaces: () => ({ start: () => void calls.faces.push('start'), stop: () => void calls.faces.push('stop'), latest: () => [null, null], info: () => ({ ready: calls.facesReady }) }),
    savedStrip: () => null,
    onNewDay: (listener) => ((calls.newDay = listener), () => {}),
  }
  return { modules, heard, board, rounds, calls }
}

const run = (seconds: number) =>
  act(async () => {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      now += 50
      frame?.(now)
    }
  })
/** Hands of the players from 0 to 1, or null where nobody plays. */
const see = (left: number | null, right: number | null) =>
  act(async () =>
    camera.push({
      status: 'ready',
      present: [left !== null, right !== null],
      people: [left, right].flatMap((raise, side) => (raise === null ? [] : [{ id: side, side, raise } as Person])),
    }),
  )
const button = (name: string) => [...page.querySelectorAll('button')].find((element) => element.textContent === name)!
const press = (name: string) => act(async () => button(name).click())
const screen = () => page.querySelector<HTMLElement>('[data-screen]')!.dataset.screen
const text = () => page.querySelector('[data-screen]')!.textContent

async function open(hash: string) {
  location.hash = hash
  root = createRoot(page)
  await act(async () => root.render(<App modules={game.modules} />))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => ((frame = callback), 1))
  vi.stubGlobal('cancelAnimationFrame', () => (frame = null))
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => callback())
  vi.stubGlobal('reportError', (error: unknown) => {
    throw error
  })
  vi.stubGlobal('innerWidth', 1280)
  vi.stubGlobal('innerHeight', 720)
  localStorage.clear()
  now = performance.now()
  camera = createTestSource()
  mouse = createTestSource()
  game = fakes()
  page = document.body.appendChild(document.createElement('div'))
})
afterEach(async () => {
  await act(async () => root.unmount())
  page.remove()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** The engine of the round. The one that only places the computer beside an opening takes a single step. */
const playing = () => game.rounds.filter(({ steps }) => steps > 1).at(-1)!
async function boothRound() {
  await open('#/booth')
  // Nobody clicks at the booth, so sound is opened with the page.
  expect(game.calls.unlocks).toBe(1)
  await see(null, null)
  await run(1)
  expect(text()).toBe('Raise a hand to play')
  await see(1, 1)
  expect(screen()).toBe('joining')
  await run(1.6)
  expect(screen()).toBe('intro')
  await see(0, 0)
  await run(0.6)
  await see(1, 0)
  expect(screen()).toBe('round')
  await see(0, 0)
  await run(0.1)
}
async function endRound() {
  playing().over = true
  await run(0.1)
  expect(screen()).toBe('roundEnd')
}

test('a booth runs from a raised hand to the strip and back by itself', async () => {
  await boothRound()
  expect(game.rounds[0]!.steps).toBeGreaterThan(0)
  await endRound()
  await run(2.6 + 10)
  expect(screen()).toBe('round')
  await endRound()
  await run(3.6)
  expect(text()).toBe('Hold your pose3')
  // The score counts even if they leave now.
  expect(game.modules.leaderboard.top(5)).toMatchObject([{ number: 1, side: 0, score: 22 }, { number: 2, side: 1, score: 15 }])
  await run(3)
  expect(text()).toMatch(/^Now a silly one/)
  await run(3)
  expect(screen()).toBe('strip')
  expect(text()).toContain('You22You15')
  expect(text()).toContain('Scan to save')
  const { offer, entries } = game.board.at(-1)!
  expect(offer!.strip).toMatchObject({ score: [22, 15], side: null })
  expect(offer!.strip.frames).toHaveLength(4)
  expect(entries).toHaveLength(2)
  await run(5.1)
  expect(text()).toContain('Raise a hand to play')
  await run(20)
  expect(screen()).toBe('home')
  expect(text()).toContain('Player #122Player #215')
  const strip = ['stripFrame', 'stripFrame', 'stripFrame', 'stripFrame', 'stripDone']
  expect(game.heard).toEqual(['handSelected', 'handSelected', 'count', 'count', 'start', 'start', 'newBest', 'poseTaken', 'poseTaken', ...strip])
  // Faces are read only while the players pose.
  expect(game.calls.faces.filter((call, i, all) => call !== all[i - 1])).toEqual(['stop', 'start', 'stop'])
  expect(game.calls.confetti).toBeGreaterThan(0)
})

test('the round holds still without a camera and the rules hear of a replaced player', async () => {
  await boothRound()
  const round = game.rounds[0]!
  await act(async () => camera.push({ status: 'unplugged', present: [false, false], people: [] }))
  const { steps } = round
  await run(3)
  expect(round.steps).toBe(steps)
  expect(text()).toContain('The camera is unplugged')
  await see(0, null)
  await run(3.2)
  expect(round.steps).toBeGreaterThan(steps)
  expect(round.players).toEqual(['person', 'computer'])
})

test('a hidden tab costs no time', async () => {
  await boothRound()
  await see(null, null)
  await act(async () => {
    now += 600_000
    frame?.(now)
  })
  expect(screen()).toBe('round')
})

test('a round that breaks does not stop the booth', async () => {
  const reported = vi.fn()
  vi.stubGlobal('reportError', reported)
  await boothRound()
  game.rounds[0]!.broken = true
  await run(0.05)
  expect(reported).toHaveBeenCalledOnce()
  expect(screen()).toBe('home')
  await see(0, 0)
  await see(1, 0)
  expect(screen()).toBe('joining')
})

test('a screen that breaks is drawn again by itself', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open('#/booth')
  const { leaderboard } = game.modules
  const top = vi.spyOn(leaderboard, 'top').mockReturnValue([{ get id() { throw new Error('broken on purpose') } } as never])
  await act(async () => game.calls.newDay())
  expect(page.querySelector('[data-screen]')).toBeNull()
  top.mockRestore()
  await act(async () => game.calls.newDay())
  await act(() => new Promise((done) => setTimeout(done, 1100)))
  expect(screen()).toBe('home')
  vi.restoreAllMocks()
})

test('home without a camera: a whole game with the mouse, then the camera is tried again', async () => {
  await open('#/')
  await act(async () => camera.push({ status: 'missing' }))
  expect(text()).toContain('No camera found')
  await press('Play with the mouse')
  expect(camera.latest().status).toBe('off')
  await act(async () => mouse.push({ status: 'ready', present: [true, false], hand: { x: 300, y: 300 } }))
  await run(1)
  await press('Skip')
  await run(0.1)
  expect(game.rounds[0]!.options).toMatchObject({ mode: 'mouse', players: ['person', 'computer'] })
  await endRound()
  await run(13)
  await endRound()
  await run(3.6)
  expect(screen()).toBe('strip')
  expect(page.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toBe('Code for the photo strip')
  await run(25.1)
  expect(screen()).toBe('home')
  expect(mouse.latest().status).toBe('off')
})

test('M mutes, but not together with other keys', async () => {
  await open('#/booth')
  const key = (init: KeyboardEventInit) => act(async () => dispatchEvent(new KeyboardEvent('keydown', init)))
  await key({ key: 'm', ctrlKey: true })
  expect(game.modules.sounds.muted()).toBe(false)
  await key({ key: 'm' })
  expect(game.modules.sounds.muted()).toBe(true)
})

test('leaving the page frees the camera and the link', async () => {
  await boothRound()
  await act(async () => {
    location.hash = '#/board'
    dispatchEvent(new Event('hashchange'))
  })
  expect(camera.latest().status).toBe('off')
  expect(frame).toBeNull()
  expect(game.calls.closed).toBe(1)
})

test('a countdown reaches the screens once a second, and a round not at all', async () => {
  const session = createSession(game.modules, 'booth')
  const stop = session.run()
  const shown: string[] = []
  session.subscribe(() => {
    const { screen } = session.view().state
    shown.push(screen.name === 'joining' ? `joining ${Math.ceil(screen.secondsLeft)}` : screen.name)
  })
  await see(null, null)
  await see(1, null)
  await run(6.1)
  expect(shown.filter((name) => name.startsWith('joining'))).toEqual([6, 5, 4, 3, 2, 1].map((second) => `joining ${second}`))
  await see(0, null)
  await run(12)
  expect(shown.at(-1)).toBe('round')
  const { length } = shown
  await run(5)
  expect(shown).toHaveLength(length)
  stop()
})

const stageValue = (name: string) => page.querySelector('canvas')!.parentElement!.style.getPropertyValue(name)
const goal = (type: 'sparkScored' | 'crownHit', side: 0 | 1, value: number): GameEvent => ({ type, side, value, x: 0, y: 0, at: 0 })

test('the strip gets the best moment of each round, a crown before any spark', async () => {
  await boothRound()
  const happens = async (picture: number, ...events: GameEvent[]) => {
    game.calls.picture = picture
    playing().happened.push(...events)
    await run(0.05)
  }
  await happens(1, goal('sparkScored', 0, 1))
  await happens(2, goal('sparkScored', 1, 4))
  await happens(3, goal('sparkScored', 0, 2))
  await endRound()
  await run(2.6 + 10)
  await happens(4, goal('sparkScored', 0, 5))
  await happens(5, goal('crownHit', 1, 2))
  await happens(6, goal('sparkScored', 0, 5))
  await endRound()
  game.calls.picture = 7
  await run(3.6 + 6.1)
  expect(game.board.at(-1)!.offer!.strip.frames.map((frame) => (frame as unknown as { picture: number }).picture)).toEqual([2, 5, 7, 7])
})

test('somebody who is lost just as the pose is taken is still on the strip', async () => {
  await boothRound()
  await endRound()
  await run(2.6 + 10)
  await endRound()
  await run(3.6 + 2.5)
  game.calls.picture = -1
  await run(0.6)
  game.calls.picture = 9
  await run(3)
  expect(screen()).toBe('strip')
  expect(game.board.at(-1)!.offer!.strip.frames).toHaveLength(4)
})

test('the ring follows the raised hand without React, and a hand that stays up does not fill the next one', async () => {
  await open('#/booth')
  await see(null, null)
  await run(0.1)
  await see(0.4, null)
  await run(0.1)
  expect(stageValue('--raise')).toBe('0.4')
  await see(1, null)
  await run(6.1)
  expect(screen()).toBe('intro')
  expect(stageValue('--raise')).toBe('0')
  await see(0, null)
  await run(0.1)
  await see(0.5, null)
  await run(0.1)
  expect(stageValue('--raise')).toBe('0.5')
})

test('the seconds of a round move without React', async () => {
  await boothRound()
  await run(2)
  expect(Number(stageValue('--left'))).toBeLessThan(29)
  expect(page.querySelector('[data-screen] svg')!.getAttribute('aria-label')).toBe('sparks.')
})

test('a hand raised before the game asks makes nobody a player: the camera frees the sides at Home and when the strip asks', async () => {
  let freed = 0
  camera.free = () => void freed++
  await boothRound()
  expect(freed).toBe(0)
  await endRound()
  await run(2.6 + 10)
  await endRound()
  await run(3.6 + 6.1 + 4.5)
  expect([screen(), freed]).toEqual(['strip', 0])
  await run(1)
  expect(freed).toBe(1)
  await run(20)
  expect([screen(), freed]).toEqual(['home', 2])
})

test('whoever wins a round keeps the color of their side', async () => {
  const shown: (RoundSnapshot['tired'] | boolean)[] = []
  const { createRenderer } = game.modules
  game.modules.createRenderer = (...all) => ({ ...createRenderer(...all), drawRound: ({ tired, over }) => void shown.push(over && tired!) })
  await boothRound()
  await endRound()
  await run(0.5)
  expect(shown.at(-1)).toEqual([false, true])
})

test('the eye and the loading moment are heard once', async () => {
  game.calls.phase = 'eye'
  await open('#/booth')
  await see(null, null)
  await run(1)
  expect(text()).toBe('Come closer')
  game.calls.phase = 'loading'
  await run(1)
  expect(text()).toBe('loading...')
  game.calls.phase = 'ready'
  await run(1)
  expect(game.heard).toEqual(['eyeBlinked', 'loading'])
})

test('Home asks for a hand only when faces can be read, but waits for that no longer than 15 seconds', async () => {
  let clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  game.calls.facesReady = false
  await open('#/booth')
  await see(null, null)
  await run(1)
  expect(text()).toBe('loading...')
  game.calls.facesReady = true
  await run(0.1)
  expect(text()).toBe('Raise a hand to play')
  game.calls.facesReady = false
  await run(0.1)
  expect(text()).toBe('loading...')
  clock = 15_001
  await run(0.1)
  expect(text()).toBe('Raise a hand to play')
  vi.restoreAllMocks()
})

test('everything is drawn once while Home waits, and somebody who comes is not kept waiting', async () => {
  await open('#/booth')
  await see(null, null)
  await run(1)
  const extra = () => game.calls.renderers - 1
  expect(extra()).toBe(1)
  expect(document.querySelectorAll('canvas')).toHaveLength(2)
  await see(0, null)
  const { homes } = game.calls
  await run(1)
  expect(game.calls.homes - homes).toBe(20)
  await see(null, null)
  await run(8)
  await run(0.1)
  expect(document.querySelectorAll('canvas')).toHaveLength(1)
  expect(game.calls).toMatchObject({ disposed: 1, prepared: 1 })
  await run(5)
  expect(extra()).toBe(1)
})

test('a slow computer draws fewer pixels, and gets them back only after the round', async () => {
  await boothRound()
  const slow = (seconds: number, picture: number) =>
    act(async () => {
      for (let i = 0; i < seconds / picture; i++) {
        now += picture * 1000
        frame?.(now)
      }
    })
  game.calls.limits.length = 0
  const slowed: boolean[] = []
  camera.slowDown = (on) => void slowed.push(on)
  await slow(3, 1 / 60)
  expect(game.calls.limits).toEqual([])
  await slow(9, 0.04)
  expect(game.calls.limits[0]).toBe(1280)
  // The camera is the last thing to save on
  await slow(20, 0.04)
  expect(slowed[0]).toBe(false)
  expect(slowed).toContain(true)
  const { length } = game.calls.limits
  await slow(12, 1 / 60)
  expect(game.calls.limits).toHaveLength(length)
})

test('a strip that cannot be made does not end the visit', async () => {
  const reported = vi.fn()
  vi.stubGlobal('reportError', reported)
  game.modules.prepareStrip = async () => Promise.reject(new Error('broken on purpose'))
  await boothRound()
  await endRound()
  await run(2.6 + 10)
  await endRound()
  await run(3.6 + 6.1)
  expect(screen()).toBe('strip')
  expect(text()).toContain('You22')
  expect(text()).not.toContain('Scan to save')
  expect(reported).toHaveBeenCalled()
  await run(25)
  expect(screen()).toBe('home')
})

test('the first click fills the screen, and later ones do not bring it back', async () => {
  const request = vi.fn(async () => {})
  document.documentElement.requestFullscreen = request
  vi.stubGlobal('screen', { height: innerHeight + 200 })
  await open('#/')
  await act(async () => void document.body.click())
  await act(async () => void document.body.click())
  expect(request).toHaveBeenCalledTimes(1)
})
