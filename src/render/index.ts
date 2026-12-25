/**
 * Draws people and the game in characters on one canvas. What each screen uses:
 *
 *   Home            drawHome(frame, seconds) returns the phase, which decides the words in the tab
 *   Joining         drawPlayers(frame, { empty: side })
 *   Before a round  drawIntro(round, time, seconds, scene) for `introSeconds(round)` seconds
 *   A round         drawRound(snapshot, events, seconds, scene)
 *   Photo booth     drawBooth(frame, faces, seconds), and moment() to keep what is on the screen
 *   Strip           drawStrip(canvas, strip, width) and createStripPicture(strip), drawConfetti(time) behind it for CONFETTI_SECONDS
 *
 * The tab, the logo in the corner, the countdowns and the leaderboard are not drawn here: they are part of the page.
 * People are drawn only from outlines and a few places on the body, never from a camera picture.
 */
import { otherSide, OUTLINE_POINTS, SIDES, STAGE, type Body, type GameEvent, type PerSide, type Renderer, type RoundNumber, type RoundSnapshot, type Side, type VisionFrame } from '../contracts'
import { ASKING, HEAD, standing } from './bodies'
import { clearPart, createCells, drawCells, type Cells } from './cells'
import { drawConfetti } from './confetti'
import { createEyeCells, drawEye, EYE_AT, PUPIL } from './eye'
import { SettledFace, type Face } from './faces'
import { FigureArt, figureShape, longer, maskShape, personShape, PLAIN, type Shape, type View } from './figure'
import { Crowd, Home, type HomePhase } from './home'
import { drawIntroFrame } from './intro'
import { BODY, clamp, DUST, FINE, toward, type CellSize } from './look'
import { drawBall, RoundArt } from './round'
import { Depth, SteadyHead } from './steady'
import { storeFigure, type StoredFigure, type StripFrame } from './strip'
import { loadFonts } from './text'
import { createDemoCells } from './tutorial'

export { CONFETTI_SECONDS } from './confetti'
export { FACES, type Eye, type Face, type Mouth } from './faces'
export type { HomePhase } from './home'
export { introSeconds } from './intro'
export { createStripPicture, drawStrip, stripHeight, WORD_MARK, type StoredFigure, type Strip, type StripFrame } from './strip'
export type { Shape } from './figure'

/** What a round or its opening may know besides the rules. */
export interface Scene {
  /** The newest frame. With it, heads and hands are bright and figures follow the finer outline instead of the mask. */
  frame?: VisionFrame
  /** Rounds won, for the bars under the scores. */
  wins?: PerSide<number>
}

/** `Renderer` with everything the hands-free screens need. All times are in seconds, `seconds` is always the time since the last picture. */
export interface StageRenderer extends Renderer {
  /** Home: the eye while nobody is there, then the light, then everybody. Returns what the tab should say. */
  drawHome(frame: VisionFrame, seconds: number): HomePhase
  /** Both players by side. `empty` marks the place that waits for a second player with an edge and nothing inside. */
  drawPlayers(frame: VisionFrame, options?: { empty?: Side }): void
  /** The opening of a round at `time`, with the players small at the sides. `bodies` shows the computer: take it from the engine's snapshot. */
  drawIntro(round: RoundNumber, time: number, seconds: number, scene?: Scene & { bodies?: PerSide<Body> }): void
  drawRound(snapshot: RoundSnapshot, events: readonly GameEvent[], seconds: number, scene?: Scene): void
  /** The photo booth: heads and shoulders. A null face becomes a smile. A new face shows once it has held for 0.15 s. */
  drawBooth(frame: VisionFrame, faces: PerSide<Face | null>, seconds: number): void
  /** The burst when the strip appears, at `time` since then, around a list of this many `rows` beside the strip. Put the canvas behind everything else. Nothing with reduced motion. */
  drawConfetti(time: number, rows?: number): void
  /**
   * Draws with at most this many pixels across, for a slow graphics chip. Never under 1280; `Infinity` is full sharpness again.
   * It saves no script time: that falls with the number of outlines per second, and people passing by already wait first.
   */
  limitWidth(pixels: number): void
  /** The players as they are on the screen now, for the strip: after `drawRound` a moment of the game, after `drawBooth` a pose. Null when nobody is. */
  moment(): StripFrame | null
}

/** The players at the sides of an opening: smaller, and never behind the frame in the middle wherever they stand. */
function asideOf(side: Side, { head }: Shape): View {
  const scale = 0.78
  const home = side ? 960 : 320
  const x = head?.x ?? home
  return { scale, x: (side ? 1116 : 164) + (x - home) * 0.3 - x * scale, y: 720 * (1 - scale) }
}
/** Both players when a round is over: a step back, so nobody's head or hand is behind the line between the scores. */
const BACK: View = { scale: 0.8, x: 0.1 * STAGE.width, y: 0.2 * STAGE.height }
const NONE: PerSide<number> = [0, 0]
/** The booth: height of the heads, their places for two and for one, and their radius. */
const BOOTH = { y: 262, two: [412, 868] as PerSide<number>, one: 640, r: 110 }
/** Milliseconds per picture for new figures. What does not fit waits for the next picture. */
const BUDGET = 1.8
/** How many pictures in a row a figure can wait: players, and people passing by. */
const WAITS = { player: 1, passing: 3 }
/** A head may move this far, in stage pixels, before the view goes after it. */
const LOOSE = 70

/** One figure of a picture. */
interface Seen {
  who: string
  side: Side
  shape: Shape
  /** When its outline was made. NaN when that is not known, so it is always read again. */
  time: number
  view: View
  face: Face | null
  passing?: boolean
}

export function createRenderer(canvas: HTMLCanvasElement, { reducedMotion: still }: { reducedMotion: boolean }): StageRenderer {
  const ctx = canvas.getContext('2d')!
  const cells = createCells(BODY)
  let fine: Cells | undefined
  let eye: Cells | undefined
  let demo: Cells | undefined
  const crowd = new Crowd()
  const home = new Home()
  const round = new RoundArt(still)
  const settled: PerSide<SettledFace> = [new SettledFace(), new SettledFace()]
  const booth: PerSide<{ now: View; goal: View; head: SteadyHead } | null> = [null, null]
  /** Outlines that go on below the stage, for the booth. */
  const long: PerSide<Float32Array> = [new Float32Array(OUTLINE_POINTS * 2), new Float32Array(OUTLINE_POINTS * 2)]
  const depth = new Depth()
  /** The empty place: as large and as high as the player beside it when it appears. */
  let waiting: { shape: Shape; made: number; used: number; beside: boolean } | null = null
  /** Where each player is shown now. It glides when the screen changes. */
  let place: PerSide<View> = [PLAIN, PLAIN]

  // Characters are cut out ahead of time by the browser, once the letters are there.
  void loadFonts()
  for (const font of [BODY.font, FINE.font, '700 96px Satoshi']) void document.fonts?.load(font).catch(() => {})

  let widest = Infinity
  const ratio = window.devicePixelRatio || 1
  /** The canvas in the screen's own pixels. */
  let screen = { width: Math.round(canvas.clientWidth * ratio), height: Math.round(canvas.clientHeight * ratio) }
  const fit = () => {
    const part = Math.min(1, widest / (screen.width || 1))
    const [width, height] = [Math.round(screen.width * part), Math.round(screen.height * part)]
    if (width && height && (canvas.width !== width || canvas.height !== height)) Object.assign(canvas, { width, height })
  }
  // Only the browser knows how a size such as 617.14 is rounded on the screen. Safari does not tell.
  const exact = 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype
  const watcher = new ResizeObserver(([entry]) => {
    const box = exact ? entry!.devicePixelContentBoxSize[0]! : null
    const now = window.devicePixelRatio || 1
    screen = box ? { width: box.inlineSize, height: box.blockSize } : { width: Math.round(canvas.clientWidth * now), height: Math.round(canvas.clientHeight * now) }
    fit()
  })
  watcher.observe(canvas, { box: exact ? 'device-pixel-content-box' : 'content-box' })
  fit()

  /** Empties the canvas and sets it to stage pixels. The stage stands on the lower border: on a taller screen people go on to the end of it. */
  function begin(): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const scale = Math.min(canvas.width / STAGE.width, canvas.height / STAGE.height)
    ctx.setTransform(scale, 0, 0, scale, Math.round((canvas.width - STAGE.width * scale) / 2), Math.round(canvas.height - STAGE.height * scale))
  }

  /** The characters of everybody in view, kept from picture to picture. `cost` is what the last update took, in milliseconds. */
  interface Kept {
    art: FigureArt
    time: number
    view: View
    face: Face | null
    used: number
    waited: number
    cost: number
  }
  const arts = new Map<string, Kept>()
  let turn = 0

  /** Brings the figures of this picture up to date and returns them in the same order. */
  function artsOf(all: readonly Seen[], size: CellSize): FigureArt[] {
    const kept = all.map(({ who, side, view }) => {
      const key = `${who} ${side} ${size.width}`
      let one = arts.get(key)
      if (!one) arts.set(key, (one = { art: new FigureArt(size, side), time: NaN, view, face: null, used: turn, waited: 0, cost: 0 }))
      one.used = turn
      return one
    })
    // The camera gives fewer pictures than the screen shows, so some figures can wait for the next one. Whoever waited longest goes first.
    let spent = 0
    for (const k of all.map((_, k) => k).sort((a, b) => kept[b]!.waited - kept[a]!.waited)) {
      const [one, { shape, time, view, face, passing }] = [kept[k]!, all[k]!]
      const moved = Math.abs(one.view.x - view.x) + Math.abs(one.view.y - view.y) + Math.abs(one.view.scale - view.scale) * 600 > 0.5
      if (one.time === time && one.face === face && !moved) continue
      // Somebody new takes many times longer. In the booth, two at once would hold up the picture, so the second comes with the next one.
      if ((one.cost > 0 ? spent > 0 && spent + one.cost > BUDGET : spent > 4) && one.waited < (passing ? WAITS.passing : WAITS.player)) {
        one.waited++
        continue
      }
      const from = performance.now()
      one.art.update(shape, view, face)
      // The clock of a browser is coarse, so an update never counts as nothing.
      one.cost = Math.max(0.05, performance.now() - from)
      spent += one.cost
      one.waited = 0
      one.time = time
      one.view = { ...view }
      one.face = face
    }
    return kept.map((one) => one.art)
  }
  function tidy(): void {
    turn++
    for (const [key, { used }] of arts) if (turn - used > 30) arts.delete(key)
  }

  let shown: { figures: readonly Seen[]; close: boolean } = { figures: [], close: false }

  /** What a side looks like: the camera's outline when there is one, else the mask or the computer's figure. */
  function shapeOf(side: Side, frame: VisionFrame | undefined, body: Body | undefined): { who: string; shape: Shape; time: number } | null {
    if (body === null) return null
    if (body?.kind === 'figure') return { who: 'figure', shape: figureShape(body.figure), time: NaN }
    const person = frame?.people.find((one) => one.side === side)
    if (frame && person) return { who: String(person.id), shape: personShape(person), time: frame.time }
    if (body) return { who: 'mask', shape: maskShape(body.mask), time: NaN }
    return frame?.present[side] ? { who: 'mask', shape: maskShape(frame.masks[side]), time: frame.time } : null
  }

  function glide(now: View, to: View, seconds: number): View {
    const part = still ? 1 : toward(seconds, 0.12)
    const near = Math.abs(now.x - to.x) + Math.abs(now.y - to.y) < 0.5
    return near ? to : { scale: now.scale + (to.scale - now.scale) * part, x: now.x + (to.x - now.x) * part, y: now.y + (to.y - now.y) * part }
  }

  interface Sides {
    frame?: VisionFrame | undefined
    bodies?: PerSide<Body> | undefined
    seconds: number
    /** Where to show each player. The camera's own place without it. */
    viewOf?: (side: Side, shape: Shape) => View
    /** Parts of the stage without characters, as left, top, right and bottom. */
    clear?: readonly (readonly [number, number, number, number])[]
    shade?: (side: Side) => number
    boost?: (side: Side) => ((x: number, y: number) => number) | undefined
  }
  function paintSides({ frame, bodies, seconds, viewOf, clear, shade, boost }: Sides): void {
    cells.glyph.fill(0)
    const figures: Seen[] = []
    for (const side of depth.sides(frame?.people ?? [])) {
      const seen = shapeOf(side, frame, bodies?.[side])
      if (!seen) continue
      place[side] = glide(place[side], viewOf?.(side, seen.shape) ?? PLAIN, seconds)
      figures.push({ ...seen, side, view: place[side], face: null })
    }
    for (const [k, art] of artsOf(figures, BODY).entries()) {
      const { side } = figures[k]!
      art.paint(cells, side * 3 + (shade?.(side) ?? 0), { boost: boost?.(side) })
    }
    for (const part of clear ?? []) clearPart(cells, ...part)
    shown = { figures, close: false }
    drawCells(ctx, cells)
  }

  return {
    drawHome(frame, seconds) {
      begin()
      tidy()
      place = [PLAIN, PLAIN]
      const phase = home.step(frame.people, seconds, still)
      if (home.eyeShown()) {
        eye ??= createEyeCells()
        const pupil = drawEye(eye, home.gaze)
        drawCells(ctx, eye, EYE_AT.x, EYE_AT.y)
        if (pupil) drawBall(ctx, pupil.x, pupil.y, PUPIL, '')
        return phase
      }
      cells.glyph.fill(0)
      const light = home.light()
      const lit = light && ((x: number, y: number) => (x - light.x) ** 2 + (y - light.y) ** 2 < light.r ** 2)
      if (lit)
        for (let j = 0; j < cells.rows; j += 2)
          for (let i = j % 4; i < cells.columns; i += 4)
            if (lit((i + 0.5) * BODY.width, (j + 0.5) * BODY.height)) {
              cells.glyph[j * cells.columns + i] = 46
              cells.color[j * cells.columns + i] = DUST
            }
      const standings = crowd.stand(depth.sort(frame.people))
      const all = artsOf(
        standings.map(({ person, side, shade }) => ({ who: String(person.id), side, shape: personShape(person), time: frame.time, view: PLAIN, face: null, passing: shade > 0 })),
        BODY,
      )
      for (const [k, { person, side, shade }] of standings.entries()) {
        const art = all[k]!
        if (home.found(person.id)) art.paint(cells, side * 3 + shade)
        if (lit) art.paint(cells, side * 3, { within: lit })
      }
      drawCells(ctx, cells)
      return phase
    },

    drawPlayers(frame, { empty } = {}) {
      begin()
      tidy()
      place = [PLAIN, PLAIN]
      paintSides({ frame, seconds: 1 })
      if (empty === undefined || shown.figures.some((one) => one.side === empty)) return
      const head = frame.people.find((one) => one.side === otherSide(empty) && one.head.confidence > 0)?.head
      if (!waiting || turn - waiting.used > 30 || (head && !waiting.beside)) {
        const s = head ? clamp(head.r / HEAD, 0.7, 1.5) : 1.1
        waiting = { shape: standing({ x: empty ? 914 : 366, y: head ? head.y + 9 * s : 244, s, arms: ASKING }), made: turn, used: turn, beside: Boolean(head) }
      }
      waiting.used = turn
      cells.glyph.fill(0)
      artsOf([{ who: 'empty', side: empty, shape: waiting.shape, time: waiting.made, view: PLAIN, face: null }], BODY)[0]!.paint(cells, empty * 3, { only: 'edge' })
      drawCells(ctx, cells)
    },

    drawIntro(number, time, seconds, { frame, bodies } = {}) {
      begin()
      tidy()
      paintSides({ frame, bodies, seconds, viewOf: asideOf, shade: () => 1 })
      drawIntroFrame(ctx, (demo ??= createDemoCells()), number, time, still)
    },

    drawRound(snapshot, events, seconds, { frame, wins = NONE } = {}) {
      begin()
      tidy()
      round.step(snapshot, events, seconds)
      paintSides({
        frame,
        bodies: snapshot.bodies,
        seconds,
        viewOf: () => (snapshot.over ? BACK : PLAIN),
        clear: SIDES.map((side) => round.room(side)),
        shade: (side) => (snapshot.tired?.[side] ? 1 : 0),
        boost: (side) => round.ripple(side),
      })
      round.draw(ctx, snapshot, wins)
    },

    drawBooth(frame, faces, seconds) {
      begin()
      tidy()
      fine ??= createCells(FINE)
      fine.glyph.fill(0)
      const figures: Seen[] = []
      const people = SIDES.map((side) => frame.people.find((one) => one.side === side && one.head.r > 0))
      const both = Boolean(people[0] && people[1])
      for (const side of depth.sides(frame.people)) {
        const person = people[side]
        const face = settled[side].see(faces[side], seconds)
        if (!person) {
          booth[side] = null
          continue
        }
        const pose = (booth[side] ??= { now: PLAIN, goal: PLAIN, head: new SteadyHead() })
        const head = pose.head.see(person.head, seconds)
        const x = both ? BOOTH.two[side] : BOOTH.one
        const aim = (scale: number): View => ({ scale, x: x - head.x * scale, y: BOOTH.y - head.y * scale })
        const goal = aim(BOOTH.r / head.r)
        if (pose.goal === PLAIN) pose.now = pose.goal = goal
        // The view stays put while somebody poses and goes after them only when they really move.
        const [offX, offY] = [head.x * pose.goal.scale + pose.goal.x - x, head.y * pose.goal.scale + pose.goal.y - BOOTH.y]
        if (Math.hypot(offX, offY) > LOOSE || Math.abs(goal.scale / pose.goal.scale - 1) > 0.15) pose.goal = goal
        const part = still ? 1 : toward(seconds, 0.25)
        pose.now = { scale: pose.now.scale + (pose.goal.scale - pose.now.scale) * part, x: pose.now.x + (pose.goal.x - pose.now.x) * part, y: pose.now.y + (pose.goal.y - pose.now.y) * part }
        figures.push({ who: String(person.id), side, shape: longer(personShape({ ...person, head }), long[side]), time: frame.time, view: pose.now, face })
      }
      for (const [k, art] of artsOf(figures, FINE).entries()) art.paint(fine, figures[k]!.side * 3)
      shown = { figures, close: true }
      drawCells(ctx, fine)
    },

    drawConfetti(time, rows = 0) {
      begin()
      if (!still) drawConfetti(ctx, time, rows)
    },

    moment() {
      const figures = shown.figures.map(({ side, shape, view, face }) => storeFigure(side, shape, view, face)).filter((one): one is StoredFigure => one !== null)
      return figures.length ? { figures, close: shown.close } : null
    },

    limitWidth(pixels) {
      widest = Math.max(STAGE.width, pixels)
      fit()
    },

    clear: begin,
    dispose: () => watcher.disconnect(),
  }
}
