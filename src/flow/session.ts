import {
  SIDES,
  STAGE,
  type Body,
  type BoardLink,
  type CreateEngine,
  type FlowAction,
  type FlowState,
  type GameEvent,
  type GameEngine,
  type InputMode,
  type Leaderboard,
  type LeaderboardEntry,
  type MatchResult,
  type PerSide,
  type Place,
  type PlayerKind,
  type RoundSnapshot,
  type Screen,
  type Side,
  type Sounds,
  type StripOffer,
  type StripPayload,
  type VisionFrame,
  type VisionSource,
} from '../contracts'
import { dayOf } from '../data'
import { idle } from '../idle'
import { stretchOf } from '../wide'
import { CONFETTI_SECONDS, introSeconds, type Face, type HomePhase, type StageRenderer, type StripFrame } from '../render'
import { createFlow } from './flow'
import { looksSame } from './looks-same'
import { createPace, saves, type PaceLevel } from './pace'
import { StageView } from './stage-view'
import { warmUp } from './warm-up'

/** Reads which of the few faces somebody makes. Null when it cannot be told, which draws a smile. Works only between `start` and `stop`. */
export interface FaceReader {
  start(): void
  stop(): void
  latest(): PerSide<Face | null>
  /** Whether everything is loaded and warm. */
  info(): { ready: boolean }
}

/** Every other module that has a state, a device or a clock, passed in so tests can use their own. */
export interface Modules {
  createEngine: CreateEngine
  createRenderer: (canvas: HTMLCanvasElement, options: { reducedMotion: boolean }) => StageRenderer
  createCameraSource: () => VisionSource
  createMouseSource: (stage: HTMLElement) => VisionSource
  createBoardLink: () => BoardLink
  leaderboard: Leaderboard
  sounds: Sounds
  /** Loads what it needs. Called once, while Home waits. */
  readFaces: () => FaceReader
  offerStrip: (strip: StripPayload) => StripOffer
  /** Draws the strip and its code ahead of time, for the screen that shows them. */
  prepareStrip: (offer: StripOffer) => Promise<void>
  /** The strip on show before this window was reloaded. */
  savedStrip: () => StripOffer | null
  onNewDay: (listener: () => void) => () => void
}

/** What the game window shows. A change makes a new object. Between whole seconds a countdown is left as it was. */
export interface SessionView {
  state: FlowState
  phase: HomePhase
  entries: readonly LeaderboardEntry[]
  offer: StripOffer | null
}

/** The running game: joins the flow with players, rules, drawing, sound and scores. */
export interface Session {
  view(): SessionView
  subscribe(listener: () => void): () => void
  choose(action: FlowAction): void
  /** The canvas to draw on, or null when it goes away. */
  setCanvas(canvas: HTMLCanvasElement | null): void
  /** Starts the game. Returns the function that stops it and frees the camera. */
  run(): () => void
}

/** Longest step in seconds. After a pause, such as a hidden tab, the game goes on where it was. */
const LONGEST_STEP = 0.1
const BOARD_ENTRIES = 5
/** Rounds that give the strip a moment each. */
const MOMENTS = 2
/** Seconds between two pictures of the strip as it comes out. */
const PRINT = 0.42
/** More than any strip has: all of it is out. */
const PRINTED = 99
/** Seconds between two spare pictures of a pose. */
const SPARE = 0.5
/** Milliseconds after opening the page in which Home asks for a hand only once faces can be read: a new browser stands still for most of a second when it first prepares that. */
const PREPARING = 15_000
/** From here on a hand is on its way up, and the tab stops breathing. */
const RISING = 0.05

/** The last three seconds of joining are counted aloud. */
const countOf = ({ screen }: FlowState) => (screen.name === 'joining' && screen.secondsLeft <= 3 ? Math.ceil(screen.secondsLeft) : 0)
/** How much a strip wants the picture of this event. A crown says more than any spark, and a person more than the computer. */
function worthOf(event: GameEvent, players: PerSide<PlayerKind>): number {
  const worth = event.type === 'sparkScored' ? event.value : event.type === 'crownHit' ? 6 + event.value : event.type === 'crownGained' ? 6 : 0
  return worth && 'side' in event && event.side !== null && players[event.side] === 'computer' ? worth / 10 : worth
}
const resultOf = (screen: Screen): MatchResult | null => (screen.name === 'posing' || screen.name === 'strip' ? screen.result : null)

export function createSession(modules: Modules, place: Place): Session {
  const { leaderboard, sounds } = modules
  const flow = createFlow({ place, random: Math.random, now: Date.now, takeNumber: () => leaderboard.takeNumber() })
  const listeners = new Set<() => void>()
  let canvas: HTMLCanvasElement | null = null
  let renderer: StageRenderer | null = null
  let camera: VisionSource | null = null
  let faces: FaceReader | null = null
  let level: PaceLevel = 0
  /** How much wider than 16:9 the window is, as the canvas shows it. */
  const stretch = () => stretchOf(innerWidth, innerHeight)
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  let view: SessionView = { state: flow.state(), phase: 'eye', entries: leaderboard.top(BOARD_ENTRIES), offer: modules.savedStrip() }

  function show(next: Partial<SessionView>) {
    view = { ...view, ...next }
    for (const listener of [...listeners]) listener()
  }

  /** Moves something in the page without React: src/screens/screens.css reads these from the stage, which is the box around the canvas. */
  let written: Record<string, number> = {}
  function write(name: '--raise' | '--left' | '--printed', value: number) {
    if (written[name] === value || !canvas) return
    written[name] = value
    const stage = canvas.parentElement
    stage?.style.setProperty(name, String(value))
    if (name === '--raise') stage?.toggleAttribute('data-raised', value > RISING)
  }
  const fitCanvas = () => renderer?.limitWidth(saves(level, 'smallerCanvas') ? STAGE.width : Infinity)
  const fitCamera = () => camera?.slowDown?.(saves(level, 'slowerCamera'))

  /** The mouse is measured against the stage too. */
  const createSource = (mode: InputMode) =>
    mode === 'camera' ? (camera ??= modules.createCameraSource()) : modules.createMouseSource(canvas?.parentElement ?? document.body)

  function run() {
    const board = place === 'booth' ? modules.createBoardLink() : null
    let running: { mode: InputMode; source: VisionSource; unsubscribe: () => void } | null = null
    let round: { id: string; engine: GameEngine; players: PerSide<PlayerKind>; last: RoundSnapshot } | null = null
    /** Brings two players into their halves, and bodies into the world of the rules. */
    const stage = new StageView()
    let waiting: { key: string; bodies: PerSide<Body> } | null = null
    let before = flow.state()
    /** The best picture of each of the first rounds, and what it was worth. */
    let moments: { frame: StripFrame; worth: number }[] = []
    let poses: StripFrame[] = []
    /** The pose of a moment ago, for when nobody is seen just as it is taken. */
    let sparePose: StripFrame | null = null
    let spareAge = 0
    /** The strip is being made: until it is there, the last pose stays on show. */
    let making: MatchResult | null = null
    /** The last strip, for the second screen. */
    let offered = view.offer
    /** Seconds since the strip appeared, and how much of it is out. */
    let stripTime = 0
    let printed = 0
    /** People whose hand was already up when this screen opened. It counts again once it was down. */
    let spent = new Set<number>()
    const pace = createPace()
    let warming: Generator<void, void, void> | null = warmUp(modules)
    /** Whether what reads faces was asked for. */
    let loading = false
    /** Seconds of Home that were not drawn yet. */
    let owed = 0

    function stopSource() {
      running?.unsubscribe()
      running?.source.stop()
      running = null
    }

    function matchSource() {
      const { mode, players } = flow.state().source
      if (running?.mode !== mode) {
        stopSource()
        const source = createSource(mode)
        running = { mode, source, unsubscribe: source.subscribe((frame) => flow.send({ type: 'vision', frame })) }
      }
      void running!.source.start({ players })
    }

    const publish = () => board?.publish({ entries: view.entries, offer: offered })
    function refreshScores() {
      show({ entries: leaderboard.top(BOARD_ENTRIES) })
      publish()
    }

    /** Keeps the picture on the canvas as the moment of a round, if it is worth more than the one before. */
    function keepMoment(round: number, worth: number) {
      if (round >= MOMENTS || worth <= (moments[round]?.worth ?? -1)) return
      const frame = renderer?.moment()
      if (frame) moments[round] = { frame, worth }
    }

    function saveResult(result: MatchResult) {
      const places = leaderboard.add(result)
      refreshScores()
      if (SIDES.some((side) => places[side] === 1 && result.best[side] > 0)) sounds.play('newBest')
    }

    /** Makes the strip while the last pose is still on show, in the moments the page has to spare, and then shows both at once. */
    async function makeStrip(result: MatchResult) {
      making = result
      let offer: StripOffer | null = null
      try {
        const frames = [...moments.filter(Boolean).map(({ frame }) => frame), ...poses]
        await idle()
        if (frames.length) offer = modules.offerStrip({ frames, score: result.best, day: dayOf(result.endedAt), side: null })
        if (offer) await modules.prepareStrip(offer)
      } catch (error) {
        // The visit goes on without a strip.
        offer = null
        reportError(error)
      }
      if (making !== result) return
      making = null
      stripTime = printed = 0
      write('--printed', reducedMotion ? PRINTED : 0)
      show({ state: flow.state(), offer })
      if (!offer) return
      offered = offer
      publish()
    }

    /** The strip comes out picture by picture, each with its sound. */
    function printStrip() {
      const frames = view.offer?.strip.frames.length ?? 0
      if (!frames || printed > frames || (!reducedMotion && stripTime < printed * PRINT)) return
      if (reducedMotion) printed = frames
      sounds.play(printed < frames ? { type: 'stripFrame', index: printed } : { type: 'stripDone' })
      printed++
      write('--printed', printed > frames ? PRINTED : printed)
    }

    /** What a new screen brings with it. */
    function opened(screen: Screen, was: Screen) {
      const result = resultOf(screen)
      spent = new Set(running?.source.latest().people.filter(({ raise }) => raise > 0).map(({ id }) => id))
      if (was.name === 'posing' && (screen.name === 'posing' || screen.name === 'strip')) {
        const pose = renderer?.moment() ?? sparePose
        if (pose) poses.push(pose)
        sparePose = null
        sounds.play({ type: 'poseTaken' })
      }
      if (screen.name === 'posing') (faces ??= modules.readFaces()).start()
      else faces?.stop()
      if (screen.name === 'intro' && was.name !== 'roundEnd') {
        ;[moments, poses] = [[], []]
        stage.reset()
      }
      if (screen.name === 'round') sounds.play('start')
      // A round without any goal of note still gives its last picture.
      if (screen.name === 'roundEnd' && screen.winner !== null) keepMoment(screen.match.rounds.length - 1, 0)
      // Whoever won keeps the color of their side. The other one turns a shade darker, and without a winner both do.
      if (screen.name === 'roundEnd' && round) round.last = { ...round.last, tired: [screen.winner !== 0, screen.winner !== 1] }
      if (result && result !== resultOf(was)) saveResult(result)
      if (result && screen.name === 'strip') void makeStrip(result)
    }

    function changed() {
      const was = before
      const state = (before = flow.state())
      const { screen } = state
      if (screen.name === 'joining')
        for (const side of SIDES) if (screen.joined[side] && !(was.screen.name === 'joining' && was.screen.joined[side])) sounds.play({ type: 'handSelected', side })
      if (screen.name !== was.screen.name || (screen.name === 'posing' && was.screen.name === 'posing' && screen.pose !== was.screen.pose)) opened(screen, was.screen)
      if (screen.name !== 'strip') making = null
      if (!making && !looksSame(view.state, state)) show({ state })
      // A hand that went up before the game asks makes nobody a player: whoever cheered at the strip would hold a side that others then cannot get.
      if (screen.name === 'home' ? was.screen.name !== 'home' : screen.name === 'strip' && screen.asks && !(was.screen.name === 'strip' && was.screen.asks)) running?.source.free?.()
      if (state.source !== was.source) matchSource()
      const count = countOf(state)
      if (count && count !== countOf(was)) sounds.play('count')
    }

    /** The engine of the round on show. It is made during the opening, where it holds nobody up. */
    function roundOf(screen: Extract<Screen, { name: 'intro' | 'round' }>) {
      if (round?.id !== screen.id) {
        const engine = modules.createEngine(screen.options)
        round = { id: screen.id, engine, players: [...screen.options.players], last: engine.snapshot() }
      }
      for (const side of SIDES) {
        if (round.players[side] === screen.players[side]) continue
        round.players[side] = screen.players[side]
        round.engine.setPlayer(side, screen.players[side])
      }
      return round
    }

    /** Who stands beside the opening. The rules place the computer only with their first step, so an engine of its own takes one here. */
    function bodiesBefore({ id, options, players }: Extract<Screen, { name: 'intro' }>, frame: VisionFrame): PerSide<Body> {
      const key = `${id} ${players}`
      if (waiting?.key !== key) {
        const engine = modules.createEngine({ ...options, players })
        engine.step(1 / 60, frame)
        waiting = { key, bodies: engine.snapshot().bodies }
      }
      const bodyOf = (side: Side): Body => {
        if (options.mode === 'mouse' || players[side] === 'computer') return waiting!.bodies[side]
        return frame.present[side] ? { kind: 'mask', mask: frame.masks[side] } : null
      }
      return [bodyOf(0), bodyOf(1)]
    }

    /** The ring in the tab follows the hand that is furthest up. */
    function followHands(asks: boolean) {
      let raise = 0
      for (const { id, raise: now } of running?.source.latest().people ?? []) {
        if (now === 0) spent.delete(id)
        if (!spent.has(id)) raise = Math.max(raise, now)
      }
      write('--raise', asks ? Math.round(raise * 100) / 100 : 0)
      return raise
    }

    /** The lines of the list beside the strip: the best, and after a gap those who just played and are not among them. */
    const listed = ({ id, numbers }: MatchResult) =>
      view.entries.length + SIDES.filter((side) => numbers[side] !== null && !view.entries.some((entry) => entry.id === `${id}-${side}`)).length * 1.6

    function drawStripScreen(result: MatchResult, seconds: number) {
      // The last pose stays until the strip is ready.
      if (making) return
      printStrip()
      if (stripTime <= CONFETTI_SECONDS && !saves(level, 'fewerEffects')) renderer?.drawConfetti(stripTime, listed(result))
      else renderer?.clear()
      stripTime += seconds
    }

    function draw(seconds: number) {
      const { screen, camera } = flow.state()
      if (!running) return
      const raise = followHands(screen.name === 'home' || screen.name === 'intro' || (screen.name === 'strip' && screen.asks))
      if (screen.name === 'strip') return drawStripScreen(screen.result, seconds)
      // Without a camera picture everything stands still.
      if (screen.name === 'mouse' || (camera !== 'ready' && screen.name !== 'home')) return
      const frame = running.source.latest()
      const seen = () => stage.see(frame, running?.mode === 'camera' && flow.state().source.players === 2, stretch())
      switch (screen.name) {
        case 'home': {
          owed += seconds
          // People passing by do with half the pictures on a slow computer, until one of them wants to play.
          if (saves(level, 'slowerBackground') && raise === 0 && owed < 1.5 * seconds) return
          let phase = renderer?.drawHome(frame, owed) ?? 'eye'
          if (phase === 'ready' && performance.now() < PREPARING && !faces?.info().ready) phase = 'loading'
          owed = 0
          if (phase === view.phase) return
          if (phase === 'loading' && view.phase === 'eye') {
            // The words change when the eye has shut.
            sounds.play({ type: 'eyeBlinked' })
            sounds.play({ type: 'loading' })
          }
          show({ phase })
          return
        }
        case 'joining': {
          const empty = SIDES.find((side) => !screen.joined[side])
          return renderer?.drawPlayers(frame, empty === undefined ? { seconds } : { empty, seconds })
        }
        case 'intro': {
          roundOf(screen)
          const { shown, anchors } = seen()
          return renderer?.drawIntro(screen.options.round, introSeconds(screen.options.round) - screen.secondsLeft, seconds, { frame: shown, bodies: bodiesBefore(screen, shown), anchors })
        }
        case 'round': {
          const now = roundOf(screen)
          const { shown, rules, anchors } = seen()
          const events = now.engine.step(seconds, rules)
          now.last = now.engine.snapshot()
          renderer?.drawRound(now.last, events, seconds, { frame: shown, wins: screen.match.wins, anchors })
          write('--left', Math.ceil(now.last.secondsLeft))
          let worth = 0
          for (const event of events) {
            sounds.play(event)
            worth = Math.max(worth, worthOf(event, screen.players))
          }
          if (worth) keepMoment(screen.match.rounds.length, worth)
          sounds.update(now.last)
          const outcome = now.engine.outcome()
          if (outcome) {
            // Only the players stay.
            now.last = { ...now.last, sparks: [], embers: [null, null], crowns: [null, null], bomb: null, over: true }
            flow.send({ type: 'roundOver', id: screen.id, outcome })
          }
          return
        }
        case 'roundEnd': {
          const { shown, anchors } = seen()
          if (round) renderer?.drawRound(round.last, [], seconds, { frame: shown, wins: screen.match.wins, anchors })
          return
        }
        case 'posing':
          renderer?.drawBooth(frame, faces?.latest() ?? [null, null], seconds)
          spareAge += seconds
          if (spareAge < SPARE) return
          spareAge = 0
          sparePose = renderer?.moment() ?? sparePose
          return
      }
    }

    /** One step of the warm-up for each picture in which Home has nobody to draw. True while there was one. */
    function prepare(): boolean {
      const { screen, camera } = flow.state()
      if (screen.name !== 'home') return false
      try {
        // Two models at once would keep each other up, and the one that finds people comes first.
        if (camera === 'ready' && !loading) {
          loading = true
          faces ??= modules.readFaces()
        }
        if (!warming || !renderer || running?.source.latest().people.length) return false
        if (warming.next().done) warming = null
      } catch (error) {
        // Everything works without it, only less smoothly at first.
        warming = null
        reportError(error)
      }
      return true
    }

    /** Learns from the pictures of the running game how much this computer has to save. */
    function watchPace(seconds: number) {
      const { screen, camera } = flow.state()
      if (camera !== 'ready') return
      const next = pace.frame(seconds, screen.name !== 'round')
      if (next === level) return
      level = next
      fitCanvas()
      fitCamera()
    }

    let last = performance.now()
    let request = requestAnimationFrame(function frame(time) {
      request = requestAnimationFrame(frame)
      const passed = Math.max(0, (time - last) / 1000)
      const seconds = Math.min(LONGEST_STEP, passed)
      last = time
      if (!prepare()) watchPace(passed)
      try {
        flow.send({ type: 'tick', seconds })
        draw(seconds)
      } catch (error) {
        // A broken round must not stop the booth for the day.
        reportError(error)
        round = null
        flow.send({ type: 'choose', action: 'leave' })
      }
      if (flow.state().screen.name !== 'round' || flow.state().camera !== 'ready') sounds.update(null)
    })

    const unlock = () => sounds.unlock()
    const press = (event: KeyboardEvent) => {
      unlock()
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key.toLowerCase() === 'm') sounds.setMuted(!sounds.muted())
    }
    // Browsers count a mouse press as a click at once, but a finger only when it is lifted.
    addEventListener('pointerdown', unlock)
    addEventListener('pointerup', unlock)
    addEventListener('keydown', press)
    const unsubscribe = flow.subscribe(changed)
    const stopCalendar = modules.onNewDay(refreshScores)
    publish()
    matchSource()
    // Opening the speakers holds the page up for about a tenth of a second, so it happens now and not in front of players.
    // The booth's browser allows sound without a click, and Chrome does while the camera runs. Otherwise it is silent until the first.
    unlock()

    return () => {
      cancelAnimationFrame(request)
      making = null
      warming?.return()
      faces?.stop()
      removeEventListener('pointerdown', unlock)
      removeEventListener('pointerup', unlock)
      removeEventListener('keydown', press)
      unsubscribe()
      stopCalendar()
      stopSource()
      board?.close()
      sounds.update(null)
    }
  }

  return {
    view: () => view,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    choose: (action) => flow.send({ type: 'choose', action }),
    setCanvas(next) {
      if (next === canvas) return
      renderer?.dispose()
      canvas = next
      written = {}
      renderer = next && modules.createRenderer(next, { reducedMotion })
      if (level) fitCanvas()
    },
    run,
  }
}
