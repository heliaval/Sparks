/**
 * Makes a video file for Chrome's --use-file-for-fake-video-capture. The same options reuse the same file.
 * From a test: await makeClip({ people: 1, seated: true })
 * With passersby or gestures: await makeClip(castScene('passersby')), or --cast passersby. The names are in CASTS in scene.mts.
 * From a shell: npm run clip -- --people 1 --place right --seated --leaver left --empty 8 --play 12
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { CASTS, DEFAULT_SCENE, sceneTimes, type Actor, type CastName, type SceneOptions } from './scene.mts'

export const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

/** Chrome plays every .mjpeg file at this speed. */
const FPS = 30
const SIZE = { width: 640, height: 360 }

export interface Clip {
  file: string
  /** When things happen, in seconds from the first picture. Chrome starts at the first picture each time the camera opens, and repeats at `end`. */
  times: ReturnType<typeof sceneTimes>
}

/** A scene with only a ready cast in it, as long as they need. */
export function castScene(name: CastName): Partial<SceneOptions> {
  const cast: Actor[] = CASTS[name]
  return { people: 0, cast, empty: 0, play: Math.max(...cast.map(({ to }) => to)) - 3 }
}

/** Seconds until the clip of a visit repeats. The arms hang then, so the joint does not show. */
export const LOOP = 24
/**
 * Two people, or only the left one, who stay for good. Each raises a hand once per `LOOP`, which joins, skips an opening or starts the next game, and plays in between with sweeping arms.
 * The second one is `late` by some seconds. Somebody who does several things is several of the cast, each in the place of the one before.
 */
export function visitScene({ alone = false, late = 0.4 } = {}): Partial<SceneOptions> {
  const nobody: Actor = { x: 0, size: 1, from: 0, to: 0 }
  const parts = (x: number, raised: number): Actor[] => [
    { x, size: 1, from: 0, to: raised + 3, act: 'one', actFrom: raised, actTo: raised + 2.4 },
    { x, size: 1, from: raised + 3, to: LOOP, act: 'sweep', actFrom: raised + 3.2, actTo: LOOP - 0.8 },
  ]
  const [left, right] = [parts(330, 1), parts(950, 1 + late)]
  // Clothes go by the place in the cast, four in all
  const cast = [0, 1].flatMap((k) => [left[k]!, alone ? nobody : right[k]!, nobody, nobody])
  return { people: 0, cast, empty: 0, play: LOOP - 5 }
}

export async function makeClip(options: Partial<SceneOptions> = {}): Promise<Clip> {
  const scene = { ...DEFAULT_SCENE, ...options }
  const times = sceneTimes(scene)
  const source = await readFile(new URL('./scene.mts', import.meta.url), 'utf8')
  const key = createHash('sha256').update(JSON.stringify([scene, SIZE, FPS]) + source).digest('hex').slice(0, 10)
  const folder = new URL('../generated/clips/', import.meta.url)
  const file = fileURLToPath(new URL(`${scene.cast ? 'cast' : `${scene.people}-${scene.seated ? 'seated' : 'standing'}`}-${key}.mjpeg`, folder))
  if (existsSync(file)) return { file, times }

  await mkdir(folder, { recursive: true })
  const part = `${file}.${process.pid}`
  const output = await open(part, 'w')
  const browser = await chromium.launch({ executablePath: CHROME })
  try {
    const page = await browser.newPage()
    await page.addScriptTag({ type: 'module', content: `${stripTypeScriptTypes(source)}\nwindow.drawScene = drawScene` })
    await page.waitForFunction('window.drawScene')
    const frames = Math.round(times.end * FPS)
    for (let first = 0; first < frames; first += FPS) {
      const pictures = await page.evaluate(
        ({ first, last, scene, size, fps }) => {
          const { drawScene } = window as unknown as { drawScene: typeof import('./scene.mts').drawScene }
          const canvas = Object.assign(document.createElement('canvas'), size)
          const context = canvas.getContext('2d', { willReadFrequently: true })!
          const pictures: string[] = []
          for (let i = first; i < last; i++) {
            drawScene(context, i / fps, scene)
            pictures.push(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]!)
          }
          return pictures
        },
        { first, last: Math.min(first + FPS, frames), scene, size: SIZE, fps: FPS },
      )
      await output.write(Buffer.concat(pictures.map((picture) => Buffer.from(picture, 'base64'))))
    }
  } finally {
    await output.close()
    await browser.close()
  }
  await rename(part, file)
  return { file, times }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      cast: { type: 'string' },
      people: { type: 'string' },
      place: { type: 'string' },
      seated: { type: 'boolean' },
      leaver: { type: 'string' },
      empty: { type: 'string' },
      play: { type: 'string' },
    },
  })
  const allowed = (name: 'cast' | 'people' | 'place' | 'leaver', choices: string[]) => {
    const value = values[name]
    if (value !== undefined && !choices.includes(value)) throw new Error(`--${name} takes ${choices.join(' or ')}`)
    return value
  }
  const seconds = (name: 'empty' | 'play') => {
    const value = Number(values[name] ?? DEFAULT_SCENE[name])
    if (!(value >= 0 && value <= 600)) throw new Error(`--${name} takes seconds from 0 to 600`)
    return value
  }
  const cast = allowed('cast', Object.keys(CASTS)) as CastName | undefined
  const clip = await makeClip(cast ? castScene(cast) : {
    people: allowed('people', ['1', '2']) === '1' ? 1 : 2,
    place: (allowed('place', ['left', 'middle', 'right']) ?? DEFAULT_SCENE.place) as SceneOptions['place'],
    seated: values.seated ?? false,
    leaver: (allowed('leaver', ['left', 'right']) ?? null) as SceneOptions['leaver'],
    empty: seconds('empty'),
    play: seconds('play'),
  })
  console.log(clip)
}
