/** Reads a Chrome trace: what ran on which thread, inside what, and which line of the source it came from. */
import { readFileSync, existsSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { basename, join } from 'node:path'

export interface TraceEvent {
  name: string
  ph: string
  /** Microseconds. */
  ts: number
  dur?: number
  tdur?: number
  pid: number
  tid: number
  id?: string
  args?: Record<string, unknown>
}

/** One piece of work, in ms on the page's clock. */
export interface Span {
  name: string
  start: number
  end: number
  /** Processor time, which does not count the time other programs took. */
  cpu: number
  args: Record<string, unknown>
  parent: Span | null
  children: Span[]
}

/** Work that runs JavaScript. */
const SCRIPT = new Set(['FunctionCall', 'EvaluateScript', 'v8.run', 'v8.compile', 'v8.evaluateModule', 'v8.compileModule', 'RunMicrotasks', 'TimerFire', 'FireAnimationFrame', 'FireIdleCallback', 'EventDispatch'])
export const GARBAGE = new Set(['MinorGC', 'MajorGC', 'BlinkGC.AtomicPhase'])

export const lasts = ({ start, end }: { start: number; end: number }) => end - start
const isInside = (span: Span, names: Set<string>) => {
  for (let at = span.parent; at; at = at.parent) if (names.has(at.name)) return true
  return false
}
/** The outermost pieces of work with one of these names. */
const outermost = (spans: Span[], names: Set<string>) => spans.filter((span) => names.has(span.name) && !isInside(span, names))
export const scripts = (spans: Span[]) => outermost(spans, SCRIPT)
export const garbage = (spans: Span[]) => outermost(spans, GARBAGE)
/** Style and layout work that a script had to wait for. */
export const isForced = (span: Span) => isInside(span, SCRIPT)

/** The work of one thread in order, each piece knowing what it ran inside of. */
export function threadSpans(events: TraceEvent[], pid: number, tid: number, toPage: (ts: number) => number): Span[] {
  const own = events.filter((event) => event.ph === 'X' && event.pid === pid && event.tid === tid).sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0))
  const spans: Span[] = []
  let open: Span | null = null
  for (const { name, ts, dur = 0, tdur, args = {} } of own) {
    const start = toPage(ts)
    const end = toPage(ts + dur)
    // Times are rounded to whole microseconds, so a piece may seem to begin just before the one ahead of it ended
    while (open && (name === 'RunTask' || open.end <= start || end > open.end + 0.002)) open = open.parent
    const span: Span = { name, start, end, cpu: (tdur ?? dur) / 1000, args, parent: open, children: [] }
    open?.children.push(span)
    spans.push(span)
    open = span
  }
  return spans
}

/* ---------- Names from the source ---------- */

interface Place {
  functionName?: string
  url?: string
  /** From 1, as in the timeline. */
  lineNumber?: number
  columnNumber?: number
}
export type Namer = (place: Place) => string

/** Finds the source line behind a place in the build, by the source maps lying beside it. */
export function namer(folder: string): Namer {
  const maps = new Map<string, SourceMap | null>()
  return ({ functionName = '', url = '', lineNumber = 1, columnNumber = 1 }) => {
    const file = basename(url.split(/[?#]/)[0]!)
    if (!maps.has(file)) {
      const path = [join(folder, 'assets', `${file}.map`), join(folder, `${file}.map`)].find(existsSync)
      maps.set(file, path && file ? new SourceMap(JSON.parse(readFileSync(path, 'utf8'))) : null)
    }
    const found = maps.get(file)?.findEntry(Math.max(0, lineNumber - 1), Math.max(0, columnNumber - 1))
    if (found && 'originalSource' in found && found.originalSource) {
      const source = found.originalSource.replace(/^(\.\.\/)+/, '').replace(/^.*node_modules\//, '')
      return `${(found as { name?: string }).name || functionName || 'a function'} (${source}:${found.originalLine + 1})`
    }
    return `${functionName || 'a function'}${file ? ` (${file}:${lineNumber})` : ''}`
  }
}

/** Who asked for a piece of style or layout work. */
export function askedBy({ args }: Span, name: Namer): string {
  const stack = ((args.beginData as { stackTrace?: Place[] } | undefined)?.stackTrace ?? (args.data as { stackTrace?: Place[] } | undefined)?.stackTrace)?.[0]
  return stack ? name(stack) : 'unknown'
}

/** What a task spent its time on: the longest piece at each step down, as far as one piece explains most of it. */
export function reason(task: Span, name: Namer): string {
  let at = task
  let best = ''
  while (at.children.length) {
    const next = at.children.reduce((a, b) => (lasts(b) > lasts(a) ? b : a))
    if (lasts(next) < lasts(task) / 2) break
    at = next
    const data = at.args.data as Place | undefined
    if (data?.url) best = `${at.name}: ${name(data)}`
    else if (!best || GARBAGE.has(at.name)) best = at.name
  }
  return best || 'the browser itself'
}

/* ---------- Samples of what ran ---------- */

interface ChunkData {
  cpuProfile?: { nodes?: { id: number; parent?: number; callFrame: Place }[]; samples?: number[] }
  timeDeltas?: number[]
}
export interface Sample {
  tid: number
  at: number
  ms: number
  /** Innermost function first. */
  stack: Place[]
}

/** Every sample the profiler took in one process. Empty unless the trace was made with it. */
export function samples(events: TraceEvent[], pid: number, toPage: (ts: number) => number): Sample[] {
  const runs = new Map<string, { tid: number; at: number; nodes: Map<number, { frame: Place; parent?: number }> }>()
  const out: Sample[] = []
  for (const event of events) {
    if (event.pid !== pid || (event.name !== 'Profile' && event.name !== 'ProfileChunk')) continue
    const key = event.id ?? ''
    if (event.name === 'Profile') {
      runs.set(key, { tid: event.tid, at: (event.args!.data as { startTime: number }).startTime, nodes: new Map() })
      continue
    }
    const run = runs.get(key)
    if (!run) continue
    const { cpuProfile, timeDeltas = [] } = event.args!.data as ChunkData
    for (const { id, parent, callFrame } of cpuProfile?.nodes ?? []) run.nodes.set(id, { frame: callFrame, parent })
    cpuProfile?.samples?.forEach((id, i) => {
      const us = timeDeltas[i] ?? 0
      run.at += us
      const stack: Place[] = []
      for (let node = run.nodes.get(id); node; node = node.parent === undefined ? undefined : run.nodes.get(node.parent)) {
        // The profiler counts lines and columns from 0
        stack.push({ ...node.frame, lineNumber: (node.frame.lineNumber ?? 0) + 1, columnNumber: (node.frame.columnNumber ?? 0) + 1 })
      }
      out.push({ tid: run.tid, at: toPage(run.at), ms: us / 1000, stack })
    })
  }
  return out
}

/**
 * Reads a trace that arrives in pieces, event by event: a few minutes of a game are longer than the longest text JavaScript can hold.
 * Call `add` for every piece. The events end up in `events`.
 */
export function eventReader(): { events: TraceEvent[]; add: (piece: string) => void } {
  const events: TraceEvent[] = []
  let rest = ''
  /** How deep in brackets the reading is, and where the event began. Events lie in the first list of the outermost object. */
  let depth = 0
  let start = -1
  let quoted = false
  let escaped = false
  let done = false
  return {
    events,
    add(piece) {
      const text = rest + piece
      for (let i = rest.length; i < text.length && !done; i++) {
        const code = text.charCodeAt(i)
        if (quoted) {
          if (escaped) escaped = false
          else if (code === 92) escaped = true
          else if (code === 34) quoted = false
        } else if (code === 34) quoted = true
        else if (code === 123 || code === 91) {
          if (++depth === 3) start = i
        } else if (code === 125 || code === 93) {
          if (--depth === 2) {
            events.push(JSON.parse(text.slice(start, i + 1)) as TraceEvent)
            start = -1
          } else if (depth === 1) done = true
        }
      }
      rest = start < 0 ? '' : text.slice(start)
      if (start > 0) start = 0
    },
  }
}
