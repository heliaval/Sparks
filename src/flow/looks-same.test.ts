import { expect, test } from 'vitest'
import type { FlowState, Playing, Screen } from '../contracts'
import { looksSame } from './looks-same'

const source: FlowState['source'] = { mode: 'camera', players: 'all' }
const at = (screen: Screen, rest: Partial<FlowState> = {}): FlowState => ({ place: 'booth', screen, camera: 'ready', source, ...rest })
const playing: Playing = {
  id: 'a',
  match: { round: 1, wins: [0, 0], winner: null, rounds: [] },
  options: { round: 1, mode: 'camera', players: ['person', 'person'], skill: 0.5, seed: 1 },
  players: ['person', 'person'],
}
const joining = (secondsLeft: number, joined: [boolean, boolean] = [true, false]) => at({ name: 'joining', joined, secondsLeft })

test('a countdown looks different once a second', () => {
  expect(looksSame(joining(2.98), joining(2.02))).toBe(true)
  expect(looksSame(joining(2.98), joining(3.02))).toBe(false)
  expect(looksSame(joining(2.02), joining(1.98))).toBe(false)
})

test('a countdown that no screen shows never looks different', () => {
  expect(looksSame(at({ name: 'intro', ...playing, secondsLeft: 9 }), at({ name: 'intro', ...playing, secondsLeft: 2 }))).toBe(true)
  expect(looksSame(at({ name: 'roundEnd', winner: 0, ...playing, secondsLeft: 2.5 }), at({ name: 'roundEnd', winner: 0, ...playing, secondsLeft: 0.1 }))).toBe(true)
})

test('everything else shows at once', () => {
  expect(looksSame(joining(3), joining(3, [true, true]))).toBe(false)
  expect(looksSame(joining(3), at({ name: 'home' }))).toBe(false)
  expect(looksSame(joining(3), { ...joining(3), camera: 'unplugged' })).toBe(false)
  const round = at({ name: 'round', ...playing })
  expect(looksSame(round, at({ name: 'round', ...playing }))).toBe(true)
  expect(looksSame(round, at({ name: 'round', ...playing, id: 'b' }))).toBe(false)
  expect(looksSame(round, at({ name: 'round', ...playing, players: ['person', 'computer'] }))).toBe(false)
  expect(looksSame(round, at({ name: 'round', ...playing, hold: 0.4 } as never))).toBe(false)
})
