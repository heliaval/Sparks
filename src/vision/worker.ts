/** Finds the players in each camera picture, away from the page's own thread. Pictures never leave this file. */
import { GRID, type PerSide, type RoomStatus } from '../contracts'
import { Closer, type Part } from './closer'
import type { FromWorker, Method, ToWorker } from './messages'
import { loadModel, type Model } from './model'
import { packPeople } from './people'
import { cut } from './picture'
import { Players } from './players'
import { Backdrop, MOVED, averageRoom, compare, finish, movement } from './room'
import { Slowness } from './slowness'

const page = globalThis as unknown as { onmessage: (event: MessageEvent<ToWorker>) => void; postMessage(message: FromWorker, transfer?: Transferable[]): void }

/** Milliseconds until the best method is tried again after giving it up. */
const TRY_AGAIN = 120_000
const LOAD_TIMEOUT = 30_000
const FIND_TIMEOUT = 1500
/** A method that stops working gets another start, unless it stopped within this many milliseconds before. */
const AGAIN = 60_000
/** Seconds a sign must last before the room counts as changed or as empty. */
const SURE = 2
const LEARN_SECONDS = 1
/** Milliseconds a picture may take with a closer look. Slower computers look closer only at every second picture while somebody is there. */
const BUDGET = 25
/** Body cells above which the room is not empty. */
const SOMEONE = 200

const context2d = (width: number, height: number, willReadFrequently: boolean) => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently })!
/** What the model sees, at the size it was made for. */
const view = context2d(256, 144, false)
/** What the model sees of a closer look. */
const near = context2d(256, 144, false)
/**
 * At the size of a mask, one below the other: the model's answer, the camera picture, and the answer to the closer look.
 * Reading waits until the graphics chip has done everything it was given, so all three are read at once.
 */
const joined = context2d(GRID.width, GRID.height * 3, false)
/** The camera picture at the size of a mask, for when there is no model. */
const small = context2d(GRID.width, GRID.height, true)

const closer = new Closer()
const backdrop = new Backdrop()
const slowness = new Slowness()
/** Milliseconds a picture with a closer look takes, and pictures since the last one. */
let withNear = 19
let sinceNear = 0

const players = new Players()
const body = new Float32Array(GRID.length)

let method: Method = 'gpu'
let model: Model | null = null
let loading = false
/** Goes up with every switch, so a model that comes too late is dropped. */
let turn = 0
let gaveUpAt = 0
let stoppedAt = -Infinity

/** Whether the empty room was learned. Its picture is in `backdrop` and stays in this file. */
let learned = false
let changed = false
/** Seconds the room has looked different from `changed`, and seconds without anyone. */
let doubt = 0
let empty = 0
let learning: { samples: Uint8ClampedArray[]; seconds: number; occupied: number; asked: boolean } | null = null

let lastTime = 0
/** Whether the page asked what is seen of each person. */
let why = false
let brightness = 128

/** A model whose graphics chip went away may never answer. */
function inTime<T>(answer: Promise<T>, limit: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('No answer')), limit)
  })
  return Promise.race([answer, late]).finally(() => clearTimeout(timer))
}

/** Switches to the given method. When it does not start, the next one is tried. */
async function switchTo(next: Method): Promise<void> {
  const mine = ++turn
  model?.close()
  model = null
  method = next
  slowness.start()
  loading = next !== 'room'
  if (next !== 'gpu') gaveUpAt = performance.now()
  if (next === 'room') return
  let made: Model | null = null
  try {
    made = await loadModel(next, () => {
      if (mine === turn) void switchTo(next)
    })
    // The first run prepares the graphics chip and can take seconds
    const first = await inTime(made.find(view.canvas), LOAD_TIMEOUT)
    if (mine !== turn) {
      first.close()
      return made.close()
    }
    addAnswer(first, 0, WHOLE)
    joined.getImageData(0, 0, GRID.width, joined.canvas.height)
    model = made
    loading = false
  } catch (error) {
    console.warn(`Finding people with the ${next} did not start.`, error)
    made?.close()
    if (mine === turn) giveUp()
  }
}
const giveUp = () => void switchTo(method === 'gpu' ? 'cpu' : 'room')

const WHOLE: Part = { x: 0, y: 0, width: 1, height: 1 }
/** Puts an answer of the model into one third of `joined`, at the place of its part, and lets go of it. */
function addAnswer(found: ImageBitmap, third: 0 | 2, { x, y, width, height }: Part): void {
  const top = third * GRID.height
  joined.setTransform(1, 0, 0, 1, 0, 0)
  joined.clearRect(0, top, GRID.width, GRID.height)
  joined.imageSmoothingQuality = third ? 'medium' : 'low'
  joined.drawImage(found, x * GRID.width, top + y * GRID.height, width * GRID.width, height * GRID.height)
  // The camera picture has to be made small in the same way every time, or it differs from the room it is compared with
  joined.imageSmoothingQuality = 'low'
  found.close()
}

/** Draws that part mirrored over the whole width, from `y` down. */
function paint(context: OffscreenCanvasRenderingContext2D, picture: VideoFrame | ImageBitmap, y = 0, tall = context.canvas.height): void {
  const { left, top, width, height } = cut(picture)
  context.setTransform(-1, 0, 0, 1, context.canvas.width, y)
  context.drawImage(picture, left, top, width, height, 0, 0, context.canvas.width, tall)
}

/** Draws everything the model is asked about. A dark picture is brightened for it. */
function draw(picture: VideoFrame | ImageBitmap, part: Part | null): void {
  view.filter = brightness < 60 ? `brightness(${Math.min(4, 90 / Math.max(1, brightness)).toFixed(1)})` : 'none'
  paint(view, picture)
  paint(joined, picture, GRID.height, GRID.height)
  if (!part) return
  const { left, top, width, height } = cut(picture)
  near.filter = view.filter
  near.setTransform(-1, 0, 0, 1, near.canvas.width, 0)
  near.drawImage(picture, left + (1 - part.x - part.width) * width, top + part.y * height, part.width * width, part.height * height, 0, 0, near.canvas.width, near.canvas.height)
}

interface Look {
  /** The camera picture at the size of a mask. */
  pixels: Uint8ClampedArray
  /** The model's answer in every fourth value, or null without a model. */
  sure: Uint8ClampedArray | null
}
/** Without the model: only the picture. */
function plainLook(picture: VideoFrame | ImageBitmap): Look {
  paint(small, picture)
  return { pixels: small.getImageData(0, 0, GRID.width, GRID.height).data, sure: null }
}

/** Asks the model about the picture and about one part of it closer. */
async function askModel(model: Model, picture: VideoFrame | ImageBitmap, part: Part | null): Promise<Look> {
  draw(picture, part)
  addAnswer(await inTime(model.find(view.canvas), FIND_TIMEOUT), 0, WHOLE)
  if (part) addAnswer(await inTime(model.find(near.canvas), FIND_TIMEOUT), 2, part)
  const { data } = joined.getImageData(0, 0, GRID.width, GRID.height * (part ? 3 : 2))
  const third = GRID.length * 4
  const pixels = data.subarray(third, third * 2)
  if (part) closer.keep(data.subarray(third * 2), pixels, part)
  return { pixels, sure: data.subarray(0, third) }
}

/** Fills `body` with how sure each cell is a body. */
function findBodies({ pixels, sure }: Look, seconds: number, everyone: boolean): void {
  if (sure) for (let i = 0; i < GRID.length; i++) body[i] = sure[i * 4 + 3]! / 255
  if (!learned) {
    if (!sure) return void body.fill(0)
    if (everyone) closer.addTo(body, pixels, seconds, null)
    const { different } = backdrop.look(pixels, body, seconds)
    backdrop.clear(body, different)
    finish(body, different, players.heads())
    return
  }
  // Without the model nobody can tell a person who stands still from a new chair, so the room stays as it is
  const { different, mismatch } = sure ? backdrop.look(pixels, body, seconds) : compare(pixels, backdrop.picture, body)
  if (sure) {
    if (!changed) for (let i = 0; i < GRID.length; i++) body[i] = sharpen(body[i]!, different[i]!)
    if (everyone) closer.addTo(body, pixels, seconds, changed ? null : different)
    backdrop.clear(body, different)
    finish(body, different, players.heads())
  } else body.set(different)
  let share = 0
  for (const value of different) if (value > 0.5) share++
  const off = sure ? mismatch > MOVED : share > GRID.length * 0.7
  doubt = off === changed ? 0 : doubt + seconds
  if (doubt > SURE) {
    changed = off
    doubt = 0
    // Learned from what is there now, wherever nobody stands
    if (changed && sure) backdrop.reset()
  }
  // A picture that matches nothing would be one large body
  if (!sure && (off || changed)) body.fill(0)
}

/** Where the model hesitates, mostly at edges, the comparison with the empty room decides. */
const sharpen = (sure: number, different: number) => sure + 4 * sure * (1 - sure) * 0.8 * (different - 0.5)

/** Takes in one picture for learning the room, and finishes after a second. */
function learn(pixels: Uint8ClampedArray, bodyCells: number, seconds: number): void {
  if (!learning) return
  const { samples } = learning
  samples.push(pixels.slice())
  learning.seconds += seconds
  // Learning on its own, even one small person or anything that moves is too much
  const someone = !learning.asked && players.people.length > 0 ? true : model && learning.asked ? bodyCells > SOMEONE : movement(samples[0]!, pixels) > 0.02
  if (someone) learning.occupied++
  if (samples.length < 8 || learning.seconds < LEARN_SECONDS) return
  const occupied = learning.occupied > samples.length / 4
  if (!occupied) {
    backdrop.learn(averageRoom(samples))
    learned = true
    changed = false
    doubt = 0
    players.reset()
  }
  if (learning.asked || !occupied) page.postMessage({ type: 'learned', result: occupied ? 'occupied' : 'learned' })
  learning = null
}

async function look({ picture, time, players: mode, fresh, seat, stood, masks, people }: Extract<ToWorker, { type: 'picture' }>): Promise<void> {
  const started = performance.now()
  if (fresh) {
    players.goOn(mode, seat, stood)
    closer.reset()
    if (!learned) backdrop.reopen()
    body.fill(0)
    lastTime = 0
  }
  const seconds = lastTime ? Math.min(0.25, Math.max(0.001, (time - lastTime) / 1000)) : 1 / 30
  lastTime = time
  const everyone = mode === 'all'
  const quick = withNear < BUDGET || !players.maybe.length
  const part = everyone && model && !slowness.noCloser && ++sinceNear >= (quick ? 1 : 2) ? closer.next(players.maybe) : null
  if (part) sinceNear = 0

  const using = model
  let seen: Look
  try {
    seen = using ? await askModel(using, picture, part) : plainLook(picture)
    findBodies(seen, seconds, everyone)
  } catch (error) {
    seen = plainLook(picture)
    body.fill(0)
    if (using && using === model) {
      console.warn('Finding people stopped and starts again.', error)
      const often = performance.now() - stoppedAt < AGAIN
      stoppedAt = performance.now()
      if (often) giveUp()
      else void switchTo(method)
    }
  }
  picture.close()
  const { pixels } = seen
  let sum = 0
  for (let i = 1; i < pixels.length; i += 64) sum += pixels[i]!
  brightness += ((sum * 64) / pixels.length - brightness) * 0.2
  let bodyCells = 0
  for (const value of body) if (value > 0.5) bodyCells++
  empty = bodyCells < SOMEONE / 4 ? empty + seconds : 0
  learn(pixels, bodyCells, seconds)
  // The camera was moved or the light changed: learn the room again as soon as it is empty. In the home view nobody has to ask for the first time either.
  if ((changed || (everyone && !learned)) && model && !learning && empty > SURE) learning = { samples: [], seconds: 0, occupied: 0, asked: false }

  const present: PerSide<boolean> = [...players.update(body, seconds, mode, masks)]
  packPeople(players.people, people)
  if (why) page.postMessage({ type: 'why', lines: everyone ? players.why() : null })
  const took = performance.now() - started
  const status: RoomStatus = !learned ? 'unknown' : changed ? 'changed' : 'learned'
  // Without the model and without a room nobody can be found, and the room is learned only with the model.
  const usable = model || learned ? 'yes' : loading ? 'loading' : 'no'
  page.postMessage({ type: 'result', time, masks, people, heads: players.heads(), present, usable, room: status, method: model ? method : 'room', took }, [masks[0].buffer, masks[1].buffer, people.buffer as ArrayBuffer])

  // One long standstill must not count as many slow pictures
  if (part) withNear += (Math.min(took, 4 * BUDGET) - withNear) * 0.1
  if (everyone && model && method !== 'room') {
    const next = slowness.judge(method, took, performance.now())
    if (next !== method && (next !== 'room' || learned)) void switchTo(next)
  }
  if (method !== 'gpu' && !loading && empty > SURE && performance.now() - gaveUpAt > TRY_AGAIN) {
    gaveUpAt = performance.now()
    void switchTo('gpu')
  }
}

page.onmessage = ({ data }) => {
  if (data.type === 'picture') void look(data)
  else if (data.type === 'free') players.free()
  else if (data.type === 'why') why = true
  else learning = { samples: [], seconds: 0, occupied: 0, asked: true }
}
void switchTo('gpu')
