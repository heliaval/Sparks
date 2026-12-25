import { beforeEach, expect, test } from 'vitest'
import type { GameEvent } from '../contracts'
import { EVERY_SOUND } from './examples'
import { FakeContext, type FakeNode } from './fake-audio'
import { createMixer, MAX_VOICES, type Mixer } from './mixer'
import { humFor, lengthOf, recipeFor, type Sound } from './recipes'

let context: FakeContext
let mixer: Mixer
beforeEach(() => {
  context = new FakeContext()
  mixer = createMixer(context as unknown as BaseAudioContext)
})

const place = { at: 0, x: 640, y: 0 }
const play = (sound: Sound, now: number) => mixer.play(recipeFor(sound), now) !== null
const goal = (side: 0 | 1, value = 1): GameEvent => ({ ...place, type: 'sparkScored', side, value })
const firstStart = (sources: FakeNode[]) => Math.min(...sources.map((source) => source.startAt!))
const pitches = (sound: Sound) => recipeFor(sound).tones.map((tone) => tone.from)

test('every sound is short, and starts and ends its tones on time', () => {
  for (const sound of Object.values(EVERY_SOUND)) {
    const before = context.sources.length
    const now = before
    const recipe = recipeFor(sound)
    expect(createMixer(context as unknown as BaseAudioContext).play(recipe, now)).not.toBeNull()
    const sources = context.sources.slice(before)
    expect(sources).toHaveLength(recipe.tones.length)
    expect(firstStart(sources)).toBe(now)
    expect(Math.max(...sources.map((source) => source.stopAt))).toBeCloseTo(now + lengthOf(recipe.tones))
    expect(lengthOf(recipe.tones)).toBeLessThan(1.4)
  }
})

test('the same sound does not stack up, but both sides may score at once', () => {
  expect(play(goal(0), 1)).toBe(true)
  expect(play(goal(0), 1.02)).toBe(false)
  expect(play(goal(1), 1.02)).toBe(true)
  expect(play(goal(0), 1.07)).toBe(true)
})

test('a full mixer drops details, and gives way to what matters', () => {
  const recipe = recipeFor('count')
  for (let i = 0; i < MAX_VOICES; i++) expect(mixer.play({ ...recipe, key: `${i}` }, 1)).not.toBeNull()
  expect(play(goal(0), 1.01)).toBe(false)
  expect(play('start', 1.02)).toBe(true)
  expect(mixer.voices(1.02)).toBe(MAX_VOICES)
  const oldest = context.sources.slice(0, recipe.tones.length)
  for (const source of oldest) expect(source.stopAt).toBeCloseTo(1.09)
  expect(mixer.voices(3)).toBe(0)
})

test('an important sound lowers the details and lets them come back', () => {
  play('start', 5)
  // The first gains are the level, the master and the three ranks.
  const [, , details, normal, important] = context.nodes.filter((node) => node.kind === 'gain')
  for (const node of [details!, normal!]) {
    expect(node.gain.goal(5.1)).toBeLessThan(0.5)
    expect(node.gain.goal(5.31)).toBe(1)
  }
  expect(important!.gain.goal(5.1)).toBe(1)
})

test('burst, result and new best follow each other when asked for at once', () => {
  const starts = [
    { ...place, type: 'bombBurst', side: 0, value: 6 } as const,
    { ...place, type: 'roundEnded', side: 0 } as const,
    'newBest' as const,
  ].map((sound) => {
    const before = context.sources.length
    expect(play(sound, 60)).toBe(true)
    return firstStart(context.sources.slice(before))
  })
  expect(starts[0]).toBe(60)
  expect(starts[1]).toBeCloseTo(60.75)
  expect(starts[2]).toBeCloseTo(62.05)
})

test('sounds teach: growing rises, ticks rise, sides differ in voice, pitch and place', () => {
  const grown = [1, 2, 3, 4, 5].map((value) => pitches({ ...place, type: 'emberGrown', side: 0, value })[0]!)
  expect(grown).toEqual([...grown].sort((a, b) => a - b))
  expect(new Set(grown).size).toBe(5)
  const ticks = [12, 6, 3, 0].map((secondsLeft) => pitches({ ...place, type: 'bombTicked', secondsLeft })[0]!)
  expect(ticks).toEqual([...ticks].sort((a, b) => a - b))

  const [left, right] = ([0, 1] as const).map((side) => recipeFor({ ...place, type: 'sparkThrown', side, value: 1 }))
  expect(left!.pan[0]).toBeLessThan(-0.5)
  expect(right!.pan[0]).toBeGreaterThan(0.5)
  expect(left!.tones[1]!.from).toBeGreaterThan(right!.tones[1]!.from * 1.2)
  expect([left, right].map((recipe) => recipe!.tones[1]!.wave)).toEqual(['glass', 'reed'])
})

test('a crown hit travels from the leader to the thrower, one more note for each point', () => {
  const hit = (value: number) => recipeFor({ ...place, type: 'crownHit', side: 0, value })
  expect(hit(1).pan[0]).toBeGreaterThan(0)
  expect(hit(1).pan[1]).toBeLessThan(0)
  expect(hit(2).tones.length).toBeGreaterThan(hit(1).tones.length)
})

test('the hum rises, warns by switching on and off near the end, and ends without news', () => {
  const at = (burn: number, value: number, time = 0) => humFor(0, { x: 0, y: 0, r: 20, value, burn }, time)
  expect(at(0.5, 4).pitch).toBeGreaterThan(at(0.1, 1).pitch)
  const switches = (burn: number) => {
    const on = Array.from({ length: 200 }, (_, i) => at(burn, 5, i / 200).gain > 0)
    return on.filter((value, i) => i > 0 && value !== on[i - 1]).length
  }
  expect(switches(0.5)).toBe(0)
  expect(switches(0.8)).toBeGreaterThan(8)
  expect(switches(0.95)).toBeGreaterThan(switches(0.8) * 1.5)

  mixer.hum(0, { pitch: 300, gain: 0.2 }, 2)
  const volume = [...context.sources[0]!.outputs][0]!
  expect(volume.gain.goal(2.1)).toBe(0.2)
  expect(volume.gain.goal(2.4)).toBe(0)
  mixer.hum(0, null, 2.5)
  expect(context.sources[0]!.stopAt).toBeCloseTo(2.7)
})

test('odd values still give a sound', () => {
  for (const value of [NaN, -4, 0, 1e9]) {
    for (const type of ['sparkScored', 'emberCaught', 'emberGrown', 'emberLaunched', 'crownHit', 'bombKnocked', 'bombCrossed'] as const) {
      const recipe = recipeFor({ at: 0, x: NaN, y: NaN, type, side: 0, value })
      expect(createMixer(context as unknown as BaseAudioContext).play(recipe, 0)).not.toBeNull()
      expect(recipe.tones.length).toBeLessThan(20)
    }
    expect(() => mixer.play(recipeFor({ at: 0, x: NaN, y: 0, type: 'bombTicked', secondsLeft: value }), 0)).not.toThrow()
  }
})
