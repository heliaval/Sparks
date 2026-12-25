/** Plays every state of the drawing with generated people. Open tests/render/index.html on the development server, or add #round and so on. */
import '../../src/index.css'
import type { GameEvent, RoundSnapshot, VisionFrame } from '../../src/contracts.ts'
import { createRenderer, drawStrip, FACES, introSeconds, type StageRenderer, type StripFrame } from '../../src/render/index.ts'
import { FigureArt } from '../../src/render/figure.ts'
import { ASK, CastCamera, DOWN, mix, REACH, THROW, type CastMember } from './cast.mts'

/** High enough to count as raised. */
const HIGH: CastMember['arms'][1] = [[136, 40], [126, -110]]
const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!
const stripCanvas = document.querySelector<HTMLCanvasElement>('#strip')!
const tab = document.querySelector<HTMLElement>('#tab')!

const wave = (t: number, speed: number, seed = 0) => 0.5 + 0.5 * Math.sin(t * speed + seed)
/** Nobody stands perfectly still. */
const sway = (member: CastMember, t: number, seed: number): CastMember => ({ ...member, x: member.x + Math.sin(t * 0.9 + seed) * 3, y: member.y + Math.sin(t * 1.7 + seed) * 1.5 })

const FOUR: CastMember[] = [
  { x: 124, y: 372, s: 0.7, arms: DOWN },
  { x: 430, y: 262, s: 1.36, arms: DOWN },
  { x: 858, y: 284, s: 1.24, arms: DOWN },
  { x: 1164, y: 384, s: 0.66, arms: DOWN },
]
const PLAYERS = (t: number): CastMember[] => [
  { x: 396, y: 244, s: 1.1, arms: [mix(THROW[0], DOWN[0], wave(t, 1.1, -1.57)), mix(THROW[1], ASK[1], wave(t, 1.7, -1.57))] },
  { x: 938, y: 258, s: 1.1, arms: [mix(REACH[0], THROW[0], wave(t, 1.4, -1.57)), mix(REACH[1], DOWN[1], wave(t, 0.8, -1.57))] },
]
/** People who do not hold still: the view and every character follow. */
const MOVING = (t: number): CastMember[] => BOOTH(t).map((member, i) => ({ ...member, x: member.x + 40 * Math.sin(t * 3.1 + i), y: member.y + 25 * Math.sin(t * 2.3 + i) }))
const BOOTH = (t: number): CastMember[] => [
  { x: 412, y: 244, s: 1.1, arms: [[[-126, 178], [-118, 104]], DOWN[1]] },
  { x: 878 + Math.sin(t * 0.5) * 6, y: 258, s: 1.1, arms: [DOWN[0], [[126, 172], [112, 98]]] },
]

interface State {
  cast(t: number): CastMember[]
  mode: 1 | 2 | 'all'
  draw(renderer: StageRenderer, frame: VisionFrame, t: number, seconds: number): string
}
const at = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)))

/** A round as the engine would report it, but made up: scores, crown and bomb come and go so that everything is seen once in ten seconds. */
const PLAYS = [[1, 0, 1], [2.1, 1, 1], [3, 0, 1], [4.2, 0, 4], [5.6, 1, 1], [6.4, 1, 3], [7.6, 0, 1]] as const
function roundAt(t: number, seconds: number, frame: VisionFrame): { snapshot: RoundSnapshot; events: GameEvent[] } {
  const passed = (when: number) => t >= when && t - seconds < when
  const events: GameEvent[] = []
  const score: [number, number] = [6, 11]
  for (const [when, side, value] of PLAYS) {
    if (t >= when) score[side] += value
    if (passed(when)) events.push({ type: 'sparkScored', side, value, x: side ? 1268 : 12, y: 310, at: t })
  }
  const [one, two] = [0, 1].map((side) => frame.people.find((person) => person.side === side))
  const hand = one?.hands[0]
  const held = t % 10 < 4 && hand && hand.confidence > 0
  const value = 1 + Math.min(4, Math.floor((t % 10) / 1.1))
  if (passed(1.1) || passed(2.2) || passed(3.3)) events.push({ type: 'emberGrown', side: 0, value, x: hand?.x ?? 0, y: hand?.y ?? 0, at: t })
  if (passed(5)) events.push({ type: 'throwBlocked', side: 1, value: 1, x: two?.head.x ?? 0, y: (two?.head.y ?? 0) + 120, at: t })
  if (passed(9.5)) events.push({ type: 'bombBurst', side: 0, value: 8, x: 672, y: 226, at: t })
  const crownOn = t < 5.05 ? one : two
  const crown = crownOn && { x: crownOn.head.x, y: crownOn.head.y - crownOn.head.r - 24, safe: t > 5.05 && t < 6.2 }
  return {
    events,
    snapshot: {
      time: t,
      secondsLeft: 30 - t,
      score,
      opening: { y: 310, height: 220 },
      sparks: [
        ...[[322, 60], [486, 74], [742, 96], [1060, 120], [668, 214]].map(([x, y], id) => ({ id, x: x!, y: (y! + t * 90) % 760, vx: 0, vy: 90, r: 11, value: 1, thrownBy: null })),
        { id: 9, x: 430 + ((t * 500) % 700), y: 262 - 90 * Math.sin(((t * 500) % 700) / 223), vx: 500, vy: -300 * Math.cos(((t * 500) % 700) / 223), r: 14, value: 1, thrownBy: 0 },
      ],
      embers: [held ? { x: hand.x, y: hand.y - 18, r: 14 + 5.5 * value, value, burn: (t % 10) / 4 } : null, null],
      crowns: [crownOn === one && t > 1.5 && crown ? crown : null, crownOn === two && crown ? crown : null],
      bomb: t > 6 && t < 9.5 ? { x: 672 + 40 * Math.sin(t), y: 226, r: 62, value: 8, over: 1, secondsLeft: 9.5 - t } : null,
      bodies: [{ kind: 'mask', mask: frame.masks[0] }, { kind: 'mask', mask: frame.masks[1] }],
      over: false,
    },
  }
}

const moments: StripFrame[] = []
const STATES: Record<string, State> = {
  /** Nobody, somebody far away who comes closer, the light, and a raised hand at 7 s. */
  home: {
    mode: 'all',
    cast: (t) => {
      const near = at(t, 1.5, 3)
      const all = FOUR.map((member, i) => ({ ...member, arms: i === 1 ? ([DOWN[0], mix(DOWN[1], HIGH, at(t, 7.5, 7.9))] as CastMember['arms']) : member.arms }))
      if (t < 0.8) return []
      return t < 3 ? [{ ...all[1]!, x: 150 + 280 * near, y: 330 - 68 * near, s: 0.22 + (t > 2.6 ? 1.14 * at(t, 2.6, 3) : 0) }] : all.filter((_, i) => t > 3 + i * 0.1)
    },
    draw: (renderer, frame, _, seconds) => ({ eye: 'Come closer', loading: 'loading...', ready: 'Raise a hand to play' })[renderer.drawHome(frame, seconds)],
  },
  /** As from Home: somebody with a side, while everybody else is still looked for. */
  joining: { mode: 'all', cast: () => [{ x: 366, y: 244, s: 1.1, arms: [DOWN[0], HIGH] }], draw: (renderer, frame) => (renderer.drawPlayers(frame, { empty: 1 }), 'Player 2, raise a hand') },
  round: {
    mode: 2,
    cast: PLAYERS,
    draw: (renderer, frame, t, seconds) => {
      const { snapshot, events } = roundAt(t % 10, seconds, frame)
      renderer.drawRound(snapshot, events, seconds, { frame, wins: [1, 0] })
      return `sparks   ${Math.ceil(snapshot.secondsLeft)}`
    },
  },
  /** The same without the camera's outlines: only masks. */
  masks: {
    mode: 2,
    cast: PLAYERS,
    draw: (renderer, frame, t, seconds) => {
      const { snapshot, events } = roundAt(t % 10, seconds, frame)
      renderer.drawRound(snapshot, events, seconds, { wins: [1, 1] })
      return ''
    },
  },
  computer: {
    mode: 1,
    cast: (t) => PLAYERS(t).slice(0, 1),
    draw: (renderer, frame, t, seconds) => {
      const { snapshot, events } = roundAt(t % 10, seconds, frame)
      const hand = { x: 860 - 60 * wave(t, 2), y: 330 + 120 * wave(t, 1.3) }
      snapshot.bodies[1] = { kind: 'figure', figure: { head: { x: 960, y: 260, r: 50 }, torso: { x: 880, y: 340, width: 160, height: 500, r: 60 }, arm: [{ x: 900, y: 390 }, { x: 830, y: 440 }, hand], armWidth: 46, handRadius: 34 } }
      renderer.drawRound(snapshot, events, seconds, { frame, wins: [0, 0] })
      return ''
    },
  },
  ...Object.fromEntries(
    ([1, 2, 3] as const).map((number) => [
      `intro${number}`,
      {
        mode: 2,
        cast: (t: number) => PLAYERS(t).map((member) => ({ ...member, arms: DOWN })),
        draw: (renderer: StageRenderer, frame: VisionFrame, t: number, seconds: number) => (renderer.drawIntro(number, t % introSeconds(number), seconds, { frame }), 'Raise a hand to skip'),
      } satisfies State,
    ]),
  ),
  booth: {
    mode: 2,
    cast: BOOTH,
    draw: (renderer, frame, t, seconds) => {
      const names = ['surprise', 'laugh', 'smile', 'wink', 'straight'] as const
      const k = Math.floor(t / 2)
      renderer.drawBooth(frame, [FACES[names[k % 5]!], FACES[names[(k + 1) % 5]!]], seconds)
      return 'Hold your pose'
    },
  },
}

STATES['moving'] = { ...STATES['booth']!, cast: MOVING }
STATES['confetti'] = { mode: 1, cast: () => [], draw: (renderer, _, t) => (renderer.drawConfetti(t % 9), '') }

const params = new URLSearchParams(location.search)
const still = params.has('still')
const rough = params.has('rough')
const shake = rough ? 3 : 0.8
let renderer = createRenderer(canvas, { reducedMotion: still })

class Run {
  private readonly camera = new CastCamera()
  private frame!: VisionFrame
  private next = 0
  t = 0
  readonly state: State
  constructor(state: State) {
    this.state = state
  }
  /** Works out the next camera picture when it is due. Not part of the drawing time. */
  look(): void {
    while (this.t >= this.next) {
      const cast = this.state.cast(this.t).map((member, i) => sway({ ...member, rough }, this.t, i))
      this.frame = this.camera.see(cast, this.state.mode, shake)
      this.next += 1 / 30
    }
  }
  draw(seconds: number): void {
    tab.textContent = this.state.draw(renderer, this.frame, this.t, seconds)
    this.t += seconds
  }
}

/** Plays a state from its start to a moment and stays there. */
function show(name: string, until: number): void {
  stop()
  reset()
  const run = new Run(STATES[name]!)
  while (run.t <= until) {
    run.look()
    run.draw(1 / 60)
  }
}
function reset(): void {
  renderer.dispose()
  renderer = createRenderer(canvas, { reducedMotion: still })
  stripCanvas.hidden = true
  canvas.hidden = false
}

let timer = 0
const stop = () => cancelAnimationFrame(timer)
function play(name: string): void {
  stop()
  reset()
  const run = new Run(STATES[name]!)
  let before = performance.now()
  const step = (now: number) => {
    run.look()
    run.draw(Math.min(0.1, (now - before) / 1000))
    before = now
    timer = requestAnimationFrame(step)
  }
  timer = requestAnimationFrame(step)
}

/** Script time of every picture while a state plays in the browser's own rhythm, and the time between pictures. */
async function measure(name: string, seconds: number): Promise<{ script: number[]; between: number[] }> {
  stop()
  reset()
  const run = new Run(STATES[name]!)
  const [script, between]: [number[], number[]] = [[], []]
  let before = 0
  await new Promise<void>((done) => {
    const step = (now: number) => {
      run.look()
      const from = performance.now()
      run.draw(1 / 60)
      script.push(performance.now() - from)
      if (before) between.push(now - before)
      before = now
      if (run.t < seconds) requestAnimationFrame(step)
      else done()
    }
    requestAnimationFrame(step)
  })
  return { script, between }
}

/** Plays a round and a booth, keeps four moments and draws the strip. */
async function strip(width = 252 * devicePixelRatio): Promise<number> {
  moments.length = 0
  for (const [name, t] of [['round', 0.1], ['round', 1.9], ['booth', 1.5], ['booth', 7.5]] as const) {
    show(name, t)
    moments.push(renderer.moment()!)
  }
  renderer.clear()
  tab.textContent = ''
  await drawStrip(stripCanvas, { frames: moments, score: [20, 14] }, width)
  stripCanvas.hidden = false
  return JSON.stringify(moments).length
}

/** Draws pictures of given people, for checks of a single moment. Returns how many pixels are lit in each picture. */
function once(kind: 'round' | 'booth', cast: readonly CastMember[], pictures: number, change?: (frame: VisionFrame, k: number) => VisionFrame): number[] {
  stop()
  reset()
  const camera = new CastCamera()
  const ctx = canvas.getContext('2d')!
  const lit: number[] = []
  let frame!: VisionFrame
  for (let k = 0; k < pictures; k++) {
    if (k % 2 === 0) frame = camera.see(cast, 2, shake)
    const seen = change?.(frame, k) ?? frame
    if (kind === 'booth') renderer.drawBooth(seen, [null, null], 1 / 60)
    else renderer.drawRound({ ...roundAt(1, 0, seen).snapshot, sparks: [], embers: [null, null], crowns: [null, null], time: k / 60 }, [], 1 / 60, { frame: seen })
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let sum = 0
    for (let i = 3; i < data.length; i += 4) sum += data[i]! > 128 ? 1 : 0
    lit.push(sum)
  }
  return lit
}

/** What is kept for the strip after a state has played to a moment. */
const momentOf = (name: string, until: number): StripFrame | null => (show(name, until), renderer.moment())

const tools = { show, play, measure, strip, once, momentOf, drawStrip, STATES, stop, CastCamera, FOUR, PLAYERS, MOVING, DOWN, FigureArt }
export type Tools = typeof tools
Object.assign(window, { tools })
for (const name of [...Object.keys(STATES), 'strip']) document.querySelector('nav')!.append(Object.assign(document.createElement('button'), { textContent: name, onclick: () => (location.hash = name) }))
const go = () => {
  const name = location.hash.slice(1) || 'home'
  if (name === 'strip') void strip()
  else if (STATES[name]) play(name)
}
addEventListener('hashchange', go)
await Promise.all(['600 12px "Inconsolata Variable"', '700 96px Satoshi', '500 24px Satoshi'].map((font) => document.fonts.load(font)))
if (!params.has('wait')) go()
document.body.dataset['ready'] = ''
