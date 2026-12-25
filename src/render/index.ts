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
import { otherSide, OUTLINE_POINTS, SIDES, STAGE, type Body, type GameEvent, type PerSide, type Person, type Renderer, type RoundNumber, type RoundSnapshot, type Side, type VisionFrame } from '../contracts'
import { drawnAt, stretchOf } from '../wide'
import { Between } from './between'
import { ASKING, HEAD, standing } from './bodies'
import { clearPart, createCells, drawCells, type Cells } from './cells'
import { drawConfetti } from './confetti'
import { createEyeCells, drawEye, EYE_AT, PUPIL } from './eye'
import { SettledFace, type Face } from './faces'
import { FigureArt, figureShape, longer, maskShape, personShape, PLAIN, spreadFigure, type Shape, type View } from './figure'
import { Crowd, Home, type HomePhase } from './home'
import { drawIntroFrame } from './intro'
import { Lens } from './lens'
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
  /** Where the players are spread from in a window wider than 16:9: see src/wide.ts. The middle without it. */
  anchors?: Readonly<PerSide<number>>
}

/** `Renderer` with everything the hands-free screens need. All times are in seconds, `seconds` is always the time since the last picture. */
export interface StageRenderer extends Renderer {
  /** Home: the eye while nobody is there, then the light, then everybody. Returns what the tab should say. */
  drawHome(frame: VisionFrame, seconds: number): HomePhase
  /** Both players by side. `empty` marks the place that waits for a second player with an edge and nothing inside. */
  drawPlayers(frame: VisionFrame, options?: { empty?: Side; seconds?: number }): void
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

/** Where to show a player on the wide stage. `anchor` is null for a figure, whose joints are spread already. */
type Aim = (side: Side, shape: Shape, stretch: number, anchor: number | null) => View
const rest: Aim = (_, __, stretch, anchor) => (stretch === 1 ? PLAIN : { scale: 1, x: (anchor ?? 0) * (stretch - 1), y: 0 })
/** The players at the sides of an opening: smaller, and never behind the frame in the middle wherever they stand. */
const aside: Aim = (side, { head }, stretch, anchor) => {
  const scale = 0.78
  const home = side ? 960 : 320
  const x = head?.x ?? home
  // Of a figure that is spread already, what counts is how far it is from its own home
  const from = anchor === null ? drawnAt(home, stretch) : home
  return { scale, x: (side ? STAGE.width * stretch - 164 : 164) + (x - from) * 0.3 - x * scale, y: 720 * (1 - scale) }
}
/** Both players when a round is over: a step back, so nobody's head or hand is behind the line between the scores. */
const back: Aim = (_, __, stretch, anchor) => ({ scale: 0.8, x: 0.1 * STAGE.width * stretch + 0.8 * (anchor ?? 0) * (stretch - 1), y: 0.2 * STAGE.height })
const NONE: PerSide<number> = [0, 0]
const MIDDLES: PerSide<number> = [STAGE.middle, STAGE.middle]
const NOTHING: Shape = { size: 1, head: null, hands: [] }
/** The booth: height of the heads, their places for two and for one, and their radius. */
const BOOTH = { y: 262, two: [412, 868] as PerSide<number>, one: 640, r: 110 }
/** Milliseconds per picture for new figures. What does not fit waits for the next picture. */
const BUDGET = 1.8
/** Pictures of the screen somebody can be missing from the list and still be the same figure. */
const GAP = 30
/** How many pictures in a row a figure can wait: players, and people passing by. */
const WAITS = { player: 1, passing: 3 }
/** Pictures without movement between two of the camera, after a figure had to wait: there is no time for it then. */
const TIGHT = 120
/** So many pictures of the screen a player whose outline is missing is shown as before. */
const MISSED = 10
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
  /** The same on a stage of 1280, for the strip, when the window is wider. */
  plain?: { shape: Shape; view: View }
}

export function createRenderer(canvas: HTMLCanvasElement, { reducedMotion: still }: { reducedMotion: boolean }): StageRenderer {
  const ctx = canvas.getContext('2d')!
  let cells = createCells(BODY)
  /** How much wider than 1280 the stage is, and what is free on each side of the 1280 in its middle. */
  let stretch = 1
  let margin = 0
  const lens = new Lens()
  /** The picture the lens saw last, and the seconds since then. */
  let looked: { time: number; since: number } = { time: NaN, since: 0 }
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
  /** What each place was going to, and for whom. */
  const aimed: PerSide<{ aim: Aim; x: number; id: number | null } | null> = [null, null]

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

  /**
   * Empties the canvas and sets it to stage pixels. The stage stands on the lower border: on a taller screen people go on to the end of it.
   * In a wider window it is as wide as the window, up to a limit.
   */
  function begin(): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const scale = Math.min(canvas.width / STAGE.width, canvas.height / STAGE.height)
    round.stretch = stretch = canvas.height ? stretchOf(canvas.width, canvas.height) : 1
    margin = (STAGE.width * (stretch - 1)) / 2
    ctx.setTransform(scale, 0, 0, scale, Math.round((canvas.width - STAGE.width * stretch * scale) / 2), Math.round(canvas.height - STAGE.height * scale))
    if (cells.columns === columnsOf(BODY)) return
    cells = createCells(BODY, columnsOf(BODY))
    fine = undefined
    arts.clear()
    // The empty place stands elsewhere now
    waiting = null
  }
  const columnsOf = (size: CellSize) => Math.ceil((STAGE.width * stretch) / size.width)

  /** Lets the virtual camera follow everybody in view. It moves with the camera's pictures, so that no figure is made more often than those come. */
  function look(frame: VisionFrame, seconds: number, hidden = false): void {
    looked.since += seconds
    if (frame.time === looked.time) return
    lens.see(frame.people, looked.since, stretch, hidden)
    looked = { time: frame.time, since: 0 }
  }
  /** A player's place in Home, from which they go on into the round. */
  const placeOf = (frame: VisionFrame, side: Side): View => {
    const person = frame.people.find((one) => one.side === side)
    return person ? lens.viewOf(person) : rest(side, NOTHING, stretch, STAGE.middle)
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
  const betweens = new Map<number, Between>()
  let tight = 0

  /** What to draw of a player in this picture of the screen: on the way to the newest shape, when there is time for it. */
  function onTheWay(person: Person, time: number): { shape: Shape; time: number } {
    if (tight > 0) return { shape: personShape(person), time }
    let between = betweens.get(person.id)
    if (!between) betweens.set(person.id, (between = new Between()))
    return between.see(person, personShape(person), time)
  }

  /** Brings the figures of this picture up to date and returns them in the same order. */
  function artsOf(all: readonly Seen[], size: CellSize): FigureArt[] {
    const kept = all.map(({ who, side, view }) => {
      const key = `${who} ${side} ${size.width}`
      let one = arts.get(key)
      if (!one) arts.set(key, (one = { art: new FigureArt(size, side, columnsOf(size)), time: NaN, view, face: null, used: turn, waited: 0, cost: 0 }))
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
        tight = TIGHT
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
    if (tight > 0) tight--
    if (tight > 0 || betweens.size > 8) betweens.clear()
    for (const [key, { used }] of arts) if (turn - used > 30) arts.delete(key)
  }

  let shown: { figures: readonly Seen[]; close: boolean } = { figures: [], close: false }

  const lastSeen: PerSide<{ seen: { who: string; shape: Shape; time: number }; turn: number } | null> = [null, null]
  /** What a side looks like: the camera's outline when there is one, else the mask or the computer's figure. */
  function shapeOf(side: Side, frame: VisionFrame | undefined, body: Body | undefined): { who: string; shape: Shape; time: number; plain?: Shape } | null {
    if (body === null) return null
    if (body?.kind === 'figure') {
      const plain = figureShape(body.figure)
      return stretch === 1 ? { who: 'figure', shape: plain, time: NaN } : { who: 'figure', shape: figureShape(spreadFigure(body.figure, stretch)), time: NaN, plain }
    }
    const person = frame?.people.find((one) => one.side === side)
    if (frame && person) {
      const seen = { who: String(person.id), ...onTheWay(person, frame.time) }
      lastSeen[side] = { seen, turn }
      return seen
    }
    // Missing from the list for a moment they stay the same figure: a new one may have to wait for the next picture, and nobody would be there
    const last = lastSeen[side]
    const missing = last ? turn - last.turn : Infinity
    if (body && last && missing <= MISSED) return last.seen
    const who = last && missing < GAP ? last.seen.who : 'mask'
    // The mask of the rules is narrower than what is seen
    if (body) return { who, shape: maskShape(frame && stretch !== 1 ? frame.masks[side] : body.mask), time: NaN }
    return frame?.present[side] ? { who, shape: maskShape(frame.masks[side]), time: frame.time } : null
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
    aim: Aim
    anchors?: Readonly<PerSide<number>> | undefined
    /** Parts of the stage without characters, as left, top, right and bottom. */
    clear?: readonly (readonly [number, number, number, number])[]
    shade?: (side: Side) => number
    boost?: (side: Side) => ((x: number, y: number) => number) | undefined
  }
  function paintSides({ frame, bodies, seconds, aim, anchors = MIDDLES, clear, shade, boost }: Sides): void {
    cells.glyph.fill(0)
    const figures: Seen[] = []
    const ids = SIDES.map((side) => frame?.people.find((one) => one.side === side)?.id ?? null)
    // Two who changed sides go on from where each of them is shown
    if (SIDES.some((side) => ids[side] !== null && aimed[otherSide(side)]?.id === ids[side])) {
      place.reverse()
      aimed.reverse()
    }
    for (const side of depth.sides(frame?.people ?? [])) {
      const seen = shapeOf(side, frame, bodies?.[side])
      if (!seen) continue
      const { who, shape, time } = seen
      const anchor = seen.plain ? null : anchors[side]
      const goal = aim(side, shape, stretch, anchor)
      // In a round a body is drawn where it is felt: when its anchor or the window changes, the place goes along at once
      const was = aimed[side]
      if (aim === rest && was?.aim === rest) place[side] = { ...place[side], x: place[side].x + goal.x - was.x }
      aimed[side] = { aim, x: goal.x, id: ids[side]! }
      const view = (place[side] = glide(place[side], goal, seconds))
      const one: Seen = { who, side, shape, time, view, face: null }
      if (stretch !== 1) {
        const plain = seen.plain ?? shape
        one.plain = { shape: plain, view: { ...view, x: view.x - goal.x + aim(side, plain, 1, anchor).x } }
      }
      figures.push(one)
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
      look(frame, seconds, home.eyeShown())
      place = [placeOf(frame, 0), placeOf(frame, 1)]
      const views = new Map(frame.people.map((person) => [person.id, lens.viewOf(person)]))
      // The eye and the light are laid out in the middle, and look at where people are drawn
      const drawn = frame.people.map((person) => {
        const { scale, x, y } = views.get(person.id)!
        const { head } = person
        return { ...person, head: { x: head.x * scale + x - margin, y: head.y * scale + y, r: head.r * scale, confidence: head.confidence } }
      })
      const phase = home.step(drawn, seconds, still)
      if (home.eyeShown()) {
        eye ??= createEyeCells()
        const pupil = drawEye(eye, home.gaze)
        drawCells(ctx, eye, EYE_AT.x + margin, EYE_AT.y)
        if (pupil) drawBall(ctx, pupil.x + margin, pupil.y, PUPIL, '')
        return phase
      }
      cells.glyph.fill(0)
      const light = home.light()
      const lit = light && ((x: number, y: number) => (x - margin - light.x) ** 2 + (y - light.y) ** 2 < light.r ** 2)
      if (lit)
        for (let j = 0; j < cells.rows; j += 2)
          for (let i = j % 4; i < cells.columns; i += 4)
            if (lit((i + 0.5) * BODY.width, (j + 0.5) * BODY.height)) {
              cells.glyph[j * cells.columns + i] = 46
              cells.color[j * cells.columns + i] = DUST
            }
      const standings = crowd.stand(depth.sort(frame.people))
      const all = artsOf(
        standings.map(({ person, side, shade }) => ({ who: String(person.id), side, ...(standings.length === 1 ? onTheWay(person, frame.time) : { shape: personShape(person), time: frame.time }), view: views.get(person.id)!, face: null, passing: shade > 0 })),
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

    drawPlayers(frame, { empty, seconds = 1 / 60 } = {}) {
      begin()
      tidy()
      look(frame, seconds)
      place = [placeOf(frame, 0), placeOf(frame, 1)]
      paintSides({ frame, seconds, aim: (side) => place[side] })
      if (empty === undefined || shown.figures.some((one) => one.side === empty)) return
      const beside = frame.people.find((one) => one.side === otherSide(empty) && one.head.confidence > 0)
      const { scale, y } = place[otherSide(empty)]
      const head = beside && { y: beside.head.y * scale + y, r: beside.head.r * scale }
      if (!waiting || turn - waiting.used > 30 || (head && !waiting.beside)) {
        const s = head ? clamp(head.r / HEAD, 0.7, 1.5) : 1.1
        waiting = { shape: standing({ x: (empty ? 914 : 366) * stretch, y: head ? head.y + 9 * s : 244, s, arms: ASKING }), made: turn, used: turn, beside: Boolean(head) }
      }
      waiting.used = turn
      cells.glyph.fill(0)
      artsOf([{ who: 'empty', side: empty, shape: waiting.shape, time: waiting.made, view: PLAIN, face: null }], BODY)[0]!.paint(cells, empty * 3, { only: 'edge' })
      drawCells(ctx, cells)
    },

    drawIntro(number, time, seconds, { frame, bodies, anchors } = {}) {
      begin()
      tidy()
      paintSides({ frame, bodies, seconds, aim: aside, anchors, shade: () => 1 })
      ctx.translate(margin, 0)
      drawIntroFrame(ctx, (demo ??= createDemoCells()), number, time, still)
    },

    drawRound(snapshot, events, seconds, { frame, wins = NONE, anchors } = {}) {
      begin()
      tidy()
      round.step(snapshot, events, seconds)
      paintSides({
        frame,
        bodies: snapshot.bodies,
        seconds,
        aim: snapshot.over ? back : rest,
        anchors,
        clear: SIDES.map((side) => round.room(side)),
        shade: (side) => (snapshot.tired?.[side] ? 1 : 0),
        boost: (side) => round.ripple(side),
      })
      round.draw(ctx, snapshot, wins)
    },

    drawBooth(frame, faces, seconds) {
      begin()
      tidy()
      fine ??= createCells(FINE, columnsOf(FINE))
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
        const shape = longer(personShape({ ...person, head }), long[side])
        figures.push({ who: String(person.id), side, shape, time: frame.time, view: { ...pose.now, x: pose.now.x + margin }, face, plain: { shape, view: pose.now } })
      }
      for (const [k, art] of artsOf(figures, FINE).entries()) art.paint(fine, figures[k]!.side * 3)
      shown = { figures, close: true }
      drawCells(ctx, fine)
    },

    drawConfetti(time, rows = 0) {
      begin()
      if (!still) drawConfetti(ctx, time, rows, STAGE.width * stretch)
    },

    moment() {
      const figures = shown.figures.map(({ side, shape, view, face, plain }) => storeFigure(side, plain?.shape ?? shape, plain?.view ?? view, face)).filter((one): one is StoredFigure => one !== null)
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
