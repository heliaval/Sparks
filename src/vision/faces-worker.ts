/** Reads the faces of the players, away from the page's own thread. Only the name of a drawn face leaves this file. */
import { STAGE, type PerSide } from '../contracts'
import { choose, measure, type FaceName, type Spot } from './expression'
import { loadFaceModel, type FaceModel } from './face-model'
import { cut } from './picture'
import type { FromFaces, ToFaces } from './faces-messages'

const page = globalThis as unknown as { onmessage: (event: MessageEvent<ToFaces>) => void; postMessage(message: FromFaces): void }

/** Both heads lie side by side in one picture, so one run of the model reads both. */
const TILE = 256
const both = new OffscreenCanvas(TILE * 2, TILE).getContext('2d')!
both.imageSmoothingQuality = 'medium'
/** Half the width of the part around a head, in radii of the head. */
const AROUND = 1.7

/** A lost drawing context, for example after sleep, needs a new worker. */
const lost = () => page.postMessage({ type: 'lost' })
const model: Promise<FaceModel> = loadFaceModel(lost)
model
  .then(async (model) => {
    // The first run prepares the graphics chip
    await model.find(both.canvas)
    page.postMessage({ type: 'ready' })
  })
  .catch(lost)

function read(found: Spot[][], side: 0 | 1): FaceName | null {
  const middle = (points: Spot[]) => Math.abs(points[1]!.x * 2 - side - 0.5)
  // Somebody else may look into the part around a head
  const mine = found.filter((points) => middle(points) < 0.3).sort((a, b) => middle(a) - middle(b))[0]
  return mine ? choose(measure(mine.map(({ x, y }) => ({ x: x * TILE * 2, y: y * TILE })))) : null
}

page.onmessage = async ({ data: { picture, heads } }) => {
  const started = performance.now()
  const { left, top, width, height } = cut(picture)
  const scale = width / STAGE.width
  both.setTransform(1, 0, 0, 1, 0, 0)
  both.fillStyle = '#777'
  both.fillRect(0, 0, TILE * 2, TILE)
  heads.forEach((head, side) => {
    if (!head) return
    const half = AROUND * head.r * scale
    const [x, y] = [left + width - head.x * scale, top + head.y * scale]
    both.save()
    both.beginPath()
    both.rect(side * TILE, 0, TILE, TILE)
    both.clip()
    // Mirrored, as on the screen
    both.setTransform(-TILE / half / 2, 0, 0, TILE / half / 2, side * TILE + TILE / 2, TILE / 2)
    both.drawImage(picture, left, top, width, height, left - x, top - y, width, height)
    both.restore()
  })
  picture.close()
  let faces: PerSide<FaceName | null> = [null, null]
  try {
    const found = await (await model).find(both.canvas)
    faces = [heads[0] && read(found, 0), heads[1] && read(found, 1)]
  } catch (error) {
    console.warn('Reading faces stopped.', error)
    lost()
  }
  both.setTransform(1, 0, 0, 1, 0, 0)
  both.clearRect(0, 0, TILE * 2, TILE)
  page.postMessage({ type: 'faces', faces, took: performance.now() - started })
}
