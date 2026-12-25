/** Loaded into the page by the tests: starts a camera source that keeps a log, with ways to break the camera. */
import { createCameraSource, readFaces, type CameraSource, type FaceReader } from '../../src/vision'
import { actorAt, CASTS, DEFAULT_SCENE, drawScene } from '../../tools/scene.mts'
import { DRAWN, drawFace } from './drawn-face.mts'
import { watchCast } from './home.mts'
import { measure } from './measure.mts'

export interface Kept {
  begin(players: 1 | 2 | 'all'): void
  measure: typeof measure
  watchCast: typeof watchCast
  source: CameraSource
  faces: FaceReader
  /** Starts the camera with two people who have drawn faces, and loads what reads them. */
  beginFaces(): void
  /** The faces the two people make, left and right on the screen, or null for no face at all. */
  made: [keyof typeof DRAWN | null, keyof typeof DRAWN | null]
  log: { time: number; delay: number; status: string; room: string; present: [boolean, boolean]; cells: [number, number]; people: number }[]
  /** What each kind of message from the worker contains. */
  heard: Record<string, string[]>
  /** Milliseconds of each piece of work on the page's own thread. */
  main: number[]
  streams: MediaStream[]
  /** Answers instead of the camera while set. */
  camera: null | (() => Promise<MediaStream>)
}
export type KeptWindow = Window & Kept

const kept = window as unknown as KeptWindow

const timed =
  <A extends unknown[]>(run: (...all: A) => void) =>
  (...all: A) => {
    const from = performance.now()
    run(...all)
    kept.main.push(performance.now() - from)
  }

function begin(players: 1 | 2 | 'all') {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia = async (wish) => {
    const stream = await (kept.camera ?? (() => real(wish)))()
    kept.streams.push(stream)
    return stream
  }
  const watch = HTMLVideoElement.prototype.requestVideoFrameCallback
  HTMLVideoElement.prototype.requestVideoFrameCallback = function (run) {
    return watch.call(this, timed(run))
  }
  const heard = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage')!
  Object.defineProperty(Worker.prototype, 'onmessage', {
    set(this: Worker, run: (event: MessageEvent) => void) {
      heard.set!.call(
        this,
        timed((event: MessageEvent<object & { type: string }>) => {
          kept.heard[event.data.type] = Object.keys(event.data).sort()
          run(event)
        }),
      )
    },
  })
  kept.source = createCameraSource()
  kept.source.subscribe((frame) => {
    const count = (mask: Uint8Array) => mask.reduce((sum, v) => sum + (v > 127 ? 1 : 0), 0)
    const delay = performance.now() - frame.time
    kept.log.push({ time: frame.time, delay, status: frame.status, room: frame.room, present: [...frame.present], cells: [count(frame.masks[0]), count(frame.masks[1])], people: frame.people.length })
  })
  void kept.source.start({ players })
}

function beginFaces() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
  const context = canvas.getContext('2d')!
  const cast = CASTS.handsUp
  // They stand there before any hand goes up
  const at = 1.4
  setInterval(() => {
    drawScene(context, at, { ...DEFAULT_SCENE, people: 0, cast })
    cast.forEach((actor, k) => {
      const one = actorAt(actor, at)
      const name = kept.made[one && one.head.x > 640 ? 1 : 0]
      // The scene is not mirrored, places are
      if (one && name) drawFace(context, (1280 - one.head.x) / 2, one.head.y / 2, one.head.r / 2.1, DRAWN[name], k ? [120, 82, 62] : undefined)
    })
  }, 33)
  kept.camera = async () => canvas.captureStream(30)
  begin(2)
  kept.faces = readFaces()
}

Object.assign(kept, { begin, beginFaces, made: ['straight', 'straight'], measure, watchCast, log: [], heard: {}, main: [], streams: [], camera: null })
