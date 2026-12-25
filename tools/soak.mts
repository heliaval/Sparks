/**
 * Plays visit after visit at the booth in the finished build, with the second screen open, and notes after each one what a long day could wear out.
 *
 *   node --experimental-strip-types --disable-warning=ExperimentalWarning tools/soak.mts --minutes 120
 *   ... --only midnight       the date changes on Home, in a round and at the strip
 *   ... --only stored         a visit with 320 games of today, and as many of each of the three days before, already stored. The oldest day has to go
 *   ... --kinds two,nobody    only these visits, in this order
 *   ... --report <file>       prints the table of an earlier run again
 *   ... --out <folder>        where the numbers go, otherwise generated/soak
 *
 * Headless, with drawn people. The computer's own camera is never opened. One line of JSON per visit, so a run that is cut off keeps what it has.
 */
import { execFile } from 'node:child_process'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import type { Page } from 'playwright-core'
import type { Screen } from '../src/contracts'
import { openApp } from '../e2e/browser.mts'
import { act, enter, leave, plugInCamera, raiseHand, unplugCamera, type Who } from '../e2e/people.mts'
import { arrive, LAPTOP, says } from '../e2e/visit.mts'
import { watchWorkers } from './perf.mts'

type Name = Screen['name']
const { values } = parseArgs({ options: { minutes: { type: 'string', default: '120' }, only: { type: 'string' }, kinds: { type: 'string' }, report: { type: 'string' }, out: { type: 'string' } } })
const folder = values.out ?? fileURLToPath(new URL('../generated/soak/', import.meta.url))
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const MB = 1024 * 1024
const ASKS = 'Raise a hand to play'
const UNPLUGGED = 'The camera is unplugged. Plug it back in.'
/** Longest seconds a screen may stay, from the plan and introSeconds, with one second to spare. The photo booth also stays while the strip is made. */
const LIMITS: Partial<Record<Name, number>> = { joining: 8.5, intro: 12.2, round: 31, roundEnd: 4.5, posing: 7.5, strip: 26 }

/* ---------- In the page ---------- */

interface Shown {
  name: Name
  at: number
  seconds: number
  frames: number
  /** Longest time between two pictures in ms, and how many took over 34. */
  longest: number
  late: number
  outlines: number
  /** Pixels across the canvas: fewer than the window has when the computer has to save. */
  width: number
  /** Seconds in which the tab spoke of the camera. */
  trouble: number
}
type Watched = Window & { soak: { screens: Shown[]; workers: number; news: string[]; shift: number } }

/** Runs in both windows before the app, and may use nothing from outside. */
function watch() {
  const soak: Watched['soak'] = { screens: [], workers: 0, news: [], shift: 0 }
  Object.assign(window, { soak })
  const { now } = Date
  Date.now = () => now() + soak.shift
  window.Worker = class extends Worker {
    constructor(address: string | URL, options?: WorkerOptions) {
      super(address, options)
      const which = String(address).includes('faces') ? 'faces' : 'people'
      const note = (what: string) => soak.news.push(`${which} ${what} at ${(performance.now() / 1000).toFixed(1)} s, on ${soak.screens.at(-1)?.name}`)
      soak.workers++
      note('worker started')
      const { terminate } = this
      this.terminate = () => {
        note('worker ended')
        terminate.call(this)
      }
      this.addEventListener('error', ({ message }) => note(`worker failed: ${message}`))
      this.addEventListener('message', ({ data }) => {
        if (data?.type === 'lost' || data?.type === 'ready') note(`worker said "${data.type}"`)
        const shown = soak.screens.at(-1)
        if (shown && data?.type === 'result' && data.usable === 'yes') shown.outlines++
      })
    }
  }
  let last = performance.now()
  const look = (time: number) => {
    requestAnimationFrame(look)
    const name = document.querySelector<HTMLElement>('[data-screen]')?.dataset.screen as Name | undefined
    if (name) {
      if (name !== soak.screens.at(-1)?.name) soak.screens.push({ name, at: time / 1000, seconds: 0, frames: 0, longest: 0, late: 0, outlines: 0, width: document.querySelector('canvas')?.width ?? 0, trouble: 0 })
      const shown = soak.screens.at(-1)!
      const gap = time - last
      shown.frames++
      shown.seconds = time / 1000 - shown.at
      shown.longest = Math.max(shown.longest, gap)
      if (gap > 34) shown.late++
      if (document.querySelector('[role=status]')?.textContent?.includes('camera')) shown.trouble += gap / 1000
    }
    last = time
  }
  requestAnimationFrame(look)
}

/* ---------- Opening ---------- */

const run = promisify(execFile)

async function openBooth() {
  // Codes for phones are part of the strip screen
  process.env.VITE_PUBLIC_URL ??= 'https://sparks.example/'
  const app = await openApp({ built: true, route: '#/booth', camera: 'people', viewport: LAPTOP, before: watch, flags: ['--autoplay-policy=no-user-gesture-required'] })
  const { page, context } = app
  /** What the app says when a part of it stops. The model's library reports its ordinary steps as warnings. */
  const warnings: string[] = []
  context.on('console', (message) => {
    if (message.type() === 'warning' && !/^([IW]\d{4} |INFO:)/.test(message.text())) warnings.push(message.text().slice(0, 300))
  })
  // A window of its own that the game knows nothing of, as when staff opens it. A tab would cover the game.
  const [board] = await Promise.all([context.waitForEvent('page'), page.evaluate(() => void open('#/board', '_blank', 'noopener,popup,width=1280,height=720'))])
  const devtools = await context.newCDPSession(page)
  const boardTools = await context.newCDPSession(board)
  const system = await context.browser()!.newBrowserCDPSession()
  const workerHeap = await watchWorkers(devtools)
  for (const tools of [devtools, boardTools]) await tools.send('Performance.enable')

  /** Everything after a full clean-up. */
  async function memory() {
    const read = async (tools: typeof devtools) => {
      await tools.send('HeapProfiler.collectGarbage')
      // What was only waiting to be told of its end goes with the second one
      await wait(300)
      await tools.send('HeapProfiler.collectGarbage')
      const { metrics } = await tools.send('Performance.getMetrics')
      const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? NaN
      return { heap: metric('JSHeapUsedSize') / MB, nodes: metric('Nodes'), listeners: metric('JSEventListeners'), audio: metric('AudioHandlers'), buffers: metric('ArrayBufferContents') }
    }
    const game = await read(devtools)
    const second = await read(boardTools)
    const workers = (await workerHeap()) / MB
    const { processInfo } = await system.send('SystemInfo.getProcessInfo')
    const { stdout } = await run('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${processInfo.map(({ id }) => id).join()} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.PrivateMemorySize64) $($_.HandleCount)" }`])
    const sizes = new Map(stdout.trim().split(/\r?\n/).map((line) => line.split(' ').map(Number)).map(([id, size, handles]) => [id!, { size: size! / MB, handles: handles! }]))
    // The game's process is the one that worked most
    const busiest = (type: string, nth = 0) => sizes.get(processInfo.filter((entry) => entry.type === type).sort((a, b) => b.cpuTime - a.cpuTime)[nth]?.id ?? 0)
    return { ...game, workers, board: second, gameProcess: busiest('renderer')?.size, boardProcess: busiest('renderer', 1)?.size, graphics: busiest('GPU')?.size, handles: busiest('renderer')?.handles, processes: processInfo.length }
  }

  /** Scores in the storage, and whether both windows show the best five of today. */
  async function stored() {
    const scores = await page.evaluate(() => {
      const keys = Object.keys(localStorage)
      const two = (value: number) => String(value).padStart(2, '0')
      const today = new Date(Date.now())
      const start = `sparks:score:${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}:`
      const games = keys.filter((key) => key.startsWith('sparks:score:'))
      const entries = games.filter((key) => key.startsWith(start)).flatMap((key) => JSON.parse(localStorage[key]!) as { number: number; score: number; at: number }[])
      const best = entries.sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 5).map(({ number, score }) => `Player #${number}${score}`)
      const numbers = entries.map(({ number }) => number)
      return { games: games.length, days: new Set(games.map((key) => key.slice(13, 23))).size, today: entries.length, highest: Math.max(0, ...numbers), twice: numbers.length - new Set(numbers).size, letters: keys.reduce((sum, key) => sum + key.length + localStorage[key]!.length, 0), best }
    })
    const lines = (from: Page) => from.locator('li').allTextContents()
    const [home, second] = [await lines(page), await lines(board)]
    const strip = await board.evaluate(() => {
      let sum = 0
      for (const letter of document.querySelector<HTMLCanvasElement>('[aria-label="Photo strip"] canvas')?.toDataURL() ?? '') sum = (sum * 31 + letter.charCodeAt(0)) | 0
      return sum
    })
    return { ...scores, homeRight: home.join() === scores.best.slice(0, 3).join(), boardRight: second.join() === scores.best.join(), strip }
  }

  const chip = await page.evaluate(() => {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'none'
  })
  return { ...app, board, warnings, memory, stored, chip }
}
type Booth = Awaited<ReturnType<typeof openBooth>>

const shown = (page: Page) => page.evaluate(() => (window as unknown as Watched).soak.screens.map(({ name, at }) => ({ name, at })))
/** What was seen since the last time. Only the open screen stays, so the notes never grow. */
const takeScreens = (page: Page) =>
  page.evaluate(() => {
    const { soak } = window as unknown as Watched
    return { workers: soak.workers, news: soak.news.splice(0), visible: document.visibilityState, open: { ...soak.screens.at(-1)! }, screens: soak.screens.splice(0, soak.screens.length - 1) }
  })

/* ---------- Visits ---------- */

/** What happened in one visit, besides what the pages measure. */
interface Notes {
  /** Seconds from the wish to raise a hand to the answer of the game, for each player. */
  joins: number[]
  /** Hands that had to be raised once more. */
  again: number
  faults: string[]
}

/** Raises a hand until the game answers, up to three times, as people do. */
async function raise(page: Page, who: Who, answer: (timeout: number) => Promise<unknown>, notes: Notes) {
  for (let tries = 0; tries < 3; tries++) {
    const start = Date.now()
    let answered = true
    await raiseHand(page, who, () => answer(tries ? 8000 : 7000).catch(() => (answered = false)))
    if (answered) return void notes.joins.push((Date.now() - start) / 1000)
    notes.again++
    await wait(1500)
  }
  throw new Error(`${who} raised a hand three times without an answer`)
}
const joinFirst = (page: Page, who: Who, notes: Notes) => raise(page, who, (timeout) => arrive(page, 'joining', timeout), notes)
/** The second one can miss the time to join: then the first one plays alone, which is noted and no fault of the flow. */
async function joinSecond(page: Page, who: Who, notes: Notes) {
  const start = Date.now()
  await raiseHand(page, who, () => says(page, 'Get ready', 5500).then(() => notes.joins.push((Date.now() - start) / 1000), () => notes.faults.push(`${who} could not join as the second player`)))
}

/** Plays until a screen opens. `on` is told of each new screen and how many of its kind there were. */
async function play(page: Page, goal: Name, people: Who[], skip: boolean, on: (screen: Name, nth: number) => Promise<void> | void = () => {}) {
  const from = (await shown(page)).at(-1)!.at
  const count: Partial<Record<Name, number>> = {}
  let done = 0
  for (const end = Date.now() + 230_000; Date.now() < end; await wait(100)) {
    const screens = (await shown(page)).filter(({ at }) => at >= from)
    for (const { name } of screens.slice(done)) {
      done++
      await on(name, (count[name] = (count[name] ?? 0) + 1))
      if (name === goal) return
      if (name === 'home') throw new Error(`Home opened before "${goal}"`)
      if (name === 'intro' && skip) {
        await wait(700)
        await raiseHand(page, people[0]!, () => arrive(page, 'round', 15_000))
      }
      if (name === 'round') for (const who of people) await act(page, who, 'sweep', 28)
    }
  }
  throw new Error(`"${goal}" did not open`)
}

const EVERYBODY = ['left', 'right', 'backLeft', 'backRight'] as const

/** The kinds of visit, in the order they come. `turn` counts the times the list was gone through. */
const VISITS: Record<string, (booth: Booth, notes: Notes, turn: number) => Promise<void>> = {
  async two({ page }, notes) {
    for (const who of ['left', 'right', 'backLeft'] as const) await enter(page, who)
    await says(page, ASKS)
    await joinFirst(page, 'left', notes)
    await joinSecond(page, 'right', notes)
    await play(page, 'strip', ['left', 'right'], true)
    await wait(4000)
  },
  async passersby({ page }) {
    for (let i = 0; i < 4; i++) {
      const who = i % 2 ? 'backLeft' : 'backRight'
      await enter(page, who)
      await wait(2500)
      await act(page, who, (['wave', 'phone', 'scratch', 'still'] as const)[i]!, 5)
      await wait(5500)
      await leave(page, who)
      await wait(2500)
    }
    if ((await shown(page)).at(-1)!.name !== 'home') throw new Error('passersby started a game')
  },
  async alone({ page }, notes, turn) {
    const who = turn % 2 ? 'right' : 'left'
    await enter(page, who)
    await says(page, ASKS)
    await joinFirst(page, who, notes)
    await play(page, 'strip', [who], false)
    // Stays until the strip goes by itself
    await arrive(page, 'home', 30_000)
  },
  async nextGame({ page }, notes) {
    for (const who of ['left', 'right'] as const) await enter(page, who)
    await says(page, ASKS)
    await joinFirst(page, 'left', notes)
    await joinSecond(page, 'right', notes)
    await play(page, 'strip', ['left', 'right'], true)
    await says(page, ASKS)
    await wait(500)
    await joinFirst(page, 'right', notes)
    await joinSecond(page, 'left', notes)
    await play(page, 'strip', ['left', 'right'], true)
    await wait(2000)
  },
  async nobody() {
    await wait(60_000)
  },
  async oneLeaves({ page }, notes, turn) {
    for (const who of ['left', 'right'] as const) await enter(page, who)
    await says(page, ASKS)
    await joinFirst(page, 'right', notes)
    await joinSecond(page, 'left', notes)
    const back = turn % 2 === 0
    await play(page, 'strip', ['right', 'left'], true, async (screen, nth) => {
      if (screen !== 'round' || nth !== 1) return
      await wait(6000)
      await leave(page, 'left')
      if (!back) return
      await wait(6000)
      await enter(page, 'left')
    })
    await wait(3000)
  },
  async unplugged({ page }, notes, turn) {
    const where = (['round', 'posing', 'intro', 'home', 'strip', 'joining'] as const)[turn % 6]!
    const pull = async (seconds: number) => {
      await unplugCamera(page)
      if (where !== 'strip') await says(page, UNPLUGGED, 5000)
      await wait(seconds * 1000)
      await plugInCamera(page)
    }
    for (const who of ['left', 'right'] as const) await enter(page, who)
    await says(page, ASKS)
    if (where === 'home') {
      await pull(20)
      await says(page, ASKS)
      await wait(1000)
    }
    await joinFirst(page, 'left', notes)
    if (where === 'joining') await pull(3)
    await joinSecond(page, 'right', notes)
    await play(page, 'strip', ['left', 'right'], where !== 'intro', async (screen, nth) => {
      if (screen !== where || nth !== 1 || where === 'joining') return
      await wait(1500)
      await pull(4)
    })
    await wait(3000)
  },
  async allLeave({ page }, notes, turn) {
    for (const who of ['left', 'right'] as const) await enter(page, who)
    await says(page, ASKS)
    await joinFirst(page, 'left', notes)
    await joinSecond(page, 'right', notes)
    await play(page, (['round', 'intro', 'posing', 'roundEnd'] as const)[turn % 4]!, ['left', 'right'], true)
    await wait(1500)
  },
}
const GAMES: Record<string, number> = { two: 1, alone: 1, nextGame: 2, oneLeaves: 1, unplugged: 1 }

function busy() {
  const times = cpus().map((core) => core.times)
  const idle = times.reduce((sum, core) => sum + core.idle, 0)
  return { idle, all: times.reduce((sum, core) => sum + core.idle + core.user + core.sys + core.irq + core.nice, 0) }
}

/** One visit from an empty Home to an empty Home, and everything measured in it. */
async function visit(booth: Booth, kind: string, turn: number, started: number, lastStrip = 0) {
  const { page, errors, warnings, outside } = booth
  const notes: Notes = { joins: [], again: 0, faults: [] }
  const known = errors.length
  const load = busy()
  const from = Date.now()
  try {
    await VISITS[kind]!(booth, notes, turn)
  } catch (error) {
    notes.faults.push(String(error).split('\n')[0]!)
    await page.screenshot({ path: join(folder, `fault-${from}.png`) }).catch(() => {})
  }
  // Everybody goes home, whatever happened
  await plugInCamera(page)
  for (const who of EVERYBODY) await leave(page, who)
  try {
    await arrive(page, 'home', 45_000)
    await says(page, 'Come closer', 20_000)
  } catch {
    notes.faults.push('STUCK: Home did not come back by itself, the page was loaded again')
    await page.screenshot({ path: join(folder, `stuck-${from}.png`) }).catch(() => {})
    await page.reload()
    await says(page, 'Come closer', 40_000)
  }
  // The second screen hears of new scores at once, the list on Home takes a picture
  await wait(1500)
  const { screens, workers, news, visible, open } = await takeScreens(page)
  const end = busy()
  const memory = await booth.memory()
  const stored = await booth.stored()
  // The pause of the clean-up belongs to nobody
  await page.evaluate(() => Object.assign((window as unknown as Watched).soak.screens.at(-1)!, { longest: 0, late: 0 }))

  for (const { name, seconds, trouble } of screens) if (seconds - trouble > (LIMITS[name] ?? Infinity)) notes.faults.push(`${name} stood for ${seconds.toFixed(1)} s, limit ${LIMITS[name]} (camera away for ${trouble.toFixed(1)})`)
  if (visible !== 'visible') notes.faults.push('the game window was hidden')
  if (!stored.homeRight) notes.faults.push('Home does not show the best of today')
  if (!stored.boardRight) notes.faults.push('the second screen does not show the best of today')
  if (stored.twice) notes.faults.push('two players have the same number')
  const played = screens.filter(({ name }) => name === 'strip').length
  if (played !== (GAMES[kind] ?? 0)) notes.faults.push(`${played} strips, expected ${GAMES[kind] ?? 0}`)
  if (played && stored.strip === lastStrip) notes.faults.push('the second screen still shows the strip before')
  const line = { kind, minutes: (from - started) / 60_000, seconds: (Date.now() - from) / 1000, ...notes, errors: errors.slice(known), outside: outside.length, cpu: 1 - (end.idle - load.idle) / (end.all - load.all), workers, news: [...news, ...warnings.splice(0)], memory, stored, screens, open }
  return line
}
type Visit = Awaited<ReturnType<typeof visit>>

/* ---------- Report ---------- */

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN
const most = (list: number[]) => (list.length ? Math.max(...list) : NaN)

function report(visits: Visit[]) {
  const end = visits.at(-1)!.minutes + visits.at(-1)!.seconds / 60
  const [first, last] = [visits.filter(({ minutes }) => minutes < end / 4), visits.filter(({ minutes }) => minutes >= (end * 3) / 4)]
  const rounds = (list: Visit[]) => list.flatMap(({ screens }) => screens.filter(({ name, seconds }) => name === 'round' && seconds > 3))
  const rows: [string, (list: Visit[]) => number][] = [
    ['visits', (list) => list.length],
    ['page heap, MB, median', (list) => median(list.map(({ memory }) => memory.heap))],
    ['workers heap, MB, median', (list) => median(list.map(({ memory }) => memory.workers))],
    ['second screen heap, MB, median', (list) => median(list.map(({ memory }) => memory.board.heap))],
    ['game process, MB, median', (list) => median(list.map(({ memory }) => memory.gameProcess ?? NaN))],
    ['second screen process, MB, median', (list) => median(list.map(({ memory }) => memory.boardProcess ?? NaN))],
    ['graphics process, MB, median', (list) => median(list.map(({ memory }) => memory.graphics ?? NaN))],
    ['Windows handles of the game, median', (list) => median(list.map(({ memory }) => memory.handles ?? NaN))],
    ['DOM nodes, median', (list) => median(list.map(({ memory }) => memory.nodes))],
    ['DOM nodes second screen, median', (list) => median(list.map(({ memory }) => memory.board.nodes))],
    ['listeners, median', (list) => median(list.map(({ memory }) => memory.listeners))],
    ['audio nodes, median', (list) => median(list.map(({ memory }) => memory.audio))],
    ['array buffers, median', (list) => median(list.map(({ memory }) => memory.buffers))],
    ['workers started since opening, at the end', (list) => list.at(-1)!.workers],
    ['rounds', (list) => rounds(list).length],
    ['longest gap in a round, ms, median', (list) => median(rounds(list).map(({ longest }) => longest))],
    ['longest gap in a round, ms, worst', (list) => most(rounds(list).map(({ longest }) => longest))],
    ['rounds with a gap over 34 ms', (list) => rounds(list).filter(({ late }) => late > 0).length],
    ['pictures a second in rounds, median', (list) => median(rounds(list).map(({ frames, seconds }) => frames / seconds))],
    ['outlines a second in rounds, median', (list) => median(rounds(list).map(({ outlines, seconds, trouble }) => outlines / (seconds - trouble)))],
    ['outlines a second in rounds, least', (list) => -most(rounds(list).map(({ outlines, seconds, trouble }) => -outlines / (seconds - trouble)))],
    ['raised hand to joining, s, median', (list) => median(list.flatMap(({ joins }) => joins))],
    ['raised hand to joining, s, worst', (list) => most(list.flatMap(({ joins }) => joins))],
    ['hands raised once more', (list) => list.reduce((sum, { again }) => sum + again, 0)],
    ['processor busy, whole computer, %', (list) => 100 * median(list.map(({ cpu }) => cpu))],
    ['page errors', (list) => list.reduce((sum, { errors }) => sum + errors.length, 0)],
    ['visits with a fault', (list) => list.filter(({ faults }) => faults.length).length],
    ['stored games, at the end', (list) => list.at(-1)!.stored.games],
    ['localStorage, letters, at the end', (list) => list.at(-1)!.stored.letters],
  ]
  console.log(`\n${visits.length} visits in ${end.toFixed(1)} minutes`)
  console.log(`${'first quarter'.padStart(56)}${'last quarter'.padStart(14)}`)
  for (const [name, value] of rows) console.log(name.padEnd(43) + [first, last].map((list) => (list.length ? value(list).toFixed(2) : '-').padStart(13)).join(' '))
  for (const { kind, minutes, faults, errors } of visits) if (faults.length + errors.length) console.log(`${minutes.toFixed(1)} min, ${kind}: ${[...faults, ...errors].join(' | ')}`)
}

/* ---------- Runs ---------- */

async function soak(minutes: number, file: string) {
  const booth = await openBooth()
  const { page, chip, close } = booth
  const visits: Visit[] = []
  try {
    console.log(`${file}\nGraphics: ${chip}`)
    await says(page, 'Come closer', 40_000)
    const started = Date.now()
    const kinds = values.kinds?.split(',') ?? Object.keys(VISITS)
    for (let i = 0; Date.now() - started < minutes * 60_000; i++) {
      const line = await visit(booth, kinds[i % kinds.length]!, Math.floor(i / kinds.length), started, visits.at(-1)?.stored.strip)
      visits.push(line)
      await appendFile(file, JSON.stringify(line) + '\n')
      const gaps = line.screens.filter(({ name }) => name === 'round').map(({ longest }) => longest.toFixed(0))
      console.log(`${line.minutes.toFixed(1).padStart(6)} ${line.kind.padEnd(10)} heap ${line.memory.heap.toFixed(2)} workers ${line.memory.workers.toFixed(2)} process ${line.memory.gameProcess?.toFixed(0)} nodes ${line.memory.nodes} audio ${line.memory.audio} gaps ${gaps.join(' ')} joins ${line.joins.map((join) => join.toFixed(1)).join(' ')} ${[...line.faults, ...line.errors, ...line.news].join(' | ')}`)
    }
  } finally {
    await close()
  }
  report(visits)
}

/** Moves the clock of both windows. */
const setClock = async ({ page, board }: Booth, day: number, hours: number, minutes: number, seconds: number) => {
  for (const window_ of [page, board])
    await window_.evaluate(([day, hours, minutes, seconds]) => {
      const { soak } = window as unknown as Watched
      soak.shift = 0
      const real = new Date(Date.now())
      soak.shift = new Date(real.getFullYear(), real.getMonth(), real.getDate() + day!, hours, minutes, seconds).getTime() - real.getTime()
    }, [day, hours, minutes, seconds])
}
const texts = async ({ page, board }: Booth) => ({ home: await page.locator('li').allTextContents(), board: await board.locator('main').textContent() })

/** Reads the lists until the day before is gone, at most 40 seconds. */
async function newDay(booth: Booth) {
  const start = Date.now()
  while (Date.now() - start < 40_000) {
    const { home, board } = await texts(booth)
    if (!home.length && board?.includes('No scores yet today')) return `both lists empty ${((Date.now() - start) / 1000).toFixed(0)} s after midnight`
    await wait(500)
  }
  return `NOT EMPTY after 40 s: ${JSON.stringify(await texts(booth))}`
}

async function midnight() {
  const booth = await openBooth()
  const { page, board } = booth
  const say = async (what: string) => console.log(what, JSON.stringify(await booth.stored()), JSON.stringify(await texts(booth)))
  const shoot = async (name: string) => {
    await page.screenshot({ path: join(folder, `${name}.png`) })
    await board.screenshot({ path: join(folder, `${name}-board.png`) })
  }
  const notes: Notes = { joins: [], again: 0, faults: [] }
  const game = async (on: (screen: Name, nth: number) => Promise<void> | void) => {
    await enter(page, 'left')
    await says(page, ASKS)
    await joinFirst(page, 'left', notes)
    await play(page, 'strip', ['left'], true, on)
  }
  const goHome = async () => {
    await leave(page, 'left')
    await says(page, 'Come closer', 40_000)
    await wait(1500)
  }
  try {
    await says(page, 'Come closer', 40_000)
    await setClock(booth, 0, 23, 40, 0)
    await game(() => {})
    await goHome()
    await say('day 0, after a game')
    await setClock(booth, 0, 23, 59, 59)
    await wait(1000)
    console.log('Midnight on Home:', await newDay(booth))

    await setClock(booth, 1, 23, 59, 0)
    await game(async (screen, nth) => {
      if (screen !== 'round' || nth !== 1) return
      await setClock(booth, 1, 23, 59, 50)
      await wait(12_000)
    })
    await wait(3000)
    await shoot('midnight-round')
    await say('Midnight in a round: at the strip')
    await goHome()
    await say('back on Home')

    await setClock(booth, 2, 12, 0, 0)
    await game(async (screen) => {
      if (screen === 'roundEnd') await setClock(booth, 2, 23, 59, 45)
    })
    await wait(1000)
    await say('Midnight at the strip: before')
    await wait(14_000)
    await shoot('midnight-strip')
    await say('14 s later')
    // The next one starts from this strip
    await joinFirst(page, 'left', notes)
    await play(page, 'strip', ['left'], true)
    await wait(3000)
    await say('the first game of day 3')
    await goHome()
    await say('day 3, on Home')
    // Later days push out day 0
    console.log('Notes:', JSON.stringify(notes), 'errors:', JSON.stringify(booth.errors))
    console.log('Longest per screen:', JSON.stringify((await takeScreens(page)).screens.map(({ name, seconds }) => [name, Number(seconds.toFixed(1))])))
  } finally {
    await booth.close()
  }
}

/** A day of 320 games for two, and three such days before it: one more than is kept. */
async function manyStored(file: string) {
  const booth = await openBooth()
  const { page, board } = booth
  try {
    await page.evaluate(() => {
      const two = (value: number) => String(value).padStart(2, '0')
      for (let day = 0; day < 4; day++) {
        const date = new Date(Date.now() - day * 86_400_000)
        for (let i = 0; i < 320; i++) {
          const id = `seed${day}-${i}-${Math.floor(Math.random() * 1e9).toString(36)}`
          const at = date.getTime() - (320 - i) * 1000
          const entries = [0, 1].map((side) => ({ id: `${id}-${side}`, number: i * 2 + side + 1, side, score: 20 + ((i * 7 + side * 13) % 60), at }))
          localStorage.setItem(`sparks:score:${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}:${id}`, JSON.stringify(entries))
        }
      }
    })
    await page.reload()
    await board.reload()
    await says(page, 'Come closer', 40_000)
    const started = Date.now()
    for (const kind of ['two', 'nextGame']) {
      const line = await visit(booth, kind, 0, started)
      await appendFile(file, JSON.stringify(line) + '\n')
      console.log(kind, JSON.stringify({ ...line, screens: line.screens.map(({ name, longest, late, seconds }) => `${name} ${seconds.toFixed(1)} s, gap ${longest.toFixed(0)}, late ${late}`) }, null, 1))
      if (kind === 'two') await page.screenshot({ path: join(folder, 'stored-home.png') })
    }
    await board.screenshot({ path: join(folder, 'stored-board.png') })
  } finally {
    await booth.close()
  }
}

if (values.report) report((await readFile(values.report, 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as Visit))
else {
  await mkdir(folder, { recursive: true })
  const file = join(folder, `${values.only ?? 'soak'}-${Date.now()}.jsonl`)
  if (values.only === 'midnight') await midnight()
  else if (values.only === 'stored') await manyStored(file)
  else await soak(Number(values.minutes), file)
}
