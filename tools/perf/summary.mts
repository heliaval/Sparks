/** Turns the notes of the page and the Chrome trace of one run into numbers per screen. */
import type { ProbeLog } from './probe.mts'
import { askedBy, garbage, isForced, lasts, reason, samples, scripts, threadSpans, type Namer, type Span, type TraceEvent } from './trace.mts'

export interface Range {
  start: number
  end: number
}

export interface Spread {
  median: number
  p95: number
  p99: number
  worst: number
}

export interface ScreenNumbers {
  seconds: number
  /** Time between two pictures, as the page is asked for them. */
  gaps: Spread & { over20: number; over34: number; over50: number; count: number }
  /** Time between two pictures leaving Chrome's compositor. Null when the trace has none. */
  shown: (Spread & { over34: number }) | null
  /** JavaScript on the page's thread per picture, as time passed and as processor time. */
  script: Spread
  scriptCpu: Spread
  /** Everything on the page's thread per picture. */
  busy: Spread
  /** Main thread of the graphics process, where drawing commands of the page and the model end up. Not the time on the chip itself. */
  graphics: { cpuPerSecond: number; worst: number; worstCpu: number }
  longTasks: { ms: number; at: number; source: string }[]
  style: Work
  layout: Work
  rendersPerSecond: number
  garbage: { count: number; total: number; worst: number }
  workerGarbage: { count: number; total: number; worst: number }
  cameraPerSecond: number
  answersPerSecond: number
  /** The worker's own time per camera picture. */
  model: Spread
  /** Age of the newest outline when a picture is drawn. */
  age: Spread
  /** The same, only for the first picture that has a new outline. */
  ageWhenNew: Spread
  /** Share of all processor time on the computer, 0 to 1, and how much of it was this Chrome. */
  load: { all: number; own: number } | null
}
interface Work {
  perSecond: number
  msPerFrame: number
  forced: number
  forcedBy: [string, number][]
}

export function spread(values: number[]): Spread {
  const sorted = values.toSorted((a, b) => a - b)
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? NaN
  return { median: at(0.5), p95: at(0.95), p99: at(0.99), worst: sorted.at(-1) ?? NaN }
}

const count = <T,>(values: T[], test: (value: T) => boolean) => values.reduce((sum, value) => sum + (test(value) ? 1 : 0), 0)

/** Groups by name, most first. */
export function ranked(items: Iterable<[string, number]>): [string, number][] {
  const sums = new Map<string, number>()
  for (const [name, amount] of items) sums.set(name, (sums.get(name) ?? 0) + amount)
  return [...sums].sort((a, b) => b[1] - a[1])
}

/** The time each screen was on show. The first second of a round counts on its own, and the last picture before `end` closes the last screen. */
export function visits(screens: ProbeLog['screens'], end: number): Map<string, Range[]> {
  const out = new Map<string, Range[]>()
  const add = (name: string, start: number, stop: number) => {
    if (stop > start) out.set(name, [...(out.get(name) ?? []), { start, end: stop }])
  }
  screens.forEach(({ name, at }, i) => {
    const stop = screens[i + 1]?.at ?? end
    if (name !== 'round') return add(name, at, stop)
    add('round, first second', at, Math.min(at + 1000, stop))
    add('round', at + 1000, stop)
  })
  return out
}

export interface Loads {
  at: number
  /** Processor time since the computer started: all of it, and the busy part, in ms. */
  all: number
  busy: number
  own: number
}

export interface Sources {
  log: ProbeLog
  events: TraceEvent[]
  name: Namer
  /** Moments the measuring itself disturbed. */
  disturbed: Range[]
  loads: Loads[]
  /** Trouble is made inside the probe, so its work counts. Otherwise the probe's own work is left out. */
  trouble: boolean
}

export function summarize({ log, events, name, disturbed, loads, trouble }: Sources) {
  const clock = events.find((event) => event.name === 'perf:clock')
  if (!clock) throw new Error('The trace has no mark of the page, so its times cannot be placed.')
  const markTime = (clock.args?.data as { startTime?: number } | undefined)?.startTime ?? (clock.args?.startTime as number)
  if (typeof markTime !== 'number') throw new Error('The mark in the trace has no page time.')
  const toPage = (ts: number) => (ts - clock.ts) / 1000 + markTime
  const threads = events.filter((event) => event.name === 'thread_name' && event.pid === clock.pid)
  const threadName = (tid: number) => (threads.find((event) => event.tid === tid)?.args?.name as string | undefined) ?? String(tid)

  const main = threadSpans(events, clock.pid, clock.tid, toPage)
  const workers = threads.filter((event) => String(event.args?.name).startsWith('DedicatedWorker')).map(({ tid }) => threadSpans(events, clock.pid, tid, toPage))
  const taken = samples(events, clock.pid, toPage)
  const drawn = events
    .filter((event) => event.name === 'DrawFrame' && event.pid === clock.pid)
    .map((event) => toPage(event.ts))
    .sort((a, b) => a - b)

  const frames = Array.from({ length: log.frames.length / 3 }, (_, i) => ({ time: log.frames[i * 3]!, ran: log.frames[i * 3 + 1]!, taken: log.frames[i * 3 + 2]! }))
  const answers = Array.from({ length: log.answers.length / 4 }, (_, i) => ({ at: log.answers[i * 4]!, took: log.answers[i * 4 + 2]! }))
  const isProbe = (span: Span): boolean => ((span.args.data as { url?: string } | undefined)?.url ?? '').endsWith('perf-probe.js') || (span.name === 'FireAnimationFrame' && span.children.some(isProbe))
  const mainScripts = scripts(main).filter((span) => trouble || !isProbe(span))
  const mainGarbage = garbage(main)
  const workerGarbage = workers.flatMap(garbage)
  const tasks = main.filter((span) => span.name === 'RunTask' && !span.parent)
  const graphicsThread = events.find((event) => event.name === 'thread_name' && event.args?.name === 'CrGpuMain')
  const graphics = graphicsThread ? threadSpans(events, graphicsThread.pid, graphicsThread.tid, toPage).filter((span) => span.name === 'RunTask' && !span.parent) : []
  /** When the page's thread began the task that drew each picture. The time the page is told is not the time it began. */
  let task = 0
  const began = frames.map(({ ran }) => {
    while (task < tasks.length && tasks[task]!.end < ran) task++
    return tasks[task] && tasks[task]!.start <= ran ? tasks[task]!.start : ran
  })
  /** The app's own functions a task spent most time in, with everything they called. Needs samples. */
  const inside = ({ start, end }: Range): string[] => {
    const own = taken.filter(({ tid, at }) => tid === clock.tid && at >= start && at < end)
    const names = own.flatMap(({ stack, ms }) => [...new Set(stack.map(name))].filter((what) => what.includes('(src/') || what.startsWith('injected')).map((what): [string, number] => [what, ms]))
    return ranked(names)
      .slice(0, 8)
      .map(([what, ms]) => `${ms.toFixed(0)} ms in ${what}`)
  }
  const styles = main.filter((span) => span.name === 'UpdateLayoutTree')
  const layouts = main.filter((span) => span.name === 'Layout')

  const screens: Record<string, ScreenNumbers> = {}
  const functions: Record<string, { page: [string, number][]; worker: [string, number][] }> = {}
  for (const [screen, ranges] of visits(log.screens, frames.at(-1)?.time ?? 0)) {
    const isIn = (at: number) => ranges.some(({ start, end }) => at >= start && at < end) && !disturbed.some(({ start, end }) => at >= start && at < end)
    const within = (spans: Span[]) => spans.filter(({ start }) => isIn(start))
    const seconds = ranges.reduce((sum, range) => sum + lasts(range) - disturbed.reduce((cut, other) => cut + Math.max(0, Math.min(range.end, other.end) - Math.max(range.start, other.start)), 0), 0) / 1000

    const gaps: number[] = []
    const periods: Range[] = []
    const ages: number[] = []
    const newAges: number[] = []
    frames.forEach((frame, i) => {
      const next = frames[i + 1]
      if (!next || !isIn(frame.time) || !isIn(next.time)) return
      gaps.push(next.time - frame.time)
      periods.push({ start: began[i]!, end: began[i + 1]! })
      if (!frame.taken) return
      ages.push(frame.ran - frame.taken)
      if (frame.taken !== frames[i - 1]?.taken) newAges.push(frame.ran - frame.taken)
    })
    /** Sums the work that starts in each picture's period. Both lists are in order. */
    const perFrame = (spans: Span[], of: (span: Span) => number) => {
      let k = 0
      return periods.map(({ start, end }) => {
        while (k < spans.length && spans[k]!.start < start) k++
        let sum = 0
        for (; k < spans.length && spans[k]!.start < end; k++) sum += of(spans[k]!)
        return sum
      })
    }
    const work = (spans: Span[]): Work => {
      const own = within(spans)
      const forced = own.filter(isForced)
      return {
        perSecond: own.length / seconds,
        msPerFrame: own.reduce((sum, span) => sum + lasts(span), 0) / periods.length,
        forced: forced.length,
        forcedBy: ranked(forced.map((span) => [askedBy(span, name), 1])).slice(0, 5),
      }
    }
    const pauses = (spans: Span[]) => {
      const own = within(spans).map(lasts)
      return { count: own.length, total: own.reduce((a, b) => a + b, 0), worst: Math.max(0, ...own) }
    }
    const worstTask = within(graphics).reduce<Span | null>((worst, span) => (worst && lasts(worst) >= lasts(span) ? worst : span), null)
    const shown = drawn.flatMap((at, i) => (i && isIn(at) && isIn(drawn[i - 1]!) ? [at - drawn[i - 1]!] : []))
    const load = { all: 0, busy: 0, own: 0 }
    loads.forEach((after, i) => {
      const before = loads[i - 1]
      if (!before || !isIn((before.at + after.at) / 2)) return
      load.all += after.all - before.all
      load.busy += after.busy - before.busy
      load.own += after.own - before.own
    })

    screens[screen] = {
      seconds,
      gaps: { ...spread(gaps), over20: count(gaps, (v) => v > 20), over34: count(gaps, (v) => v > 34), over50: count(gaps, (v) => v > 50), count: gaps.length },
      shown: shown.length ? { ...spread(shown), over34: count(shown, (v) => v > 34) } : null,
      script: spread(perFrame(mainScripts, lasts)),
      scriptCpu: spread(perFrame(mainScripts, (span) => span.cpu)),
      busy: spread(perFrame(tasks, lasts)),
      graphics: {
        cpuPerSecond: within(graphics).reduce((sum, span) => sum + span.cpu, 0) / seconds,
        worst: worstTask ? lasts(worstTask) : 0,
        worstCpu: worstTask?.cpu ?? 0,
      },
      longTasks: within(tasks)
        .filter((task) => lasts(task) >= 50)
        .map((task) => ({ ms: lasts(task), at: task.start, source: [reason(task, name), ...inside(task)].join('; ') }))
        .sort((a, b) => b.ms - a.ms),
      style: work(styles),
      layout: work(layouts),
      rendersPerSecond: count(log.renders, isIn) / seconds,
      garbage: pauses(mainGarbage),
      workerGarbage: pauses(workerGarbage),
      cameraPerSecond: count(log.camera, isIn) / seconds,
      answersPerSecond: count(answers, ({ at }) => isIn(at)) / seconds,
      model: spread(answers.filter(({ at }) => isIn(at)).map(({ took }) => took)),
      age: spread(ages),
      ageWhenNew: spread(newAges),
      load: load.all ? { all: load.busy / load.all, own: load.own / load.all } : null,
    }
    if (taken.length) {
      const own = taken.filter(({ at }) => isIn(at))
      const top = (test: (tid: number) => boolean) =>
        ranked(own.filter(({ tid }) => test(tid)).map(({ stack, ms }) => [stack[0] ? name(stack[0]) : 'unknown', ms / seconds]))
          .filter(([what]) => !/^\((idle|program|root)\)/.test(what))
          .slice(0, 12)
      functions[screen] = { page: top((tid) => tid === clock.tid), worker: top((tid) => threadName(tid).startsWith('DedicatedWorker')) }
    }
  }
  return { screens, functions }
}
