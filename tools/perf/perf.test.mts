import { expect, test } from 'vitest'
import type { ProbeLog } from './probe.mts'
import { checks, type PlayResult } from '../perf.mts'
import { spread, summarize, visits } from './summary.mts'
import { eventReader, reason, samples, scripts, threadSpans, type Namer, type TraceEvent } from './trace.mts'

const name: Namer = ({ functionName }) => functionName ?? ''
/** One piece of work on the page's thread, in ms. */
const x = (what: string, start: number, ms: number, args: Record<string, unknown> = {}, tid = 1): TraceEvent => ({ name: what, ph: 'X', ts: start * 1000, dur: ms * 1000, tdur: ms * 500, pid: 7, tid, args })
const call = (start: number, ms: number, functionName: string, url = 'app.js') => x('FunctionCall', start, ms, { data: { functionName, url } })
const nothing: ProbeLog = { frames: [], screens: [], renders: [], camera: [], answers: [], methods: [], firsts: {} }

test('spread takes the value at each share', () => {
  expect(spread([5, 1, 2, 4, 3])).toEqual({ median: 3, p95: 5, p99: 5, worst: 5 })
  expect(spread([]).median).toBeNaN()
})

test('a trace with parts lost passes no limit, but memory was asked for on its own', () => {
  const round = { script: { median: 0, p95: 0 }, gaps: { worst: 0 }, longTasks: [], rendersPerSecond: 0, seconds: 1, style: { forced: 0 }, layout: { forced: 0 }, age: { median: 0 }, answersPerSecond: 30 }
  const passed = (traceLost: boolean) => checks({ screens: { round }, growth: { page: 0, worker: 0 }, traceLost } as unknown as PlayResult).map(({ passed }) => passed)
  expect(new Set(passed(false))).toEqual(new Set([true]))
  expect(passed(true)).toEqual([...Array<null>(8).fill(null), true, true])
})

test('the first second of a round counts on its own, and visits of one screen are joined', () => {
  const screens = [
    { name: 'home', at: 0 },
    { name: 'round', at: 5000 },
    { name: 'home', at: 8000 },
  ]
  expect([...visits(screens, 9000)]).toEqual([
    ['home', [{ start: 0, end: 5000 }, { start: 8000, end: 9000 }]],
    ['round, first second', [{ start: 5000, end: 6000 }]],
    ['round', [{ start: 6000, end: 8000 }]],
  ])
})

test('work is nested by time, also when rounding lets two tasks touch', () => {
  const events = [x('RunTask', 0, 5.001), call(1, 3, 'outer'), call(1.5, 1, 'inner'), x('RunTask', 5, 2), call(5.1, 1, 'next')]
  const spans = threadSpans(events, 7, 1, (ts) => ts / 1000)
  expect(spans.filter((span) => !span.parent).map((span) => span.start)).toEqual([0, 5])
  expect(scripts(spans).map((span) => (span.args.data as { functionName: string }).functionName)).toEqual(['outer', 'next'])
  expect(reason(spans[0]!, name)).toBe('FunctionCall: outer')
})

test('a round is summed up per picture, with what is slow, forced and rendered', () => {
  const frames = Array.from({ length: 121 }, (_, i) => i * 16 + (i > 100 ? 48 : 0))
  const events: TraceEvent[] = [
    { name: 'perf:clock', ph: 'I', ts: 0, pid: 7, tid: 1, args: { data: { startTime: 0 } } },
    ...frames.flatMap((at, i) => [
      x('RunTask', at, i === 100 ? 60 : 4),
      call(at + 0.5, i === 100 ? 58 : 2, i === 100 ? 'slow' : 'frame'),
      call(at + (i === 100 ? 59 : 3), 0.5, 'perfFrame', 'perf-probe.js'),
    ]),
    x('Layout', 1601, 1, { beginData: { stackTrace: [{ functionName: 'reads' }] } }),
    x('MinorGC', 1603, 0.7),
  ]
  const log: ProbeLog = {
    ...nothing,
    frames: frames.flatMap((at) => [at, at + 3, at - 47]),
    screens: [{ name: 'round', at: 0 }],
    renders: [500, 1500],
    answers: [1200, 1150, 20, 1, 1300, 1250, 30, 1],
  }
  const { round } = summarize({ log, events, name, disturbed: [], loads: [], trouble: false }).screens
  expect(round!.script).toMatchObject({ median: 2, worst: 58 })
  expect(round!.scriptCpu.median).toBe(1)
  expect(round!.longTasks).toEqual([{ ms: 60, at: 1600, source: 'FunctionCall: slow' }])
  expect(round!.layout).toMatchObject({ forced: 1, forcedBy: [['reads', 1]] })
  expect(round!.garbage).toMatchObject({ count: 1 })
  expect(round!.rendersPerSecond * round!.seconds).toBeCloseTo(1)
  expect(round!.model.worst).toBe(30)
  expect(round!.age.median).toBe(50)
  expect(round!.gaps).toMatchObject({ over20: 1, worst: 64 })
})

test('a trace is read the same in pieces of any size', () => {
  const events = [x('RunTask', 0, 5), call(1, 3, 'odd "\\" name } ] {'), { ...x('Layout', 2, 1), args: { list: [[1, { a: 2 }], []] } }]
  const text = JSON.stringify({ traceEvents: events, metadata: { more: [{ b: 1 }] } })
  for (const size of [1, 2, 7, 50, text.length]) {
    const reader = eventReader()
    for (let i = 0; i < text.length; i += size) reader.add(text.slice(i, i + size))
    expect(reader.events).toEqual(events)
  }
})

test('samples carry their stack, with places counted from 1', () => {
  const events: TraceEvent[] = [
    { name: 'Profile', ph: 'P', ts: 0, pid: 7, tid: 1, id: 'a', args: { data: { startTime: 1000 } } },
    {
      name: 'ProfileChunk', ph: 'P', ts: 0, pid: 7, tid: 3, id: 'a',
      args: { data: { cpuProfile: { nodes: [{ id: 1, callFrame: { functionName: '(root)' } }, { id: 2, parent: 1, callFrame: { functionName: 'draw', lineNumber: 0, columnNumber: 9 } }], samples: [2] }, timeDeltas: [250] } },
    },
  ]
  const [one] = samples(events, 7, (ts) => ts / 1000)
  expect(one).toMatchObject({ tid: 1, at: 1.25, ms: 0.25 })
  expect(one!.stack.map(({ functionName, lineNumber, columnNumber }) => [functionName, lineNumber, columnNumber])).toEqual([['draw', 1, 10], ['(root)', 1, 1]])
})
