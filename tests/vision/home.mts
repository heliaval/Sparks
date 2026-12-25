/**
 * Runs in the page: sends a drawn cast through the real worker in the home view and notes what it finds next to where everybody really is.
 * Time comes from the scene, and the worker's own clock stands still, so the result does not depend on how busy the computer is.
 */
import type { Person } from '../../src/contracts.ts'
import type { FromWorker, Mode, ToWorker } from '../../src/vision/messages.ts'
import { PEOPLE_LENGTH, unpackPeople } from '../../src/vision/people.ts'
import type { Actor } from '../../tools/scene.mts'

export interface CastTrial {
  cast: Actor[]
  /** Scene seconds to run. It starts with a moment of empty room. */
  to: number
  fps?: number
  /** Teach the empty room first. */
  learn?: boolean
  /** Whom to look for, from which scene second on. Starts with 'all'. */
  modes?: [number, Mode][]
  /** Switches from 'all' to this many players as soon as somebody has a side. */
  joinWith?: 1 | 2
  /** `real` lets the worker measure how long it takes, as in the app. `slow` makes it believe this computer is too slow for a closer look at every picture, `verySlow` for the graphics chip. */
  clock?: 'real' | 'slow' | 'verySlow'
  /** Return pictures with the found lines drawn over the scene at these seconds. */
  pictures?: number[]
}
export interface Seen extends Omit<Person, 'outline' | 'gaps'> {
  /** Which of the cast this is, or -1. */
  actor: number
  gaps: number
  /** Share of the found and the real shape that they have in common, every fifth picture. */
  overlap: number | null
  /** Stage pixels the line moved since the last picture: the line itself (mean and worst), and the points along it (mean). */
  moved: [number, number, number] | null
}
export interface CastLog {
  method: string
  frames: { at: number; mode: Mode; took: number; present: boolean[]; cells: [number, number]; people: Seen[]; truth: (null | { head: [number, number, number]; hands: [number, number][]; shoulders: [number, number][] })[] }[]
  pictures: string[]
}

const toLine = (line: Float32Array) => {
  const path = new Path2D()
  for (let i = 0; i < line.length; i += 2) path.lineTo(line[i]!, line[i + 1]!)
  path.closePath()
  return path
}
/** Distance from each point of one line to the other line: mean and worst. */
function apart(a: Float32Array, b: Float32Array): [number, number] {
  let [sum, worst] = [0, 0]
  for (let i = 0; i < a.length; i += 2) {
    let near = Infinity
    for (let j = 0, k = b.length - 2; j < b.length; k = j, j += 2) {
      const [dx, dy] = [b[j]! - b[k]!, b[j + 1]! - b[k + 1]!]
      const t = Math.min(1, Math.max(0, ((a[i]! - b[k]!) * dx + (a[i + 1]! - b[k + 1]!) * dy) / (dx * dx + dy * dy || 1)))
      near = Math.min(near, Math.hypot(a[i]! - b[k]! - dx * t, a[i + 1]! - b[k + 1]! - dy * t))
    }
    sum += near
    worst = Math.max(worst, near)
  }
  return [(sum * 2) / a.length, worst]
}

export async function watchCast(trial: CastTrial): Promise<CastLog> {
  const { drawScene, actorAt, DEFAULT_SCENE } = (await import(/* @vite-ignore */ '/tools/scene.mts' as string)) as typeof import('../../tools/scene.mts')
  const { cast, to, fps = 30, learn = false } = trial
  const scene = { ...DEFAULT_SCENE, people: 0 as const, cast }
  const canvas = () => new OffscreenCanvas(640, 360).getContext('2d', { willReadFrequently: true })! as unknown as CanvasRenderingContext2D
  const [camera, truth, found] = [canvas(), canvas(), canvas()]
  const worker = new Worker(trial.clock === 'real' ? '/src/vision/worker.ts?worker_file&type=module' : `/tests/vision/still-worker.mts?step=${trial.clock ? { slow: 12, verySlow: 40 }[trial.clock] : 0.01}`, { type: 'module' })
  let answer: (message: Extract<FromWorker, { type: 'result' }>) => void = () => {}
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => (data.type === 'result' ? answer(data) : undefined)
  let masks: [Uint8Array, Uint8Array] = [new Uint8Array(14400), new Uint8Array(14400)]
  let buffer = new Float32Array(PEOPLE_LENGTH)
  let time = 1000
  let fresh = true
  let mode: Mode = 'all'
  const show = async (seconds: number) => {
    drawScene(camera, seconds, scene)
    const picture = new VideoFrame(camera.canvas as unknown as OffscreenCanvas, { timestamp: time * 1000 })
    time += 1000 / fps
    const result = await new Promise<Extract<FromWorker, { type: 'result' }>>((resolve) => {
      answer = resolve
      const message: ToWorker = { type: 'picture', picture, time, players: mode, fresh, seat: null, stood: [null, null], masks, people: buffer }
      worker.postMessage(message, [picture, masks[0].buffer, masks[1].buffer, buffer.buffer])
    })
    fresh = false
    masks = result.masks as typeof masks
    buffer = result.people as typeof buffer
    return result
  }
  const giveUp = performance.now() + 30_000
  while ((await show(-1)).method === 'room' && performance.now() < giveUp) await new Promise((done) => setTimeout(done, 50))
  if (learn) {
    worker.postMessage({ type: 'learn' } satisfies ToWorker)
    for (let i = 0; i < 40; i++) await show(-1)
  }

  const log: CastLog = { method: '', frames: [], pictures: [] }
  const before = new Map<number, Float32Array>()
  const wanted = [...(trial.pictures ?? [])]
  for (let k = Math.round(0.8 * fps); k < to * fps; k++) {
    const at = k / fps
    for (const [from, next] of trial.modes ?? []) if (at >= from) mode = next
    const { took, present, method } = await show(at)
    log.method = method
    const people = unpackPeople(buffer)
    const actors = cast.map((actor) => actorAt(actor, at))
    const measured = k % 5 === 0
    if (measured && people.length) drawScene(truth, at, scene, true)
    const real = measured && people.length ? truth.getImageData(0, 0, 640, 360).data : null
    const seen = people.map(({ outline, gaps, ...person }): Seen => {
      let actor = -1
      let near = 120
      actors.forEach((one, n) => {
        // A piece in front of someone, or someone else passing at another distance, is not them
        const alike = one !== null && Math.abs(Math.log(person.head.r / one.head.r)) < 0.55
        const far = alike ? Math.hypot(one.head.x - person.head.x, one.head.y - person.head.y) : Infinity
        if (far < near) [near, actor] = [far, n]
      })
      let overlap: number | null = null
      if (real && actor >= 0) {
        found.setTransform(1, 0, 0, 1, 0, 0)
        found.fillStyle = '#000'
        found.fillRect(0, 0, 640, 360)
        // The scene is not mirrored, the outline is
        found.setTransform(-0.5, 0, 0, 0.5, 640, 0)
        found.fillStyle = '#fff'
        found.fill(toLine(outline))
        found.fillStyle = '#000'
        for (const gap of gaps) found.fill(toLine(gap))
        const mine = found.getImageData(0, 0, 640, 360).data
        const [r, g, b] = [[255, 0, 0], [0, 0, 255], [0, 255, 0], [255, 255, 0]][actor % 4]!
        let [both, either] = [0, 0]
        for (let i = 0; i < mine.length; i += 4) {
          const is = real[i]! > 127 === (r === 255) && real[i + 1]! > 127 === (g === 255) && real[i + 2]! > 127 === (b === 255)
          const has = mine[i]! > 127
          if (is && has) both++
          if (is || has) either++
        }
        overlap = both / either
      }
      const old = before.get(person.id)
      let along = 0
      if (old) for (let i = 0; i < outline.length; i += 2) along += Math.hypot(outline[i]! - old[i]!, outline[i + 1]! - old[i + 1]!) * 2 / outline.length
      const moved = old ? ([...apart(outline, old), along] as [number, number, number]) : null
      before.set(person.id, outline.slice())
      return { ...person, actor, gaps: gaps.length, overlap, moved }
    })
    const cells = masks.map((mask) => mask.reduce((sum, v) => sum + (v > 127 ? 1 : 0), 0)) as [number, number]
    log.frames.push({ at, mode, took, present, cells, people: seen, truth: actors.map((one) => one && { head: [one.head.x, one.head.y, one.head.r], hands: one.hands, shoulders: one.shoulders }) })
    if (trial.joinWith && mode === 'all' && people.some((person) => person.side !== null)) mode = trial.joinWith

    if (wanted.length && at >= wanted[0]!) {
      wanted.shift()
      const page = canvas()
      page.setTransform(-1, 0, 0, 1, 640, 0)
      page.globalAlpha = 0.45
      page.drawImage(camera.canvas, 0, 0)
      page.globalAlpha = 1
      page.setTransform(0.5, 0, 0, 0.5, 0, 0)
      people.forEach((person) => {
        page.strokeStyle = person.side === null ? '#fff' : person.side ? '#f80' : '#5b4cff'
        page.lineWidth = 5
        page.stroke(toLine(person.outline))
        for (const gap of person.gaps) page.stroke(toLine(gap))
        const dot = ({ x, y, confidence }: { x: number; y: number; confidence: number }, r: number, color: string) => {
          if (!confidence) return
          page.strokeStyle = color
          page.lineWidth = 1 + 5 * confidence
          page.beginPath()
          page.arc(x, y, r, 0, 7)
          page.stroke()
        }
        dot(person.head, person.head.r, '#0ff')
        for (const place of person.shoulders) dot(place, 8, '#0f0')
        for (const place of person.hands) dot(place, 14, '#f0f')
        page.fillStyle = '#ff0'
        page.font = '26px monospace'
        page.fillText(`${person.id} ${person.raise.toFixed(2)} s${person.size.toFixed(2)}`, person.head.x - 60, Math.max(24, person.head.y - person.head.r - 12))
      })
      const blob = await (page.canvas as unknown as OffscreenCanvas).convertToBlob()
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let text = ''
      for (const byte of bytes) text += String.fromCharCode(byte)
      log.pictures.push(btoa(text))
    }
  }
  worker.terminate()
  return log
}
