/** Players from the camera. Opens it, keeps it running, and passes each picture to the worker that finds the players. */
import { SIDES, type CameraProblem, type CameraStatus, type LearnResult, type Mask, type PerSide, type RoomStatus, type Side, type VisionSource } from '../contracts'
import type { FromWorker, Method, Mode, ToWorker } from './messages'
import { createFeed, emptyMasks } from './feed'
import { createMoments } from './moment'
import { PEOPLE_LENGTH, unpackPeople, type Spotted } from './people'
import { asksWhy, createWhy } from './why'

export interface CameraSource extends VisionSource {
  /** How people are being found now, and the milliseconds the last picture took. For staff and tests. */
  info(): { method: Method; took: number }
}

/** What the open camera shows now. A page has one camera, and reading faces must not open it a second time. */
let open: (() => { picture: VideoFrame; heads: readonly Spotted[] } | null) | null = null
/** The newest picture, to be closed after use, with the heads in it. Null while no camera runs. */
export const cameraNow = () => open?.() ?? null

const TICK = 500
/** Ticks without a picture until the camera counts as stalled, and between tries to open it again. */
const STALLED = 6
const RETRY = 4
/** Ticks without an answer from the browser before the page says so. The answer still counts when it comes. */
const UNANSWERED = 12
/** Ticks without an answer until the players count as out of sight. */
const LATE = 2
/** Ticks without an answer until the worker is replaced: while the model is prepared, which can take long on a slow computer, and once it has answered. */
const SILENT = { before: 60, after: 10 }
const LEARN_TIMEOUT = 8000
/** Milliseconds between two pictures for a slow computer. With 30 a second from the camera that is every second one. */
const SLOWER = 45

/** Chrome's way to get the pictures of a camera as they come. A video shows them only with the next picture of the screen, half of one later on average. */
type PictureStream = new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> }
const { MediaStreamTrackProcessor: Processor } = globalThis as { MediaStreamTrackProcessor?: PictureStream }

const problemOf = (error: unknown): CameraProblem => {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'refused'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing'
    case 'NotReadableError':
    case 'AbortError':
      return 'busy'
    default:
      return 'failed'
  }
}

const supported = () =>
  typeof navigator.mediaDevices?.getUserMedia === 'function' &&
  typeof Worker === 'function' &&
  typeof OffscreenCanvas === 'function' &&
  typeof VideoFrame === 'function' &&
  'requestVideoFrameCallback' in HTMLVideoElement.prototype

export function createCameraSource(): CameraSource {
  const feed = createFeed()
  const why = asksWhy() ? createWhy() : null
  let players: Mode = 2
  let started = false
  /** Goes up whenever the camera is opened or closed, so late answers of an earlier try are ignored. */
  let turn = 0
  let video: HTMLVideoElement | null = null
  /** The newest picture, where they come straight from the camera. */
  let direct: VideoFrame | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let status: CameraStatus = 'off'
  let heads: readonly Spotted[] = []
  let roomStatus: RoomStatus = 'unknown'
  let retryIn = 0
  /** Ticks since the browser was asked for the camera, 0 when it has answered. */
  let asked = 0
  let quiet = 0
  let lastTick = 0

  let worker: Worker | null = null
  let waiting = 0
  /** Whether the model of this worker is ready, since its last answer. */
  let prepared = false
  let busy = false
  /** When the newest picture was taken, until it is passed on. */
  let newest = 0
  let sent = 0
  let least = 0
  let fresh = true
  /** The side of the player who was last seen alone, for when the pictures break off. */
  let seat: Side | null = null
  /** The same for the players of the home view: where on the stage they were. */
  let stood: PerSide<number | null> = [null, null]
  let spare: PerSide<Mask> = emptyMasks()
  /** The people on show live in one buffer while the worker fills the other. */
  let shownPeople = new Float32Array(PEOPLE_LENGTH)
  let sparePeople = new Float32Array(PEOPLE_LENGTH)
  let method: Method = 'gpu'
  let took = 0
  let learning: { promise: Promise<LearnResult>; answer: (result: LearnResult) => void } | null = null

  const setStatus = (next: CameraStatus) => {
    if (next === status) return
    status = next
    if (next !== 'ready') feed.clear({ time: performance.now(), status, room: roomStatus })
  }

  const tell = (message: ToWorker, transfer: Transferable[] = []) => worker?.postMessage(message, transfer)

  function startWorker() {
    worker?.terminate()
    busy = prepared = false
    waiting = 0
    fresh = true
    spare = emptyMasks()
    sparePeople = new Float32Array(PEOPLE_LENGTH)
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => hear(data)
    if (why) tell({ type: 'why' })
    worker.onerror = (event) => {
      event.preventDefault()
      console.warn('The part that finds people stopped.', event.message)
      worker?.terminate()
      worker = null
      if (started) fail('failed')
    }
  }

  function hear(message: FromWorker) {
    if (message.type === 'learned') {
      learning?.answer(message.result)
      return
    }
    if (message.type === 'why') {
      if (started && message.lines) why?.show(message.lines, { method, took })
      else why?.remove()
      return
    }
    busy = false
    waiting = 0
    ;({ method, took, room: roomStatus } = message)
    prepared = method !== 'room'
    // Late, from before the camera was closed
    sparePeople = message.people as typeof sparePeople
    if (!video || fresh) spare = message.masks
    else if (message.usable === 'yes') {
      status = 'ready'
      const shown = feed.latest().masks
      const { time, masks, present } = message
      if (present[0] !== present[1]) seat = present[0] ? 0 : 1
      else if (present[0] || players === 'all') seat = null
      ;[shownPeople, sparePeople] = [sparePeople, shownPeople]
      const people = unpackPeople(shownPeople)
      heads = message.heads
      stood = SIDES.map((side) => (players === 'all' && people.find((one) => one.side === side)?.head.x) || null) as PerSide<number | null>
      feed.show({ time, status, room: roomStatus, masks, present, people, hand: null })
      spare = shown
    } else {
      spare = message.masks
      if (message.usable === 'no') setStatus('failed')
      else if (status === 'ready') setStatus('starting')
    }
    pass()
  }

  /** Takes every picture straight from the camera. When that breaks off without a reason, the video takes over. */
  async function follow(source: HTMLVideoElement, track: MediaStreamTrack, Pictures: PictureStream) {
    const at = createMoments()
    try {
      const reader = new Pictures({ track }).readable.getReader()
      for (;;) {
        const { value: picture } = await reader.read()
        if (!picture) break
        if (source !== video) {
          picture.close()
          return void reader.cancel()
        }
        // Nobody sees a hidden page
        if (document.hidden) {
          picture.close()
          continue
        }
        direct?.close()
        direct = picture
        quiet = 0
        why?.taken()
        newest = at(picture.timestamp, performance.now())
        pass()
      }
    } catch (error) {
      console.warn('The pictures come from the video from now on.', error)
    }
    if (source === video && track.readyState === 'live') play(source)
  }

  function play(source: HTMLVideoElement) {
    direct?.close()
    direct = null
    watch(source)
    // Rejects when the camera is closed at once. A video that does not play is noticed as stalled.
    source.play().catch(() => {})
  }

  /** Notes every new picture of the video. */
  function watch(source: HTMLVideoElement) {
    source.requestVideoFrameCallback((now, picture) => {
      if (source !== video) return
      watch(source)
      quiet = 0
      why?.taken()
      newest = picture.captureTime ?? now
      pass()
    })
  }

  function grab(): VideoFrame | null {
    try {
      return direct?.clone() ?? (video && new VideoFrame(video))
    } catch {
      return null
    }
  }
  const now = () => {
    const picture = status === 'ready' ? grab() : null
    return picture && { picture, heads }
  }

  /** Passes the newest picture on, unless the worker still has one: then it follows as soon as the worker is free. */
  function pass() {
    if (busy || !worker || !video || !newest || newest - sent < least) return
    const picture = grab()
    if (!picture) return
    busy = true
    tell({ type: 'picture', picture, time: newest, players, fresh, seat, stood, masks: spare, people: sparePeople }, [picture, spare[0].buffer, spare[1].buffer, sparePeople.buffer])
    fresh = false
    sent = newest
    newest = 0
  }

  function close() {
    turn++
    if (open === now) open = null
    if (!video) return
    for (const track of (video.srcObject as MediaStream).getTracks()) {
      track.onended = null
      track.stop()
    }
    video.srcObject = null
    video = null
    direct?.close()
    direct = null
    newest = 0
    fresh = true
  }

  function fail(problem: CameraProblem) {
    close()
    setStatus(problem)
    retryIn = RETRY
  }

  async function openCamera() {
    close()
    const mine = turn
    retryIn = 0
    if (!worker) startWorker()
    let stream: MediaStream
    asked = 1
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      })
    } catch (error) {
      if (mine !== turn) return
      asked = 0
      const problem = problemOf(error)
      // A camera that was pulled out is not a new problem
      fail(problem === 'missing' && status === 'unplugged' ? 'unplugged' : problem)
      return
    }
    if (mine !== turn) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    asked = 0
    if (status === 'asking' || status === 'silent') setStatus('starting')
    for (const track of stream.getTracks()) track.onended = () => fail('unplugged')
    quiet = 0
    fresh = true
    why?.opened(stream.getVideoTracks()[0]!)
    video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: stream })
    open = now
    if (Processor) void follow(video, stream.getVideoTracks()[0]!, Processor)
    else play(video)
  }

  function tick() {
    const now = performance.now()
    const slept = now - lastTick > TICK * 4
    lastTick = now
    // A hidden page and a sleeping computer get no pictures, which is no fault of the camera
    if (slept || document.hidden) {
      quiet = waiting = 0
      return
    }
    if (asked > 0 && ++asked === UNANSWERED) void sayUnanswered()
    if (busy) waiting++
    // Chrome gives no new pictures while the graphics chip prepares the model, which is no fault of the camera
    if (waiting > 0) quiet = 0
    if (waiting > (prepared ? SILENT.after : SILENT.before)) startWorker()
    // The model is being prepared again
    else if (waiting > LATE && status === 'ready') setStatus('starting')
    if (video && ++quiet > STALLED) fail('stalled')
    else if (retryIn > 0 && --retryIn === 0) void retry()
  }

  /** Without this the page would load forever. */
  async function sayUnanswered() {
    const permission = await navigator.permissions.query({ name: 'camera' }).catch(() => null)
    if (started && asked > 0) setStatus(permission?.state === 'granted' ? 'silent' : 'asking')
  }

  /** Tries again without ever asking the person a second time. */
  async function retry() {
    if (status === 'refused') {
      const permission = await navigator.permissions.query({ name: 'camera' }).catch(() => null)
      if (!started || video || status !== 'refused') return
      if (permission?.state !== 'granted') {
        retryIn = RETRY
        return
      }
    }
    await openCamera()
  }

  const devicesChanged = () => {
    if (!video && status !== 'refused' && asked === 0) void openCamera()
  }

  return {
    ...feed.source,
    info: () => ({ method, took }),
    free() {
      stood = [null, null]
      tell({ type: 'free' })
    },
    slowDown: (on) => void (least = on ? SLOWER : 0),
    async start(options) {
      players = options.players
      if (started) return
      if (!supported()) return setStatus('unsupported')
      started = true
      setStatus('starting')
      lastTick = performance.now()
      timer = setInterval(tick, TICK)
      navigator.mediaDevices.addEventListener('devicechange', devicesChanged)
      await openCamera()
    },
    stop() {
      started = false
      why?.remove()
      clearInterval(timer)
      asked = 0
      navigator.mediaDevices?.removeEventListener('devicechange', devicesChanged)
      close()
      learning?.answer('failed')
      setStatus('off')
    },
    learnRoom() {
      if (learning) return learning.promise
      if (!started || !worker) return Promise.resolve('failed')
      let answer!: (result: LearnResult) => void
      const promise = new Promise<LearnResult>((resolve) => {
        const timeout = setTimeout(() => answer('failed'), LEARN_TIMEOUT)
        answer = (result) => {
          clearTimeout(timeout)
          learning = null
          resolve(result)
        }
      })
      learning = { promise, answer }
      tell({ type: 'learn' })
      return promise
    },
  }
}

