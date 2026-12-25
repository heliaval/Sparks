/**
 * Measures how smoothly the finished app runs, in Chrome with a simulated camera, from Home through whole games to the strip.
 *
 *   npm run perf                          a normal run, a run with the page's thread four times slower, and the start
 *   npm run perf -- --only play           one of: play, weak, start
 *   npm run perf -- --rounds 5            more rounds, for memory
 *   npm run perf -- --profile             also the most expensive functions (the measuring then costs a little itself)
 *   npm run perf -- --keep before         keeps the build as generated/perf/before
 *   npm run perf -- --build before        measures a build that was kept
 *   npm run perf -- --compare before,after --pairs 3     alternating runs of two kept builds, for a computer that is busy with other things
 *   npm run perf -- --prove               makes trouble on purpose and checks that each kind is found
 *   npm run perf -- --headless            without a window
 *   npm run perf -- --trace               keeps the trace of the last run as generated/perf/trace.json, for Chrome's performance panel
 *
 * All numbers also go to generated/perf/*.json. The computer's own camera is never opened.
 */
import { execFile } from 'node:child_process'
import { mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { chromium, type CDPSession, type Page } from 'playwright-core'
import { build, preview, type Plugin } from 'vite'
import { CHROME, castScene, makeClip, visitScene, type Clip } from './fake-camera.mts'
import { probe, type ProbeLog, type ProbeOptions, type Trouble } from './perf/probe.mts'
import { summarize, spread, type Loads, type Range, type ScreenNumbers } from './perf/summary.mts'
import { eventReader, namer, type TraceEvent } from './perf/trace.mts'

/* What this tool knows about the app. Change it here when the flow changes. */
const ROUTE = '#/booth'
/** The screen on which a game is over. A raised hand there starts the next one, so nothing needs a click. */
const LAST = 'strip'
/** How long it is watched: until all of it is out and most of the confetti has flown. */
const LAST_SECONDS = 4.8
const ROUND = 'round'
/** What the tab says once somebody can start a game. */
const ASKS = 'Raise a hand to play'
/** Two people who play one game after the other. */
const SCENE = visitScene()
/** For the start: somebody is there from the first picture. */
const START_SCENE = visitScene({ alone: true })
/** Longest wait for the next screen. */
const STUCK = 60_000

/** From "Speed" in docs/plans/2026-12-24-polish.md, and one for memory. */
const LIMITS = { scriptMedian: 6, scriptP95: 8, gap: 34, task: 50, age: 100, answers: 15, growth: 1 }

const root = fileURLToPath(new URL('..', import.meta.url))
const folder = join(root, 'generated', 'perf')
/** The laptop's screen: 1920 by 1080 pixels at 125%. */
const SCREEN = { viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 }
const run = promisify(execFile)
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const shared = { root, configFile: join(root, 'vite.config.mts'), logLevel: 'warn' as const }
const buildFolder = (name: string) => {
  if (!/^[\w-]+$/.test(name)) throw new Error('A build name takes letters, digits, - and _')
  return join(folder, name)
}

async function makeBuild(name: string) {
  process.env.NODE_ENV = 'production'
  // Codes for phones are part of the last screen
  process.env.VITE_PUBLIC_URL ??= 'https://sparks.example/'
  await build({ ...shared, build: { outDir: buildFolder(name), emptyOutDir: true, sourcemap: 'hidden' } })
}

interface Loaded {
  file: string
  at: number
  bytes: number
  gzip: number
  /** Asked for by the part that stores the app for use without a network. */
  forOffline: boolean
}

async function serve(name: string) {
  const outDir = buildFolder(name)
  await stat(join(outDir, 'index.html')).catch(() => {
    throw new Error(`There is no build in ${outDir}`)
  })
  const asked: { file: string; at: number; forOffline: boolean }[] = []
  const listen: Plugin = {
    name: 'perf-requests',
    configurePreviewServer(server) {
      server.middlewares.use((request, _, next) => {
        const file = decodeURIComponent(request.url!.split('?')[0]!).slice(1) || 'index.html'
        asked.push({ file, at: Date.now(), forOffline: String(request.headers.referer).endsWith('sw.js') })
        next()
      })
    },
  }
  const server = await preview({ ...shared, plugins: [listen], build: { outDir }, preview: { port: 0, strictPort: false, host: '127.0.0.1' } })
  const { port } = server.httpServer.address() as AddressInfo
  const loaded = () =>
    Promise.all(
      asked.map(async ({ file, at, forOffline }): Promise<Loaded> => {
        const content = await readFile(join(outDir, file)).catch(() => Buffer.alloc(0))
        return { file, at, forOffline, bytes: content.length, gzip: gzipSync(content).length }
      }),
    )
  return { url: `http://127.0.0.1:${port}/`, asked, loaded, close: () => server.close() }
}

/* ---------- Chrome ---------- */

interface Options {
  build: string
  clip: Clip
  headless: boolean
  probe: ProbeOptions
}

async function openChrome({ build, clip, headless, probe: options }: Options) {
  const server = await serve(build)
  const browser = await chromium
    .launch({
      executablePath: CHROME,
      headless,
      // Without it Chrome draws on the processor only when it has to, as for a visitor
      ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
      args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${clip.file}`],
    })
    .catch(async (error: unknown) => {
      await server.close()
      throw error
    })
  const close = async () => {
    await browser.close()
    await server.close()
  }
  try {
    const context = await browser.newContext(headless ? SCREEN : { viewport: null })
    const errors: string[] = []
    context.on('weberror', (error) => errors.push(String(error.error())))
    context.on('console', (message) => {
      // The model's library reports its ordinary steps as warnings
      if ((message.type() === 'error' || message.type() === 'warning') && !/^([IW]\d{4} |INFO:)/.test(message.text())) errors.push(message.text())
    })
    const page = await context.newPage()
    const system = await browser.newBrowserCDPSession()
    const devtools = await context.newCDPSession(page)
    if (!headless) {
      const { windowId } = await devtools.send('Browser.getWindowForTarget')
      await devtools.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } })
    }
    await page.addInitScript({ content: `(${probe})(${JSON.stringify(options)})\n//# sourceURL=perf-probe.js` })
    return { browser, page, system, devtools, server, errors, close }
  } catch (error) {
    await close()
    throw error
  }
}

/** Which chip draws, asked in the same browser. */
async function machine(page: Page) {
  return page.evaluate(() => {
    const context = new OffscreenCanvas(1, 1).getContext('webgl2')
    const info = context?.getExtension('WEBGL_debug_renderer_info')
    const chip = context && info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'none'
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return { chip, pixels: `${Math.round(innerWidth * devicePixelRatio)} by ${Math.round(innerHeight * devicePixelRatio)}` }
  })
}

const CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', 'devtools.timeline.frame', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'v8.execute']

async function startTrace(system: CDPSession, profile: boolean) {
  const includedCategories = profile ? [...CATEGORIES, 'disabled-by-default-v8.cpu_profiler'] : CATEGORIES
  await system.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories, excludedCategories: ['*'] } })
  return async () => {
    const done = new Promise<{ stream?: string; dataLossOccurred: boolean }>((resolve) => system.once('Tracing.tracingComplete', resolve))
    await system.send('Tracing.end')
    const { stream, dataLossOccurred } = await done
    return async () => {
      const reader = eventReader()
      const letters = new TextDecoder()
      for (let end = false; !end; ) {
        const part = await system.send('IO.read', { handle: stream!, size: 4 << 20 })
        reader.add(part.base64Encoded ? letters.decode(Buffer.from(part.data, 'base64'), { stream: true }) : part.data)
        end = part.eof
      }
      await system.send('IO.close', { handle: stream! })
      return { events: reader.events, lost: dataLossOccurred }
    }
  }
}

/** Heaps of the page's workers. They are separate from the page's own. */
export async function watchWorkers(devtools: CDPSession) {
  const workers = new Set<string>()
  let id = 0
  const waiting = new Map<number, (result: { usedSize?: number }) => void>()
  devtools.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
    if (targetInfo.type === 'worker') workers.add(sessionId)
  })
  devtools.on('Target.detachedFromTarget', ({ sessionId }) => workers.delete(sessionId))
  devtools.on('Target.receivedMessageFromTarget', ({ message }) => {
    const { id: answered, result } = JSON.parse(message)
    waiting.get(answered)?.(result ?? {})
    waiting.delete(answered)
  })
  await devtools.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false })
  const ask = (sessionId: string, method: string) =>
    Promise.race([
      new Promise<{ usedSize?: number }>((resolve) => {
        waiting.set(++id, resolve)
        void devtools.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params: {} }) }).catch(() => resolve({}))
      }),
      wait(3000).then(() => ({}) as { usedSize?: number }),
    ])
  return async () => {
    let sum = 0
    for (const worker of workers) {
      await ask(worker, 'HeapProfiler.collectGarbage')
      sum += (await ask(worker, 'Runtime.getHeapUsage')).usedSize ?? 0
    }
    return sum
  }
}

/* ---------- One run ---------- */

export interface Memory {
  /** MB after a full clean-up. `renderer` and `graphics` are what Windows counts for the two processes, and include everything outside JavaScript. */
  page: number
  worker: number
  renderer: number
  graphics: number
  elements: number
  listeners: number
}

export interface PlayResult {
  build: string
  mode: string
  chip: string
  pixels: string
  throttle: number
  trouble: Trouble[]
  profiled: boolean
  rounds: number
  finished: boolean
  traceLost: boolean
  methods: ProbeLog['methods']
  screens: Record<string, ScreenNumbers>
  functions: ReturnType<typeof summarize>['functions']
  memory: Memory[]
  growth: Memory | null
  errors: string[]
}

interface PlayOptions {
  build: string
  clip: Clip
  headless: boolean
  rounds: number
  throttle: number
  profile: boolean
  trouble?: Trouble[]
  /** Stops on this screen once there were enough rounds. Usually the strip. */
  until?: string
  /** Keeps the trace, for the performance panel of Chrome's developer tools. */
  trace?: boolean
}

const MB = 1024 * 1024

/** In parts, since all of it can be longer than the longest text. */
async function writeTrace(events: TraceEvent[]) {
  const file = await open(join(folder, 'trace.json'), 'w')
  await file.write('{"traceEvents":[')
  for (let i = 0; i < events.length; i += 10_000) await file.write((i ? ',' : '') + events.slice(i, i + 10_000).map((event) => JSON.stringify(event)).join())
  await file.write(']}')
  await file.close()
}

export async function play({ build: name, clip, headless, rounds, throttle, profile, trouble = [], until = LAST, trace = false }: PlayOptions): Promise<PlayResult> {
  const chrome = await openChrome({ build: name, clip, headless, probe: { trouble, asks: ASKS } })
  const { page, system, devtools, server } = chrome
  try {
    // Asked on an empty page, so it does not count
    const { chip, pixels } = await machine(page)
    const workerHeap = await watchWorkers(devtools)
    await devtools.send('Performance.enable')
    if (throttle > 1) await devtools.send('Emulation.setCPUThrottlingRate', { rate: throttle })

    const disturbed: Range[] = []
    const memory: Memory[] = []
    const loads: Loads[] = []
    const now = () => page.evaluate(() => performance.now())

    async function noteLoad() {
      const { processInfo } = await system.send('SystemInfo.getProcessInfo')
      const times = cpus().map((core) => core.times)
      const idle = times.reduce((sum, core) => sum + core.idle, 0)
      const all = times.reduce((sum, core) => sum + core.idle + core.user + core.sys + core.irq + core.nice, 0)
      loads.push({ at: await now(), all, busy: all - idle, own: processInfo.reduce((sum, { cpuTime }) => sum + cpuTime * 1000, 0) })
      return processInfo
    }

    async function noteMemory() {
      const start = await now()
      await devtools.send('HeapProfiler.collectGarbage')
      const { metrics } = await devtools.send('Performance.getMetrics')
      const metric = (wanted: string) => metrics.find((entry) => entry.name === wanted)?.value ?? NaN
      const worker = await workerHeap()
      const processes = await noteLoad()
      // The page's process is the one that worked most
      const busiest = (type: string) => processes.filter((entry) => entry.type === type).sort((a, b) => b.cpuTime - a.cpuTime)[0]?.id ?? 0
      const ids = [busiest('renderer'), busiest('GPU')]
      const { stdout } = await run('powershell', ['-NoProfile', '-Command', ...ids.map((id) => `(Get-Process -Id ${id}).PrivateMemorySize64;`)])
      const [renderer = NaN, graphics = NaN] = stdout.trim().split(/\s+/).map(Number)
      memory.push({ page: metric('JSHeapUsedSize') / MB, worker: worker / MB, renderer: renderer / MB, graphics: graphics / MB, elements: metric('Nodes'), listeners: metric('JSEventListeners') })
      disturbed.push({ start, end: (await now()) + 200 })
    }

    let played = 0
    let was = ''
    let over!: (finished: boolean) => void
    const ended = new Promise<boolean>((resolve) => (over = resolve))
    let stuck = setTimeout(() => over(false), STUCK)
    let busy: Promise<unknown> = Promise.resolve()
    let closing = false
    await page.exposeFunction('perfScreen', (screen: string) => {
      // The game goes on while the trace is being collected
      if (closing) return
      clearTimeout(stuck)
      stuck = setTimeout(() => over(false), STUCK)
      if (process.env.PERF_SCREENS) console.log(`  ${new Date().toISOString().slice(14, 23)} ${screen}`)
      const before = was
      was = screen
      if (before === ROUND) {
        played++
        // After the new screen has arrived
        busy = busy.then(() => wait(700)).then(noteMemory).catch((error: unknown) => void chrome.errors.push(`memory was not measured: ${error}`))
      }
      if (screen === until && played >= rounds) over(true)
    })

    const endTrace = await startTrace(system, profile)
    await page.goto(server.url + ROUTE)
    const timer = setInterval(() => void noteLoad().catch(() => {}), 1000)
    const finished = await ended
    clearTimeout(stuck)
    clearInterval(timer)
    // So the last screen also has something to measure
    if (finished) await wait(until === LAST ? LAST_SECONDS * 1000 : 1500)
    await busy
    closing = true
    const log = await page.evaluate(() => (window as unknown as { perfLog: () => ProbeLog }).perfLog())
    const readTrace = await endTrace()
    // Reading the trace takes a while, and the game would go on
    await page.goto('about:blank')
    const { events, lost } = await readTrace()
    if (trace) await writeTrace(events)
    const { screens, functions } = summarize({ log, events, name: namer(buildFolder(name)), disturbed, loads, trouble: trouble.length > 0 })

    // The first round still warms up
    const [first, last] = [memory[0], memory.at(-1)]
    const growth = memory.length > 2 && first && last ? (Object.fromEntries(Object.entries(first).map(([key, value]) => [key, (last[key as keyof Memory] - value) / (memory.length - 1)])) as unknown as Memory) : null
    return { build: name, mode: headless ? 'headless' : 'window', chip, pixels, throttle, trouble, profiled: profile, rounds: played, finished, traceLost: lost, methods: log.methods, screens, functions, memory, growth, errors: chrome.errors }
  } finally {
    await chrome.close()
  }
}

export interface StartResult {
  /** ms from opening the page. */
  firsts: Record<string, number>
  loaded: Loaded[]
}

/** Opens the app as a first visit and as a second one, and waits until the game asks for a hand. */
export async function start(name: string, clip: Clip, headless: boolean): Promise<StartResult[]> {
  const chrome = await openChrome({ build: name, clip, headless, probe: { trouble: [], asks: ASKS } })
  const { page, server } = chrome
  try {
    const visits: StartResult[] = []
    for (let visit = 0; visit < 2; visit++) {
      server.asked.length = 0
      await page.goto('about:blank')
      const opened = Date.now()
      await page.goto(`${server.url}#/`, { waitUntil: 'commit' })
      await page.waitForFunction(() => (window as unknown as { perfLog: () => ProbeLog }).perfLog().firsts['hand asked for'], undefined, { timeout: 40_000 })
      const firsts = await page.evaluate(() => {
        const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime
        return { ...(paint === undefined ? {} : { 'first words painted': paint }), ...(window as unknown as { perfLog: () => ProbeLog }).perfLog().firsts }
      })
      // The app is stored for use without a network, which the second visit then uses
      if (!visit) await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active), undefined, { timeout: 20_000 }).catch(() => {})
      visits.push({ firsts, loaded: (await server.loaded()).map((file) => ({ ...file, at: file.at - opened })) })
    }
    return visits
  } finally {
    await chrome.close()
  }
}

/* ---------- Report ---------- */

const f = (value: number, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : '-')
const four = ({ median, p95, p99, worst }: { median: number; p95: number; p99: number; worst: number }) => [median, p95, p99, worst].map((v) => f(v)).join(' / ')

function table(rows: string[][]) {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)))
  for (const row of rows) console.log(`  ${row.map((cell, i) => cell.padEnd(widths[i]!)).join('  ')}`.trimEnd())
}

function printPlay(result: PlayResult) {
  const { screens } = result
  const names = Object.keys(screens)
  console.log(`\n${result.throttle > 1 ? `The page's thread ${result.throttle} times slower` : 'Normal run'}: build ${result.build}, ${result.mode}, ${result.pixels}, ${result.chip}`)
  console.log(`  ${result.rounds} rounds${result.finished ? '' : ', STUCK before the end'}${result.traceLost ? ', PART OF THE TRACE IS LOST' : ''}. People found by: ${result.methods.map(({ name, at }) => `${name} from ${f(at / 1000)} s`).join(', ') || 'nothing seen'}`)
  if (result.trouble.length) console.log(`  Trouble on purpose: ${result.trouble.join(', ')}`)
  const line = (label: string, of: (numbers: ScreenNumbers) => string) => [label, ...names.map((name) => of(screens[name]!))]
  table([
    ['ms: median / 95% / 99% / worst', ...names],
    line('seconds measured', (s) => f(s.seconds)),
    line('time between pictures', (s) => four(s.gaps)),
    line('  over 20 / 34 / 50 ms, of all', (s) => `${s.gaps.over20} / ${s.gaps.over34} / ${s.gaps.over50} of ${s.gaps.count}`),
    line('between pictures sent out', (s) => (s.shown ? `${four(s.shown)}, ${s.shown.over34} over 34` : '-')),
    line('script per picture', (s) => four(s.script)),
    line('  as processor time', (s) => four(s.scriptCpu)),
    line('all work per picture', (s) => four(s.busy)),
    line('graphics process: work ms per s, worst', (s) => `${f(s.graphics.cpuPerSecond)}, ${f(s.graphics.worst)}`),
    line('tasks over 50 ms', (s) => String(s.longTasks.length)),
    line('style: per s, ms each picture', (s) => `${f(s.style.perSecond)}, ${f(s.style.msPerFrame, 2)}`),
    line('layout: per s, ms each picture', (s) => `${f(s.layout.perSecond)}, ${f(s.layout.msPerFrame, 2)}`),
    line('  forced by script: style, layout', (s) => `${s.style.forced}, ${s.layout.forced}`),
    line('React renders per s', (s) => f(s.rendersPerSecond)),
    line('garbage, page: times, worst', (s) => `${s.garbage.count}, ${f(s.garbage.worst)}`),
    line('garbage, worker: times, worst', (s) => `${s.workerGarbage.count}, ${f(s.workerGarbage.worst)}`),
    line('camera pictures, answers per s', (s) => `${f(s.cameraPerSecond)}, ${f(s.answersPerSecond)}`),
    line('worker time per answer', (s) => four(s.model)),
    line('age of the outline drawn', (s) => four(s.age)),
    line('  when it is new', (s) => four(s.ageWhenNew)),
    line('processor: all, this Chrome', (s) => (s.load ? `${f(s.load.all * 100, 0)}%, ${f(s.load.own * 100, 0)}%` : '-')),
  ])
  for (const name of names) {
    const { worst, worstCpu } = screens[name]!.graphics
    if (worst > 100) console.log(`  the graphics process was held up for ${f(worst)} ms at one go on ${name}, ${f(worstCpu)} ms of it working`)
    for (const { ms, source } of screens[name]!.longTasks.slice(0, 4)) console.log(`  long task on ${name}: ${f(ms)} ms, ${source}`)
    for (const kind of ['style', 'layout'] as const) {
      for (const [source, times] of screens[name]![kind].forcedBy.slice(0, 3)) console.log(`  forced ${kind} on ${name}: ${times} times by ${source}`)
    }
  }
  for (const [name, { page, worker }] of Object.entries(result.functions)) {
    if (!name.startsWith(ROUND) && !['home', 'posing', LAST].includes(name)) continue
    for (const [thread, list] of [['page', page], ['worker', worker]] as const) {
      console.log(`  most expensive on ${name}, ${thread}, ms per second:`)
      for (const [what, ms] of list.slice(0, 8)) console.log(`    ${f(ms).padStart(6)}  ${what}`)
    }
  }
  if (result.memory.length) {
    console.log('  memory after each round, MB: page, worker, page process, graphics process; elements, listeners')
    for (const m of result.memory) console.log(`    ${f(m.page, 2)}, ${f(m.worker, 2)}, ${f(m.renderer, 0)}, ${f(m.graphics, 0)}; ${m.elements}, ${m.listeners}`)
    if (result.growth) console.log(`    growth per round: ${f(result.growth.page, 2)}, ${f(result.growth.worker, 2)}, ${f(result.growth.renderer, 1)}, ${f(result.growth.graphics, 1)}; ${f(result.growth.elements)}, ${f(result.growth.listeners)}`)
  }
  for (const error of result.errors) console.log(`  the page says: ${error}`)
}

/** Every limit with its measured value. Missing means that it could not be seen, which is never a pass, and neither is a trace with parts lost. */
export function checks(result: PlayResult): { what: string; value: number; limit: number; passed: boolean | null }[] {
  const round = result.screens[ROUND]
  const under = (what: string, value: number | undefined, limit: number) => ({ what, value: value ?? NaN, limit, passed: value === undefined || !Number.isFinite(value) ? null : value <= limit })
  const answers = round?.answersPerSecond
  const all = [
    under('round: script per picture, median ms', round?.script.median, LIMITS.scriptMedian),
    under('round: script per picture, 95% ms', round?.script.p95, LIMITS.scriptP95),
    under('round: longest time between pictures, ms', round?.gaps.worst, LIMITS.gap),
    under('round: tasks over 50 ms', round?.longTasks.length, 0),
    under('round: React renders', round && Math.round(round.rendersPerSecond * round.seconds), 0),
    under('round: forced style and layout', round && round.style.forced + round.layout.forced, 0),
    under('round: age of the outline drawn, median ms', round?.age.median, LIMITS.age),
    { what: 'round: outlines per second, at least', value: answers ?? NaN, limit: LIMITS.answers, passed: answers ? answers >= LIMITS.answers : null },
    under('memory: page growth per round, MB', result.growth?.page, LIMITS.growth),
    under('memory: worker growth per round, MB', result.growth?.worker, LIMITS.growth),
  ]
  // Memory is asked for on its own and does not come from the trace.
  return result.traceLost ? all.map((check) => (check.what.startsWith('memory') ? check : { ...check, passed: null })) : all
}

function printChecks(result: PlayResult) {
  console.log('\nAgainst the limits')
  table(checks(result).map(({ what, value, limit, passed }) => [passed === null ? 'NOT SEEN' : passed ? 'ok' : 'MISSED', what, f(value), `limit ${limit}`]))
}

function printStart(visits: StartResult[]) {
  visits.forEach(({ firsts, loaded }, i) => {
    console.log(`\n${i ? 'Second' : 'First'} visit, ms from opening`)
    for (const [what, at] of Object.entries(firsts).sort((a, b) => a[1] - b[1])) console.log(`  ${f(at, 0).padStart(6)}  ${what}`)
    const own = loaded.filter((file) => !file.forOffline)
    const sum = (files: Loaded[], of: 'bytes' | 'gzip') => f(files.reduce((total, file) => total + file[of], 0) / 1024, 0)
    console.log(`  loaded: ${own.length} files, ${sum(own, 'bytes')} KB, ${sum(own, 'gzip')} KB when the host compresses them`)
    for (const file of own) console.log(`  ${f(file.at, 0).padStart(6)}  ${f(file.bytes / 1024).padStart(7)} KB  ${f(file.gzip / 1024).padStart(7)} KB gzip  ${file.file}`)
    const again = loaded.filter((file) => file.forOffline)
    if (again.length) console.log(`  and for use without a network: ${again.length} files, ${sum(again, 'bytes')} KB, from ${f(again[0]!.at, 0)} ms on`)
  })
}

/* ---------- Two builds, and trouble on purpose ---------- */

const COMPARED: [string, (result: PlayResult) => number | undefined][] = [
  ['round: script median', (r) => r.screens[ROUND]?.script.median],
  ['round: script 95%', (r) => r.screens[ROUND]?.script.p95],
  ['round: script, processor time, median', (r) => r.screens[ROUND]?.scriptCpu.median],
  ['round: all work median', (r) => r.screens[ROUND]?.busy.median],
  ['round: gaps over 20 ms', (r) => r.screens[ROUND]?.gaps.over20],
  ['round: longest gap', (r) => r.screens[ROUND]?.gaps.worst],
  ['round, first second: longest gap', (r) => r.screens[`${ROUND}, first second`]?.gaps.worst],
  ['round: graphics process, ms per s', (r) => r.screens[ROUND]?.graphics.cpuPerSecond],
  ['round: worker median', (r) => r.screens[ROUND]?.model.median],
  ['round: outline age median', (r) => r.screens[ROUND]?.age.median],
  ['home: all work median', (r) => r.screens.home?.busy.median],
  ['intro: all work median', (r) => r.screens.intro?.busy.median],
  ['posing: all work median', (r) => r.screens.posing?.busy.median],
  ['strip: longest gap', (r) => r.screens[LAST]?.gaps.worst],
  ['memory: page, last', (r) => r.memory.at(-1)?.page],
]

async function compare([before, after]: [string, string], pairs: number, options: Omit<PlayOptions, 'build'>) {
  const results: PlayResult[] = []
  for (let pair = 0; pair < pairs; pair++) {
    for (const build of [before, after]) {
      results.push(await play({ ...options, build }))
      console.log(`${build}, run ${pair + 1} of ${pairs} done`)
    }
  }
  const rows = [['', `${before}: each run`, `${after}: each run`, 'change per pair', '']]
  for (const [what, of] of COMPARED) {
    const [a, b] = [before, after].map((build) => results.filter((result) => result.build === build).map((result) => of(result) ?? NaN)) as [number[], number[]]
    const changes = a.map((value, i) => b[i]! - value)
    const middle = spread(changes).median
    const noise = Math.max(...[a, b].map((values) => Math.max(...values) - Math.min(...values)))
    // Two runs of the same build differ by a few percent, and with two pairs often in one direction
    const clear = pairs > 2 && changes.every((change) => Math.sign(change) === Math.sign(middle) && change !== 0) && Math.abs(middle) > noise && Math.abs(middle) > 0.05 * Math.abs(spread(a).median)
    rows.push([what, a.map((v) => f(v, 2)).join(', '), b.map((v) => f(v, 2)).join(', '), changes.map((v) => f(v, 2)).join(', '), clear ? (middle < 0 ? 'less' : 'MORE') : 'no clear change'])
  }
  table(rows)
  return results
}

async function prove(options: PlayOptions) {
  const results: PlayResult[] = []
  // Samples name the function inside a long task. Without them only the call it began with is known.
  // Memory needs three rounds to show a direction, everything else one.
  const go = async (trouble: Trouble[], rounds: number, profile = options.profile) => {
    const result = await play({ ...options, trouble, rounds, profile, until: 'roundEnd' })
    results.push(result)
    return result
  }
  const said: [boolean, string][] = []
  const clean = await go([], 3)
  const sources = ({ screens }: PlayResult) => {
    const round = screens[ROUND]
    return { round, long: round?.longTasks.filter(({ source }) => source.includes('injectedBlock')).length ?? 0, layout: round?.layout.forcedBy.find(([source]) => source.includes('injectedLayout'))?.[1] ?? 0 }
  }
  const quiet = sources(clean)
  const block = sources(await go(['block'], 1, true))
  said.push([!quiet.long && block.long > 0 && (block.round?.gaps.over34 ?? 0) >= block.long, `A 60 ms block each second: ${block.long} long tasks named injectedBlock in ${f(block.round?.seconds ?? 0)} s, ${block.round?.gaps.over34} gaps over 34 ms. Without it: ${quiet.long} and ${quiet.round?.gaps.over34}.`])
  const layout = sources(await go(['layout'], 1))
  said.push([!quiet.layout && layout.layout > 0, `A forced layout each picture: ${layout.layout} named injectedLayout in ${layout.round?.gaps.count} pictures. Without it: ${quiet.layout}, and ${quiet.round?.layout.forced} forced in all.`])
  const leak = await go(['leak'], 3)
  said.push([(leak.growth?.page ?? 0) > LIMITS.growth && (clean.growth?.page ?? Infinity) <= LIMITS.growth, `A leak: the page grows ${f(leak.growth?.page ?? NaN, 2)} MB per round. Without it: ${f(clean.growth?.page ?? NaN, 2)} MB.`])
  console.log('\nIs trouble noticed?')
  for (const [found, words] of said) console.log(`  ${found ? 'found ' : 'MISSED'}  ${words}`)
  if (said.some(([found]) => !found)) process.exitCode = 1
  return results
}

/* ---------- From the command line ---------- */

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      only: { type: 'string' },
      rounds: { type: 'string', default: '3' },
      build: { type: 'string' },
      keep: { type: 'string' },
      cast: { type: 'string' },
      compare: { type: 'string' },
      pairs: { type: 'string', default: '3' },
      profile: { type: 'boolean', default: false },
      prove: { type: 'boolean', default: false },
      headless: { type: 'boolean', default: false },
      trace: { type: 'boolean', default: false },
    },
  })
  const whole = (name: 'rounds' | 'pairs') => {
    const value = Number(values[name])
    if (!Number.isInteger(value) || value < 1 || value > 100) throw new Error(`--${name} takes a whole number from 1 to 100`)
    return value
  }
  if (values.only !== undefined && !['play', 'weak', 'start'].includes(values.only)) throw new Error('--only takes play, weak or start')
  const pair = values.compare?.split(',')
  if (pair && pair.length !== 2) throw new Error('--compare takes two builds, such as before,after')
  await mkdir(folder, { recursive: true })
  const wants = (part: string) => values.only === undefined || values.only === part
  const save = (name: string, content: unknown) => writeFile(join(folder, `${name}.json`), JSON.stringify(content, null, 1))

  // A build of its own unless one is named, removed afterwards unless it is kept
  const name = values.build ?? values.keep ?? `build-${process.pid}`
  const temporary = !values.build && !values.keep
  try {
    if (!values.build && !pair) await makeBuild(name)
    const clip = await makeClip(values.cast ? castScene(values.cast as Parameters<typeof castScene>[0]) : SCENE)
    const options: PlayOptions = { build: name, clip, headless: values.headless, rounds: whole('rounds'), throttle: 1, profile: values.profile, trace: values.trace }
    if (pair) await save('compare', await compare(pair as [string, string], whole('pairs'), options))
    else if (values.prove) await save('prove', await prove(options))
    else {
      if (wants('play')) {
        const result = await play(options)
        printPlay(result)
        printChecks(result)
        await save('play', result)
      }
      if (wants('weak')) {
        const result = await play({ ...options, throttle: 4, rounds: Math.min(options.rounds, 2) })
        printPlay(result)
        await save('weak', result)
      }
      if (wants('start')) {
        const result = await start(name, await makeClip(START_SCENE), values.headless)
        printStart(result)
        await save('start', result)
      }
    }
  } finally {
    if (temporary) await rm(buildFolder(name), { recursive: true, force: true })
  }
}
