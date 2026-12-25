import { beforeEach, expect, test } from 'vitest'
import type { GameEvent, Side } from '../contracts'
import { createCrowd } from './crowd'
import { EVERY_SOUND } from './examples'
import { FakeContext, type FakeNode } from './fake-audio'
import { createMixer, DETAIL_VOICES, MAX_VOICES, type Mixer } from './mixer'
import { humFor, recipeFor, RUNGS } from './recipes'
import { SCENES, shower } from './scenes'

let context: FakeContext
let mixer: Mixer
let crowd: ReturnType<typeof createCrowd>
beforeEach(() => {
  context = new FakeContext()
  mixer = createMixer(context as unknown as BaseAudioContext)
  crowd = createCrowd(mixer)
})

const goal = (side: Side, value = 1): GameEvent => ({ at: 0, x: 0, y: 0, type: 'sparkScored', side, value })
/** The pitch of the first note a sound starts. */
const pitchOf = (action: () => unknown) => {
  const before = context.sources.length
  action()
  return context.sources[before]?.frequency.changes[0]?.value
}

test('everything that can sound together belongs to one scale', () => {
  const semitones = (pitch: number) => 12 * Math.log2(pitch / 523.25)
  const inScale = (pitch: number) => {
    const away = semitones(pitch)
    expect(Math.abs(away - Math.round(away))).toBeLessThan(0.01)
    expect([0, 2, 4, 7, 9]).toContain(((Math.round(away) % 12) + 12) % 12)
    expect(pitch).toBeGreaterThan(260)
  }
  for (const given of Object.values(EVERY_SOUND)) {
    const sides = typeof given === 'object' && 'side' in given && given.side !== null ? [0, 1] : [null]
    for (const side of sides) {
      const sound = side === null ? given : ({ ...(given as GameEvent), side } as GameEvent)
      for (let rung = 0; rung <= RUNGS; rung++) {
        const { tones, more } = recipeFor(sound, rung)
        // The short tip of a glass note is two octaves up, so it is in the scale as well.
        for (const tone of [...tones, ...more.flat()]) if (tone.wave !== 'noise') inScale(tone.to)
      }
    }
  }
  for (const side of [0, 1] as const) {
    for (const burn of [0, 0.5, 0.8, 0.99]) for (const value of [1, 2, 3, 4, 5]) inScale(humFor(side, { x: 0, y: 0, r: 20, value, burn }, 0).pitch)
  }
})

test('equal sounds at one moment become one richer sound', () => {
  const outcomes = Array.from({ length: 6 }, () => crowd.play(goal(0), 1))
  expect(outcomes).toEqual(['played', 'joined', 'joined', 'joined', 'left out', 'left out'])
  expect(mixer.voices(1)).toBe(1)
  expect(context.sources).toHaveLength(recipeFor(goal(0)).tones.length + 3)
  // The other side starts a moment later, not on top.
  expect(crowd.play(goal(1), 1)).toBe('played')
  const start = context.sources.at(-1)!.startAt!
  expect(start).toBeGreaterThan(1.01)
  expect(start).toBeLessThan(1.15)
})

test('quick catches climb the scale, stay near the top, and come down in a pause', () => {
  const row = Array.from({ length: 20 }, (_, i) => pitchOf(() => crowd.play(goal(0), 1 + i * 0.3))!)
  const climb = row.slice(0, RUNGS + 1)
  expect(climb).toEqual([...climb].sort((a, b) => a - b))
  expect(new Set(climb).size).toBe(RUNGS + 1)
  const top = Math.max(...climb)
  for (const pitch of row.slice(RUNGS)) {
    expect(pitch).toBeLessThanOrEqual(top)
    expect(pitch).toBeGreaterThan(climb[RUNGS - 4]!)
  }
  for (let i = RUNGS + 1; i < row.length; i++) expect(row[i]).not.toBe(row[i - 1])
  const last = 1 + 19 * 0.3
  const partly = pitchOf(() => crowd.play(goal(0), last + 1.2))!
  expect(partly).toBeLessThan(top)
  expect(partly).toBeGreaterThan(climb[0]!)
  expect(pitchOf(() => crowd.play(goal(0), last + 5))).toBe(climb[0])
  // Slow catches do not climb.
  expect(pitchOf(() => crowd.play(goal(0), last + 6))).toBe(climb[0])
})

test('a small goal never stands in for a big ember', () => {
  crowd.play(goal(0), 1)
  expect(crowd.play(goal(0, 5), 1.01)).toBe('played')
})

/** Plays a scene and returns the outcomes, the starts and the most voices of each kind. */
function run({ events }: ReturnType<typeof shower>) {
  const outcomes = { played: 0, joined: 0, 'left out': 0 }
  let most = 0
  for (const { at, sound } of events) {
    outcomes[crowd.play(sound, at)]++
    most = Math.max(most, mixer.voices(at))
  }
  return { outcomes, most }
}

test.each([[1, 10], [5, 50], [20, 200], [60, 600], [200, 2000]])('%i sparks a second', (rate, count) => {
  const { outcomes, most } = run(shower(rate, 10))
  expect(outcomes.played + outcomes.joined + outcomes['left out']).toBe(count)
  expect(most).toBeLessThanOrEqual(DETAIL_VOICES)
  // Up to 20 a second every spark is heard, alone or in another. Above that the number of starts stays level.
  if (rate <= 20) expect(outcomes['left out']).toBe(0)
  else expect(outcomes.played).toBeLessThan(180)
  expect(outcomes.played).toBeGreaterThan(Math.min(count * 0.7, 120))
})

test('every scene can be heard at once, so its button does not look dead', () => {
  for (const [name, { events }] of Object.entries(SCENES)) expect(events[0]!.at, name).toBeLessThanOrEqual(0.5)
})

test('everything at one moment fits, and nothing plays long after', () => {
  for (let i = 0; i < 20; i++) for (const sound of Object.values(EVERY_SOUND)) crowd.play(sound, 1)
  expect(mixer.voices(1)).toBeLessThanOrEqual(MAX_VOICES)
  expect(mixer.voices(6)).toBe(0)
  for (const source of context.sources) expect(Math.max(source.startAt!, source.stopAt)).toBeLessThan(6)
})

test('200 new bests do not push the next one far away', () => {
  for (let i = 0; i < 200; i++) crowd.play('newBest', 1)
  expect(mixer.voices(1)).toBe(1)
  const before = context.sources.length
  expect(crowd.play('newBest', 3)).toBe('played')
  expect(context.sources[before]!.startAt).toBe(3)
})

// 68,400 sounds take 2 s alone, and over 5 s next to all other test files.
test('400 rounds leave nothing behind', { timeout: 30_000 }, () => {
  const round = SCENES.busy
  const open = new Set<FakeNode>()
  let most = 0
  let seen = 0
  for (let i = 0; i < 400; i++) {
    const from = i * 60
    for (const { at, sound } of [...round.events, ...SCENES.last.events.map((event) => ({ ...event, at: event.at + 12 }))]) {
      const now = from + at
      crowd.play(sound, now)
      most = Math.max(most, mixer.voices(now))
      for (const node of context.nodes.slice(seen)) if (node.kind === 'panner') open.add(node)
      // Like a browser: a source that has ended says so, and is then forgotten.
      for (const source of context.sources) if (source.stopAt <= now) source.onended?.()
      context.nodes = context.nodes.filter((node) => node.kind === 'source' && node.stopAt > now)
      seen = context.nodes.length
      for (const node of open) if (node.outputs.size === 0) open.delete(node)
    }
    expect(open.size).toBeLessThanOrEqual(MAX_VOICES * 2)
  }
  for (const source of context.sources) source.onended?.()
  for (const node of open) expect(node.outputs.size).toBe(0)
  expect(most).toBeLessThanOrEqual(MAX_VOICES)
  expect(mixer.voices(1e6)).toBe(0)
})
