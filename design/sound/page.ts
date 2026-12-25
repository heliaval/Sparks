/** The listening page. It plays the sounds of the app itself, from src/audio. Built into index.html by build.mts. */
import { SIDES, type Side } from '../../src/contracts'
import { createCrowd } from '../../src/audio/crowd'
import { createMixer, soon } from '../../src/audio/mixer'
import { humFor, type Sound } from '../../src/audio/recipes'
import { SCENES } from '../../src/audio/scenes'

const place = { at: 0, x: 640, y: 360 }
type Make = (side: Side) => Sound

const GROUPS: [string, [string, Make][]][] = [
  ['Sparks', [
    ['Goal', (side) => ({ ...place, type: 'sparkScored', side, value: 1 })],
    ['Catch', (side) => ({ ...place, type: 'emberCaught', side, value: 1 })],
    ['Throw', (side) => ({ ...place, type: 'sparkThrown', side, value: 1 })],
    ['Block', (side) => ({ ...place, type: 'throwBlocked', side, value: 1 })],
  ]],
  ['Ember', [
    ...[2, 3, 4, 5].map((value): [string, Make] => [`Grows to ${value}`, (side) => ({ ...place, type: 'emberGrown', side, value })]),
    ['Launch', (side) => ({ ...place, type: 'emberLaunched', side, value: 5 })],
    ['Goal worth 5', (side) => ({ ...place, type: 'sparkScored', side, value: 5 })],
    ['Knocked loose', (side) => ({ ...place, type: 'emberKnocked', side, value: 4 })],
    ['Dropped', (side) => ({ ...place, type: 'emberDropped', side, value: 3 })],
    ['Burned out', (side) => ({ ...place, type: 'emberBurned', side, value: 5 })],
  ]],
  ['Crown', [
    ['Won', (side) => ({ ...place, type: 'crownGained', side })],
    ['Hit', (side) => ({ ...place, type: 'crownHit', side, value: 3 })],
    ['Lost', (side) => ({ ...place, type: 'crownLost', side })],
  ]],
  ['Bomb', [
    ['Lands', () => ({ ...place, type: 'bombDropped', value: 4 })],
    ['Tick', () => ({ ...place, type: 'bombTicked', secondsLeft: 12 })],
    ['Last tick', () => ({ ...place, type: 'bombTicked', secondsLeft: 0.5 })],
    ['Shove', (side) => ({ ...place, type: 'bombShoved', side })],
    ['Hit by a throw', (side) => ({ ...place, type: 'bombKnocked', side, value: 3 })],
    ['Crosses', (side) => ({ ...place, type: 'bombCrossed', side, value: 6 })],
    ['Bursts', (side) => ({ ...place, type: 'bombBurst', side, value: 7 })],
  ]],
  ['Before and after', [
    ['Eye blinks', () => ({ type: 'eyeBlinked' })],
    ['Loading', () => ({ type: 'loading' })],
    ['Hand selected', (side) => ({ type: 'handSelected', side })],
    ['Countdown', () => 'count'],
    ['Start', () => 'start'],
    ['Win', (side) => ({ ...place, type: 'roundEnded', side })],
    ['Draw', () => ({ ...place, type: 'roundEnded', side: null })],
    ['New best', () => 'newBest'],
    ['Pose', () => ({ type: 'poseTaken' })],
    ...[0, 1, 2, 3].map((index): [string, Make] => [`Strip picture ${index + 1}`, () => ({ type: 'stripFrame', index })]),
    ['Strip done', () => ({ type: 'stripDone' })],
  ]],
]
const SCENE_NAMES: [keyof typeof SCENES, string][] = [
  ['calm', 'Calm play'],
  ['busy', 'Busy play'],
  ['crowded', 'Far too many sparks'],
  ['last', 'Last seconds with the bomb'],
]

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const volume = get<HTMLInputElement>('volume')
const stopButton = get<HTMLButtonElement>('stop')

let live: { context: AudioContext; out: GainNode; mixer: ReturnType<typeof createMixer>; crowd: ReturnType<typeof createCrowd> } | null = null
let frame = 0
/** Ears hear loudness in steps, not in amounts, so the slider is squared. */
const gain = () => (Number(volume.value) / 100) ** 2

function audio() {
  if (!live) {
    const context = new AudioContext({ latencyHint: 'interactive' })
    const out = context.createGain()
    out.gain.value = gain()
    out.connect(context.destination)
    const mixer = createMixer(context, out)
    live = { context, out, mixer, crowd: createCrowd(mixer) }
  }
  void live.context.resume()
  return live
}

const sceneButtons = SCENE_NAMES.map(([name, label]) => {
  const button = document.createElement('button')
  button.append(Object.assign(document.createElement('span'), { textContent: label }), document.createElement('i'))
  button.onclick = () => playScene(name, button)
  return button
})
get('scenes').append(...sceneButtons)

function endScene() {
  cancelAnimationFrame(frame)
  for (const button of sceneButtons) {
    button.removeAttribute('aria-current')
    button.style.removeProperty('--done')
  }
}

function stop() {
  endScene()
  if (!live) return
  const { context, out } = live
  live = null
  out.gain.setTargetAtTime(0, context.currentTime, 0.015)
  setTimeout(() => void context.close(), 150)
}

function playScene(name: keyof typeof SCENES, button: HTMLButtonElement) {
  stop()
  const scene = SCENES[name]
  const { context, mixer, crowd } = audio()
  button.setAttribute('aria-current', 'true')
  let start = 0
  let next = 0
  const step = () => {
    frame = requestAnimationFrame(step)
    if (context.state !== 'running') return
    const now = soon(context)
    start ||= now
    const at = now - start
    while (next < scene.events.length && scene.events[next]!.at <= at) crowd.play(scene.events[next++]!.sound, now)
    const embers = scene.embers(at)
    for (const side of SIDES) mixer.hum(side, embers[side] && humFor(side, embers[side], at), now)
    button.style.setProperty('--done', String(Math.min(1, at / scene.seconds)))
    if (at > scene.seconds) endScene()
  }
  step()
}

const chosenSide = () => Number(document.querySelector<HTMLInputElement>('input[name=side]:checked')!.value) as Side

for (const [title, sounds] of GROUPS) {
  const group = document.createElement('section')
  const buttons = document.createElement('div')
  buttons.className = 'sounds'
  for (const [label, make] of sounds) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = () => {
      const { context, crowd } = audio()
      crowd.play(make(chosenSide()), soon(context))
    }
    buttons.append(button)
  }
  group.append(Object.assign(document.createElement('h2'), { textContent: title }), buttons)
  get('effects').append(group)
}

stopButton.onclick = stop
addEventListener('keydown', (event) => event.key === 'Escape' && stop())
volume.oninput = () => live?.out.gain.setTargetAtTime(gain(), live.context.currentTime, 0.015)
