// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { RoundSnapshot } from '../contracts'
import { FakeContext } from './fake-audio'
import { createSounds } from './sounds'

const made = () => FakeContext.made
const newest = () => FakeContext.made.at(-1)!

/** Lets seconds pass for the page and, unless it is frozen, for the newest audio clock. */
function pass(seconds: number, frozen = false) {
  for (let i = 0; i < seconds * 10; i++) {
    if (!frozen && made().length && newest().state === 'running') newest().currentTime += 0.1
    vi.advanceTimersByTime(100)
  }
}

const round = (burn: number | null): RoundSnapshot => ({
  time: 10,
  secondsLeft: 50,
  score: [0, 0],
  opening: { y: 300, height: 200 },
  sparks: [],
  embers: [burn === null ? null : { x: 200, y: 200, r: 20, value: 2, burn }, null],
  crowns: [null, null],
  bomb: null,
  bodies: [null, null],
  over: false,
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('AudioContext', FakeContext)
  FakeContext.made = []
  FakeContext.firstState = 'running'
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('nothing starts or sounds before the first click', () => {
  const sounds = createSounds()
  sounds.play('count')
  sounds.update(round(0.5))
  sounds.update(null)
  pass(5)
  expect(made()).toHaveLength(0)
  sounds.unlock()
  sounds.unlock()
  expect(made()).toHaveLength(1)
  expect(newest().sources).toHaveLength(0)
  sounds.play('count')
  expect(newest().sources.length).toBeGreaterThan(0)
})

test('a sound asked for while waking up plays, an old one does not', () => {
  FakeContext.firstState = 'suspended'
  const sounds = createSounds()
  sounds.unlock()
  expect(newest().resumes).toBe(1)
  sounds.play('count')
  vi.advanceTimersByTime(100)
  newest().setState('running')
  const played = newest().sources.length
  expect(played).toBeGreaterThan(0)

  newest().setState('suspended')
  sounds.play('start')
  vi.advanceTimersByTime(900)
  newest().setState('running')
  expect(newest().sources).toHaveLength(played)
})

test('audio put to sleep is resumed, and replaced when that does not help', () => {
  const sounds = createSounds()
  sounds.unlock()
  pass(3)
  newest().setState('suspended')
  pass(1)
  expect(newest().resumes).toBe(1)
  pass(1.1)
  expect(made()).toHaveLength(2)
  expect(made()[0]!.state).toBe('closed')
  sounds.play('count')
  expect(newest().sources.length).toBeGreaterThan(0)
})

test('a clock that stands still or a closed context leads to new audio, less and less often', () => {
  const sounds = createSounds()
  sounds.unlock()
  pass(3)
  pass(3, true)
  expect(made()).toHaveLength(2)
  pass(3)
  void newest().close()
  pass(3)
  expect(made()).toHaveLength(3)
  pass(3600, true)
  expect(made().length).toBeLessThan(75)
  pass(5)
  const settled = made().length
  pass(60)
  expect(made()).toHaveLength(settled)
})

test('without any click, closed or stuck audio is replaced only where the browser allowed sound before', () => {
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } })
  FakeContext.firstState = 'suspended'
  const sounds = createSounds()
  sounds.unlock()
  pass(60)
  expect(made()).toHaveLength(1)

  // The booth's browser lets sound start by itself.
  FakeContext.firstState = 'running'
  newest().setState('running')
  pass(3)
  void newest().close()
  pass(3)
  expect(made()).toHaveLength(2)
  pass(3)
  pass(3, true)
  expect(made()).toHaveLength(3)
  sounds.play('count')
  expect(newest().sources.length).toBeGreaterThan(0)
})

test('sounds, the hum and mute are planned after the part the speakers already have', () => {
  const sounds = createSounds()
  sounds.unlock()
  const context = newest()
  context.currentTime = 5
  sounds.play('count')
  const planned = context.sources.length
  expect(Math.min(...context.sources.map((source) => source.startAt!))).toBeGreaterThanOrEqual(5 + context.baseLatency)
  sounds.update(round(0.5))
  const volume = [...context.sources[planned]!.outputs][0]!
  const master = context.nodes.filter((node) => node.kind === 'gain')[1]!
  sounds.setMuted(true)
  for (const node of [volume, master]) for (const change of node.gain.changes.filter(({ time }) => time > 0)) expect(change.time).toBeGreaterThanOrEqual(5 + context.baseLatency)
})

test('after a device change the audio moves over, but not in the middle of a round', () => {
  const devices = new EventTarget()
  vi.stubGlobal('navigator', { mediaDevices: devices })
  const sounds = createSounds()
  sounds.unlock()
  sounds.update(round(null))
  pass(2)
  devices.dispatchEvent(new Event('devicechange'))
  pass(5)
  expect(made()).toHaveLength(1)
  sounds.update(null)
  pass(2)
  expect(made()).toHaveLength(2)
  pass(10)
  expect(made()).toHaveLength(2)
})

test('mute silences at once, adds nothing, and is remembered', () => {
  const sounds = createSounds()
  sounds.unlock()
  sounds.setMuted(true)
  const master = newest().nodes.filter((node) => node.kind === 'gain')[1]!
  expect(master.gain.goal(1)).toBe(0)
  sounds.play('start')
  sounds.update(round(0.5))
  expect(newest().sources).toHaveLength(0)
  expect(createSounds().muted()).toBe(true)
  sounds.setMuted(false)
  expect(master.gain.goal(1)).toBe(1)
  sounds.play('start')
  expect(newest().sources.length).toBeGreaterThan(0)
  expect(createSounds().muted()).toBe(false)
})

test('a flood before sound is allowed, while muted or while the page is away is not played later', () => {
  const flood = (sounds: ReturnType<typeof createSounds>) => {
    for (let i = 0; i < 2000; i++) sounds.play({ at: 0, x: 0, y: 0, type: 'sparkScored', side: i % 2 ? 1 : 0, value: 1 })
  }
  const sounds = createSounds()
  flood(sounds)
  sounds.unlock()
  expect(newest().sources).toHaveLength(0)
  sounds.setMuted(true)
  flood(sounds)
  sounds.setMuted(false)
  expect(newest().sources).toHaveLength(0)

  // The page goes away and the browser puts the audio to sleep.
  newest().setState('suspended')
  flood(sounds)
  vi.advanceTimersByTime(900)
  const before = newest().resumes
  document.dispatchEvent(new Event('visibilitychange'))
  expect(newest().resumes).toBe(before + 1)
  newest().setState('running')
  expect(newest().sources).toHaveLength(0)
  sounds.play('count')
  expect(newest().sources.length).toBeGreaterThan(0)
})

test('an ember hums while held and stops with the round', () => {
  const sounds = createSounds()
  sounds.unlock()
  for (let i = 0; i < 60; i++) sounds.update(round(0.4))
  expect(newest().sources).toHaveLength(1)
  expect(newest().sources[0]!.stopAt).toBe(Infinity)
  sounds.update({ ...round(0.4), over: true })
  expect(newest().sources[0]!.stopAt).toBeLessThan(1)
  sounds.update(null)
  expect(newest().sources).toHaveLength(1)
})

test('missing audio, broken audio and blocked storage never throw', () => {
  const useAll = () => {
    const sounds = createSounds()
    sounds.unlock()
    sounds.play('start')
    sounds.update(round(0.9))
    sounds.setMuted(true)
    expect(sounds.muted()).toBe(true)
    sounds.setMuted(false)
    pass(3)
  }
  vi.stubGlobal('AudioContext', undefined)
  expect(useAll).not.toThrow()
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no more contexts') } })
  expect(useAll).not.toThrow()
  vi.stubGlobal('AudioContext', FakeContext)
  vi.spyOn(FakeContext.prototype as unknown as { make: () => never }, 'make').mockImplementation(() => { throw new Error('broken') })
  expect(useAll).not.toThrow()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  expect(useAll).not.toThrow()
})
