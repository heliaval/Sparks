/**
 * Runs in the page: sends drawn pictures of the simulated room through the real worker and compares its outlines with the drawn people.
 * Time comes from the scene, so the result does not depend on how busy the computer is.
 */
import type { FromWorker, ToWorker } from '../../src/vision/messages.ts'
import { PEOPLE_LENGTH } from '../../src/vision/people.ts'
import type { SceneOptions } from '../../tools/scene.mts'

export interface Trial {
  scene?: Partial<SceneOptions>
  /** Shirt colors, stage left then right. */
  shirts?: [string, string]
  /** Scene seconds to measure. */
  from: number
  to: number
  fps?: number
  players?: 1 | 2
  /** Teach the empty room first. */
  learn?: boolean
  /** The whole picture is at 15%, falls to 45% at second 12, or swings between 50% and 100%. */
  light?: 'dark' | 'lampOff' | 'exposure'
  /** Someone small walks behind the players while true. */
  walker?: boolean
  /** The camera is pushed aside at this scene second. */
  pushed?: number
  /** The test kept the model from loading: do not wait for it. */
  noModel?: boolean
  /** Also return pictures of the outlines at these scene seconds. */
  pictures?: number[]
}

export interface Measured {
  method: string
  /** Scene seconds at which the room changed state. */
  room: [number, string][]
  frames: number
  /** Shared area divided by joined area of outline and drawn person: mean and worst tenth. */
  overlap: [number, number]
  /** Share of the drawn people that is missing, and of the outline that is nobody. */
  missing: number
  extra: number
  /** Cells given to the wrong player: mean and most per picture. */
  wrongOwner: [number, number]
  /** Cells that change although the drawn person does not, per picture. */
  flicker: number
  /** Cells in the outlines while the room is empty: most per picture. */
  falseCells: number
  /** Scene seconds at which presence changed. */
  presence: [number, boolean, boolean][]
  took: { median: number; p95: number }
  pictures: string[]
}

export async function measure(trial: Trial): Promise<Measured> {
  const { drawScene, DEFAULT_SCENE, sceneTimes } = (await import(/* @vite-ignore */ '/tools/scene.mts' as string)) as typeof import('../../tools/scene.mts')
  const { fps = 30, players = 2, shirts, learn = false } = trial
  const scene = { ...DEFAULT_SCENE, ...trial.scene }
  const times = sceneTimes(scene)
  const canvas = (width: number, height: number) => {
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
    return context as unknown as CanvasRenderingContext2D
  }
  const camera = canvas(640, 360)
  const truthFull = canvas(640, 360)
  const truth = canvas(160, 90)
  if (shirts) {
    // The scene has fixed clothes: swap their colors on the way to the canvas
    const swap = new Map([['#24455f', shirts[0]], ['#8d2f3c', shirts[1]]])
    for (const name of ['fillStyle', 'strokeStyle'] as const) {
      const own = Object.getOwnPropertyDescriptor(OffscreenCanvasRenderingContext2D.prototype, name)!
      Object.defineProperty(camera, name, { get: () => own.get!.call(camera), set: (v) => own.set!.call(camera, swap.get(v) ?? v) })
    }
  }

  const worker = new Worker('/src/vision/worker.ts?worker_file&type=module', { type: 'module' })
  let answer: (message: FromWorker) => void = () => {}
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => (data.type === 'result' ? answer(data) : undefined)
  let masks: [Uint8Array, Uint8Array] = [new Uint8Array(14400), new Uint8Array(14400)]
  let people = new Float32Array(PEOPLE_LENGTH)
  let fresh = true
  const show = async (seconds: number, time: number) => {
    drawScene(camera, seconds, scene)
    if (trial.walker) {
      const x = ((seconds * 90) % 900) - 100
      camera.fillStyle = '#5b3f63'
      camera.fillRect(x, 130, 38, 90)
      camera.fillStyle = '#30343c'
      camera.fillRect(x + 4, 215, 12, 70)
      camera.fillRect(x + 22, 215, 12, 70)
      camera.fillStyle = '#b98a70'
      camera.beginPath()
      camera.arc(x + 19, 114, 13, 0, 7)
      camera.fill()
    }
    const light = trial.light === 'dark' ? 0.15 : trial.light === 'lampOff' ? (seconds > 12 ? 0.45 : 1) : trial.light === 'exposure' ? 0.75 + 0.25 * Math.sin(seconds * 3) : 1
    if (light !== 1) {
      camera.fillStyle = `rgb(0 0 0 / ${1 - light})`
      camera.fillRect(0, 0, 640, 360)
    }
    if (trial.pushed !== undefined && seconds >= trial.pushed) {
      camera.setTransform(1, 0, 0, 1, 0, 0)
      camera.drawImage(camera.canvas, 45, 12)
    }
    const picture = new VideoFrame(camera.canvas as unknown as OffscreenCanvas, { timestamp: time * 1000 })
    const result = await new Promise<Extract<FromWorker, { type: 'result' }>>((resolve) => {
      answer = (message) => message.type === 'result' && resolve(message)
      const message: ToWorker = { type: 'picture', picture, time, players, fresh, seat: null, stood: [null, null], masks, people }
      worker.postMessage(message, [picture, masks[0].buffer, masks[1].buffer, people.buffer])
    })
    fresh = false
    masks = result.masks as typeof masks
    people = result.people as typeof people
    return result
  }

  // Wait for the model
  let time = 1000
  let result = await show(0, time)
  const giveUp = performance.now() + 30_000
  while ((trial.noModel ? result.method !== 'room' || performance.now() < giveUp - 29_000 : result.method === 'room') && performance.now() < giveUp) {
    await new Promise((done) => setTimeout(done, 50))
    result = await show(0, (time += 33))
  }
  if (learn) {
    worker.postMessage({ type: 'learn' } satisfies ToWorker)
    for (let i = 0; i < 40; i++) await show(i / 30, (time += 33))
  }

  const overlaps: number[] = []
  const took: number[] = []
  const wrong: number[] = []
  const out: Measured = { method: '', room: [], frames: 0, overlap: [0, 0], missing: 0, extra: 0, wrongOwner: [0, 0], flicker: 0, falseCells: 0, presence: [], took: { median: 0, p95: 0 }, pictures: [] }
  let [real, missing, extra, flicker] = [0, 0, 0, 0]
  let previous: Uint8Array | null = null
  let previousTruth: Uint8Array | null = null
  const wanted = [...(trial.pictures ?? [])]
  for (let k = 0; k < Math.round((trial.to - trial.from) * fps); k++) {
    const seconds = trial.from + k / fps
    result = await show(seconds, (time += 1000 / fps))
    took.push(result.took)
    const [left, right] = result.present
    if (out.room.at(-1)?.[1] !== result.room) out.room.push([+seconds.toFixed(2), result.room])
    const last = out.presence.at(-1)
    if (!last || last[1] !== left || last[2] !== right) out.presence.push([+seconds.toFixed(2), left, right])
    drawScene(truthFull, seconds, scene, true)
    truth.setTransform(-1, 0, 0, 1, 160, 0)
    truth.drawImage(truthFull.canvas, 0, 0, 160, 90)
    const drawn = truth.getImageData(0, 0, 160, 90).data
    const owner = new Uint8Array(14400)
    const now = new Uint8Array(14400)
    let [both, either, area, mistaken] = [0, 0, 0, 0]
    for (let i = 0; i < 14400; i++) {
      owner[i] = drawn[i * 4]! > 127 ? 1 : drawn[i * 4 + 2]! > 127 ? 2 : 0
      now[i] = masks[0][i]! > 127 ? 1 : masks[1][i]! > 127 ? 2 : 0
      if (owner[i]) area++
      if (owner[i] && now[i]) both++
      if (owner[i] || now[i]) either++
      if (owner[i] && now[i] && owner[i] !== now[i]) mistaken++
      if (owner[i] && !now[i]) missing++
      if (!owner[i] && now[i]) extra++
      if (previous && previousTruth && previous[i] !== now[i] && previousTruth[i] === owner[i]) flicker++
    }
    if (seconds < times.enter) out.falseCells = Math.max(out.falseCells, either)
    else if (area > 300) {
      overlaps.push(both / either)
      wrong.push(mistaken)
      real += area
    }
    previous = now
    previousTruth = owner
    if (wanted.length && seconds >= wanted[0]!) {
      wanted.shift()
      const page = canvas(480, 270)
      const paint = page.createImageData(160, 90)
      // Red is stage left, blue stage right; pale is right, bright is wrong
      for (let i = 0; i < 14400; i++) paint.data.set([now[i] === 1 ? 255 : owner[i] ? 90 : 0, owner[i] ? 150 : 0, now[i] === 2 ? 255 : owner[i] ? 90 : 0, 255], i * 4)
      const cells = canvas(160, 90)
      cells.putImageData(paint, 0, 0)
      page.imageSmoothingEnabled = false
      page.drawImage(cells.canvas, 0, 0, 480, 270)
      const blob = await (page.canvas as unknown as OffscreenCanvas).convertToBlob()
      out.pictures.push(await new Promise((done) => {
        const reader = new FileReader()
        reader.onload = () => done((reader.result as string).split(',')[1]!)
        reader.readAsDataURL(blob)
      }))
    }
  }
  worker.terminate()
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1)
  const at = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.floor(list.length * share)] ?? 0
  const round = (v: number, digits = 3) => +v.toFixed(digits)
  out.method = result.method
  out.frames = took.length
  out.overlap = [round(mean(overlaps)), round(at(overlaps, 0.1))]
  out.missing = round(missing / (real || 1))
  out.extra = round(extra / (real || 1))
  out.wrongOwner = [round(mean(wrong), 1), Math.max(0, ...wrong)]
  out.flicker = round(flicker / took.length, 1)
  out.took = { median: round(at(took, 0.5), 1), p95: round(at(took, 0.95), 1) }
  return out
}
