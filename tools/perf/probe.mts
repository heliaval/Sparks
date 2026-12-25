/**
 * Runs in the page before the app. It listens from outside, so it goes on working when the rules, the drawing or the flow are replaced:
 * a loop of its own on the screen's clock, a second listener on every worker, and the entry React offers to its browser extension.
 * It may use nothing from outside its own body, because it is sent as text.
 */

/** Trouble made on purpose during rounds, to prove that the report shows it. */
export type Trouble = 'block' | 'leak' | 'layout'

export interface ProbeOptions {
  trouble: Trouble[]
  /** What the tab says once somebody can start a game. */
  asks: string
}

/** Everything in ms on the page's clock. */
export interface ProbeLog {
  /** Per picture on the screen: its time, when this loop ran, and when the camera took the newest outline (0 when there is none). */
  frames: number[]
  screens: { name: string; at: number }[]
  /** When React changed the page. */
  renders: number[]
  /** When the camera delivered a picture. */
  camera: number[]
  /** Per answer of the worker: when it came, when the picture was taken, how long the worker needed, and 1 when somebody was in it. */
  answers: number[]
  /** How people were found, with the moment it changed. */
  methods: { name: string; at: number }[]
  firsts: Record<string, number>
}

export function probe({ trouble, asks }: ProbeOptions): void {
  if (window !== window.top) return
  const log: ProbeLog = { frames: [], screens: [], renders: [], camera: [], answers: [], methods: [], firsts: {} }
  // Plain number arrays with their room made in advance, so the notes themselves cause next to no garbage collection.
  const table = (length: number) => ({ values: new Float64Array(length), used: 0 })
  const frames = table(300_000)
  const renders = table(100_000)
  const camera = table(50_000)
  const answers = table(200_000)
  const note = (to: ReturnType<typeof table>, ...values: number[]) => {
    if (to.used + values.length > to.values.length) return
    for (const value of values) to.values[to.used++] = value
  }
  const first = (name: string) => {
    log.firsts[name] ??= performance.now()
  }

  let newest = 0
  let round = 0
  let screen = ''
  let trap: (() => void) | null = null

  const own = window as unknown as {
    perfLog: () => ProbeLog
    perfScreen?: (name: string) => void
    __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown
    Worker: typeof Worker
  }
  const cut = ({ values, used }: ReturnType<typeof table>) => Array.from(values.subarray(0, used))
  own.perfLog = () => ({ ...log, frames: cut(frames), renders: cut(renders), camera: cut(camera), answers: cut(answers) })

  function noteScreen() {
    const name = document.querySelector<HTMLElement>('[data-screen]')?.dataset.screen ?? ''
    if (!name || name === screen) return
    screen = name
    if (name === 'round') round++
    first('first screen')
    log.screens.push({ name, at: performance.now() })
    performance.mark(`perf:screen:${name}`)
    own.perfScreen?.(name)
  }

  const renderers = new Map<number, unknown>()
  own.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers,
    supportsFiber: true,
    isDisabled: false,
    inject(renderer: unknown) {
      renderers.set(renderers.size + 1, renderer)
      return renderers.size
    },
    checkDCE() {},
    onScheduleFiberRoot() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onCommitFiberRoot() {
      // The change that opens a screen belongs to that screen, not to the one before it.
      noteScreen()
      note(renders, performance.now())
    },
  }

  own.Worker = class extends Worker {
    constructor(address: string | URL, options?: WorkerOptions) {
      super(address, options)
      first('worker started')
      this.addEventListener('message', ({ data }: MessageEvent) => {
        if (typeof data?.time !== 'number' || typeof data.took !== 'number') return
        const seen: boolean = Boolean(data.present?.some(Boolean)) || data.people?.[0] > 0
        note(answers, performance.now(), data.time, data.took, seen ? 1 : 0)
        if (log.methods.at(-1)?.name !== data.method) log.methods.push({ name: String(data.method), at: performance.now() })
        first('first answer of the worker')
        if (data.usable !== undefined && data.usable !== 'yes') return
        if (data.method !== 'room') first('model ready')
        newest = data.time
        if (seen) first('first person found')
      })
    }
  }

  const watched = new WeakSet<HTMLVideoElement>()
  const { requestVideoFrameCallback } = HTMLVideoElement.prototype
  HTMLVideoElement.prototype.requestVideoFrameCallback = function (listener) {
    if (!watched.has(this)) {
      watched.add(this)
      const next = () => {
        requestVideoFrameCallback.call(this, next)
        first('first camera picture')
        note(camera, performance.now())
      }
      requestVideoFrameCallback.call(this, next)
    }
    return requestVideoFrameCallback.call(this, listener)
  }

  // Where the pictures come straight from the camera, no video is asked
  const { read } = ReadableStreamDefaultReader.prototype
  ReadableStreamDefaultReader.prototype.read = async function (this: ReadableStreamDefaultReader) {
    const answer = await read.call(this)
    if (answer.value instanceof VideoFrame) {
      first('first camera picture')
      note(camera, performance.now())
    }
    return answer
  }

  /* Trouble. The names show up in the report. */
  const kept: unknown[] = []
  function injectedBlock() {
    const end = performance.now() + 60
    while (performance.now() < end);
  }
  function injectedLeak() {
    for (let i = 0; i < 400; i++) kept.push({ i, words: [i, i + 1, i + 2] })
  }
  let box: HTMLElement | undefined
  function injectedLayout() {
    box ??= document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;visibility:hidden;height:1px' }))
    box.style.width = `${1 + (frames.used % 7)}px`
    return box.offsetWidth
  }
  let blockedAt = 0
  function makeTrouble(now: number) {
    if (trouble.includes('leak')) injectedLeak()
    if (trouble.includes('layout')) injectedLayout()
    if (trouble.includes('block') && now - blockedAt > 1000) {
      blockedAt = now
      injectedBlock()
    }
  }
  if (trouble.length) trap = () => makeTrouble(performance.now())

  function perfFrame(time: number) {
    requestAnimationFrame(perfFrame)
    note(frames, time, performance.now(), newest)
    noteScreen()
    if (!log.firsts['hand asked for'] && document.querySelector('[role=status]')?.textContent === asks) first('hand asked for')
    if (round && screen === 'round') trap?.()
  }
  performance.mark('perf:clock')
  requestAnimationFrame(perfFrame)
}
