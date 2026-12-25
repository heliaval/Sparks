/**
 * Which of the drawn faces fits each player, for the photo booth. Call `readFaces()` once while Home waits: it loads the model then and reads nothing.
 * Between `start` and `stop` it looks at the pictures of the running camera. `drawBooth` shows a new face once it has held for 0.15 s and a smile for null.
 */
import { SIDES, type PerSide } from '../contracts'
import { FACES, type Face } from '../render/faces'
import { cameraNow } from './camera'
import type { FaceName } from './expression'
import type { FromFaces, Head, ToFaces } from './faces-messages'

export interface FaceReader {
  start(): void
  stop(): void
  /** Null when there is no camera or no model, or when the face is not clear. */
  latest(): PerSide<Face | null>
  /** Whether the model is ready, and the milliseconds the last picture took. For tests. */
  info(): { ready: boolean; took: number }
}

/** Milliseconds between two pictures: enough to see an expression hold for 0.15 s. */
const EVERY = 50
/** Milliseconds after which an answer no longer counts, and after which a silent worker is given up. */
const OLD = 400
const SILENT = 5000

const NOBODY: PerSide<Face | null> = [null, null]

export function readFaces(): FaceReader {
  let worker: Worker | null = null
  let ready = false
  let running = false
  let timer: ReturnType<typeof setInterval> | undefined
  /** When the last picture was sent, and whether it is still being read. */
  let sent = 0
  let asked = false
  let faces = NOBODY
  let at = -Infinity
  let took = 0

  function drop() {
    worker?.terminate()
    worker = null
    ready = asked = false
  }

  function load() {
    if (worker || typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return
    worker = new Worker(new URL('./faces-worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<FromFaces>) => {
      if (data.type === 'ready') ready = true
      // A new one is made at the next start: smiles do until then
      else if (data.type === 'lost') drop()
      else {
        asked = false
        // Late, from before the stop
        if (!running) return
        took = data.took
        at = performance.now()
        faces = data.faces.map((name: FaceName | null) => name && FACES[name]) as unknown as PerSide<Face | null>
        // On a slow computer the next picture follows at once
        if (at - sent > EVERY) look()
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      console.warn('The part that reads faces stopped.', event.message)
      drop()
    }
  }

  function look() {
    if (asked && performance.now() - sent > SILENT) drop()
    if (!worker || !ready || asked) return
    const now = cameraNow()
    if (!now) return
    const heads = SIDES.map((side): Head | null => {
      const head = now.people.find((one) => one.side === side)?.head
      return head && head.r > 0 ? { x: head.x, y: head.y, r: head.r } : null
    }) as unknown as PerSide<Head | null>
    if (!heads[0] && !heads[1]) return now.picture.close()
    asked = true
    sent = performance.now()
    worker.postMessage({ picture: now.picture, heads } satisfies ToFaces, [now.picture])
  }

  load()
  return {
    start() {
      if (running) return
      running = true
      load()
      timer = setInterval(look, EVERY)
      look()
    },
    stop() {
      running = false
      clearInterval(timer)
      faces = NOBODY
    },
    latest: () => (performance.now() - at < OLD ? faces : NOBODY),
    info: () => ({ ready, took }),
  }
}
