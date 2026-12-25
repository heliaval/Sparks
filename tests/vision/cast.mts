/** Shared by the browser checks of the home view: runs casts in one browser and sums up what was found. */
import { afterAll, beforeAll } from 'vitest'
import { openApp, type OpenedApp } from '../../e2e/browser.mts'
import { CASTS, type CastName } from '../../tools/scene.mts'
import type { CastLog, CastTrial } from './home.mts'
import type { KeptWindow } from './page.mts'

export function castBrowser() {
  let app: OpenedApp
  beforeAll(async () => {
    app = await openApp({ route: '#/board' })
    await app.page.addScriptTag({ type: 'module', url: '/tests/vision/page.mts' })
  })
  afterAll(() => app.close())
  return async (name: CastName, trial: Omit<CastTrial, 'cast'>) => {
    const log = await app.page.evaluate((trial) => (window as unknown as KeptWindow).watchCast(trial), { ...trial, cast: CASTS[name] })
    const people = sumUp(name, log)
    const took = log.frames.map((frame) => frame.took)
    console.log(name, trial.learn === false ? '(room unknown)' : '', log.method, 'worker ms', at(took, 0.5), at(took, 0.95), '\n' + people.map((person) => JSON.stringify(person)).join('\n'))
    return { log, people, took: at(took, 0.5)! }
  }
}

const at = (list: number[], share: number) => {
  const value = [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))]
  return value === undefined ? null : +value.toFixed(2)
}

/** One line of numbers per person of the cast. Distances on the body are in head radii, others in stage pixels. */
export function sumUp(name: CastName, { frames }: CastLog) {
  return CASTS[name].map((actor, k) => {
    const { from, act = '', actFrom = 0, actTo = 0 } = actor as { from: number; act?: string; actFrom?: number; actTo?: number }
    const seen = frames.flatMap((frame) => frame.people.filter((person) => person.actor === k).map((person) => ({ at: frame.at, person, truth: frame.truth[k]! })))
    const inView = frames.filter(({ truth }) => truth[k] && truth[k].head[0] > 0 && truth[k].head[0] < 1280)
    const held = seen.filter((one) => act && one.at > actFrom + 0.7 && one.at < actTo - 0.5)
    const still = seen.filter((one) => one.at > from + 0.7 && one.person.moved)
    const hands = held.flatMap(({ person, truth }) =>
      person.hands.map((hand, side) => ({ found: hand.confidence > 0, off: Math.hypot(hand.x - truth.hands[side]![0], hand.y - truth.hands[side]![1]) / truth.head[2] })),
    )
    const full = seen.find(({ person }) => person.raise >= 1)
    return {
      act,
      size: actor.size,
      shownAfter: seen.length ? +(seen[0]!.at - inView[0]!.at).toFixed(2) : null,
      shown: +(seen.filter(({ truth }) => truth.head[0] > 0 && truth.head[0] < 1280).length / inView.length).toFixed(2),
      ids: new Set(seen.map(({ person }) => person.id)).size,
      overlap: [at(seen.flatMap(({ person }) => person.overlap ?? []), 0.5), at(seen.flatMap(({ person }) => person.overlap ?? []), 0.1)],
      headOff: [at(seen.map(({ person, truth }) => Math.hypot(person.head.x - truth.head[0], person.head.y - truth.head[1]) / truth.head[2]), 0.5), at(seen.map(({ person, truth }) => Math.hypot(person.head.x - truth.head[0], person.head.y - truth.head[1]) / truth.head[2]), 0.95)],
      shoulderOff: at(seen.filter(({ person }) => person.shoulders[0].confidence > 0.5).flatMap(({ person, truth }) => person.shoulders.map((place, side) => Math.hypot(place.x - truth.shoulders[side]![0], place.y - truth.shoulders[side]![1]) / truth.head[2])), 0.5),
      handsFound: hands.length ? +(hands.filter(({ found }) => found).length / hands.length).toFixed(2) : null,
      handOff: [at(hands.filter(({ found }) => found).map(({ off }) => off), 0.5), at(hands.filter(({ found }) => found).map(({ off }) => off), 0.9)],
      lineMoved: [at(still.map(({ person }) => person.moved![0]), 0.5), at(still.map(({ person }) => person.moved![1]), 0.95)],
      raiseMost: Math.max(0, ...seen.map(({ person }) => +person.raise.toFixed(2))),
      fullAfter: full ? +(full.at - actFrom).toFixed(2) : null,
      side: seen.at(-1)?.person.side ?? null,
    }
  })
}
