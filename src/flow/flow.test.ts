import { describe, expect, test } from 'vitest'
import {
  AGAIN_SECONDS, AWAY_SECONDS, JOIN_SECONDS, LAST_ROUND_END_SECONDS, POSE_SECONDS, ROUND_END_SECONDS, ROUND_SECONDS, STRIP_SECONDS, VISIT_SECONDS,
  type CameraStatus, type FlowAction, type FlowState, type Person, type PerSide, type Place, type RoundOutcome, type Screen, type Side,
} from '../contracts'
import { createRng } from '../core/rng'
import { introSeconds } from '../render'
import { createFlow, LEAST_STRIP_SECONDS, NO_CAMERA_SECONDS, SKIP_AFTER, STRIP_AWAY_SECONDS } from './flow'

const STEP = 0.05

function setup(place: Place = 'booth', random: () => number = createRng(1)) {
  let number = 0
  const flow = createFlow({ place, random, now: () => 1_800_000_000_000, takeNumber: () => ++number })
  /** How far the hands of each player are up, or null when that side is empty. `passing` people have no side. */
  const see = (left: number | null, right: number | null, passing = 0, status: CameraStatus = 'ready') => {
    const people = [left, right].flatMap((raise, side) => (raise === null ? [] : [{ id: side, side: side as Side, raise } as Person]))
    for (let i = 0; i < passing; i++) people.push({ id: 9 + i, side: null, raise: 0 } as Person)
    flow.send({ type: 'vision', frame: { status, present: [left !== null, right !== null], people } })
  }
  const name = () => flow.state().screen.name
  const game = {
    flow,
    see,
    name,
    /** The camera says something else than `ready`. */
    camera: (status: CameraStatus) => see(null, null, 0, status),
    choose: (action: FlowAction) => flow.send({ type: 'choose', action }),
    wait(seconds: number) {
      for (let i = 0; i < Math.round(seconds / STEP); i++) flow.send({ type: 'tick', seconds: STEP })
    },
    /** Waits for a screen and returns the seconds it took. */
    until(wanted: Screen['name'], most = 60) {
      let seconds = 0
      for (; name() !== wanted; seconds += STEP) {
        if (seconds > most) throw new Error(`still ${name()} after ${most} s, not ${wanted}`)
        flow.send({ type: 'tick', seconds: STEP })
      }
      return seconds
    },
    screen<Name extends Screen['name']>(wanted: Name) {
      const { screen } = flow.state()
      expect(screen.name).toBe(wanted)
      return screen as Extract<Screen, { name: Name }>
    },
    /** The engine ends the round. `winner` null means that nobody scored. */
    over(winner: Side | null, score: PerSide<number> = winner === null ? [0, 0] : winner ? [3, 9] : [9, 3]) {
      const { id, players } = game.screen('round')
      const outcome: RoundOutcome = { score, winner, players: [...players], poses: [null, null] }
      flow.send({ type: 'roundOver', id, outcome })
    },
  }
  return game
}
type Game = ReturnType<typeof setup>

/** Raises hands from the home screen. */
function joining(left = true, right = false, place: Place = 'booth') {
  const game = setup(place)
  game.see(null, null, 1)
  game.see(left ? 1 : null, right ? 1 : null)
  game.screen('joining')
  return game
}
function intro(left = true, right = true, place: Place = 'booth') {
  const game = joining(left, right, place)
  game.until('intro')
  game.see(left ? 0 : null, right ? 0 : null)
  return game
}
function round(left = true, right = true) {
  const game = intro(left, right)
  game.until('round')
  return game
}
/** Plays the rounds with these winners from the opening on. */
function play(game: Game, ...winners: (Side | null)[]) {
  for (const winner of winners) {
    game.until('round')
    game.wait(1)
    game.over(winner)
  }
  return game
}
const posing = (left = true, right = true) => {
  const game = play(intro(left, right), 0, 0)
  game.until('posing')
  return game
}
function strip(left = true, right = true) {
  const game = posing(left, right)
  game.until('strip')
  return game
}
/** A game at home without a camera, on the mouse screen. */
function noCamera() {
  const game = setup('home')
  game.camera('starting')
  game.camera('missing')
  game.screen('mouse')
  return game
}
function mouseGame() {
  const game = noCamera()
  game.choose('playWithMouse')
  expect(game.flow.state()).toMatchObject({ camera: 'off', source: { mode: 'mouse', players: 1 } })
  game.flow.send({ type: 'vision', frame: { status: 'ready', present: [true, false], people: [] } })
  return game
}

describe('home', () => {
  test.each<Place>(['booth', 'home'])('%s opens with the camera on and waits for a hand as long as it takes', (place) => {
    const game = setup(place)
    expect(game.flow.state()).toEqual({ place, screen: { name: 'home' }, camera: 'off', source: { mode: 'camera', players: 'all' } })
    game.camera('starting')
    game.see(null, null, 4)
    game.wait(3600)
    expect(game.name()).toBe('home')
  })

  test('the hand that ended the last visit does not start a new one', () => {
    const game = strip()
    game.wait(1)
    game.see(1, null)
    game.until('home')
    game.wait(5)
    game.see(1, null)
    expect(game.name()).toBe('home')
    game.see(0, null)
    game.see(0.9, null)
    expect(game.name()).toBe('home')
    game.see(1, null)
    expect(game.name()).toBe('joining')
  })
})

describe('joining', () => {
  test('one alone waits six seconds, then plays the computer, on either side', () => {
    for (const side of [0, 1] as const) {
      const game = joining(side === 0, side === 1)
      expect(game.screen('joining')).toEqual({ name: 'joining', joined: [side === 0, side === 1], secondsLeft: JOIN_SECONDS })
      expect(game.until('intro')).toBeCloseTo(JOIN_SECONDS, 1)
      expect(game.screen('intro').options).toMatchObject({ round: 1, mode: 'camera', players: side ? ['computer', 'person'] : ['person', 'computer'] })
      expect(game.flow.state().source).toEqual({ mode: 'camera', players: 1 })
    }
  })

  test('a second player starts the game after 1.5 seconds, also in the last moment', () => {
    for (const late of [0.2, 5.9]) {
      const game = joining()
      game.wait(late)
      game.see(0, 1)
      expect(game.screen('joining')).toEqual({ name: 'joining', joined: [true, true], secondsLeft: 1.5 })
      expect(game.until('intro')).toBeCloseTo(1.5, 1)
      expect(game.screen('intro').players).toEqual(['person', 'person'])
      expect(game.flow.state().source).toEqual({ mode: 'camera', players: 2 })
    }
  })

  test('two hands at the same moment', () => {
    expect(joining(true, true).screen('joining')).toMatchObject({ joined: [true, true], secondsLeft: 1.5 })
  })

  test('a second one who comes and goes cannot hold the start up', () => {
    const game = joining()
    let waited = 0
    for (; game.name() === 'joining' && waited < 60; waited++) {
      game.see(0, waited % 2 ? 0 : null)
      game.wait(1)
    }
    expect(waited).toBeLessThanOrEqual(8)
    game.screen('intro')
  })

  test('two are never started with only one there', () => {
    const game = joining(true, true)
    game.wait(1)
    game.see(null, 0)
    game.until('intro')
    expect(game.flow.state().source.players).toBe(1)
    expect(game.screen('intro').players).toEqual(['computer', 'person'])
  })

  test('nobody left: home, at the latest when the time is up', () => {
    const game = joining()
    game.see(null, null, 2)
    expect(game.until('home')).toBeCloseTo(AWAY_SECONDS, 1)
    const late = joining()
    late.wait(5)
    late.see(null, null)
    expect(late.until('home')).toBeLessThanOrEqual(1.1)
  })
})

describe('the opening', () => {
  test('lasts as long as its drawing and leads into the same round', () => {
    const game = intro()
    const { id, options } = game.screen('intro')
    expect(game.until('round')).toBeCloseTo(introSeconds(1), 1)
    expect(game.screen('round')).toMatchObject({ id, options })
  })

  test.each([0, 1] as const)('player %i can skip it with a new raised hand', (side) => {
    const game = joining(true, true)
    game.until('intro')
    const hands = (raise: number) => (side ? game.see(0, raise) : game.see(raise, 0))
    // Still up from joining.
    game.see(1, 1)
    game.wait(2)
    game.see(1, 1)
    game.screen('intro')
    hands(0)
    hands(0.9)
    game.screen('intro')
    hands(1)
    game.screen('round')
  })

  test('not in the first half second, and one alone can skip too', () => {
    const game = joining()
    game.until('intro')
    game.see(0, null)
    game.see(1, null)
    game.wait(SKIP_AFTER - 0.1)
    game.screen('intro')
    game.wait(0.2)
    game.screen('round')
  })

  test('nobody can skip a game they are not part of', () => {
    const game = intro(true, false)
    game.wait(1)
    game.flow.send({ type: 'vision', frame: { status: 'ready', present: [true, false], people: [{ side: 0, raise: 0 }, { side: null, raise: 1 }] as Person[] } })
    game.wait(1)
    game.screen('intro')
  })
})

describe('a game', () => {
  test('two wins end it after two rounds, and each round has a new id and seed', () => {
    const game = intro()
    const seen: { id: string; seed: number; round: number }[] = []
    for (const winner of [1, 1] as const) {
      game.until('round')
      const { id, options } = game.screen('round')
      seen.push({ id, seed: options.seed, round: options.round })
      game.over(winner)
      expect(game.screen('roundEnd')).toMatchObject({ id, winner, options: { round: options.round } })
    }
    expect(seen.map((one) => one.round)).toEqual([1, 2])
    expect(game.screen('roundEnd').match).toMatchObject({ wins: [0, 2], winner: 1 })
    expect(game.until('posing')).toBeCloseTo(LAST_ROUND_END_SECONDS, 1)
    expect(new Set(seen.map((one) => one.id)).size).toBe(2)
    expect(new Set(seen.map((one) => one.seed)).size).toBe(2)
    for (const { seed } of seen) expect(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32).toBe(true)
  })

  test('one all plays a third round, each with its own opening', () => {
    const game = intro()
    game.until('round')
    game.over(0)
    expect(game.until('intro')).toBeCloseTo(ROUND_END_SECONDS, 1)
    expect(game.screen('intro')).toMatchObject({ options: { round: 2 }, match: { round: 2, wins: [1, 0] } })
    play(game, 1)
    game.until('intro')
    expect(game.screen('intro').options.round).toBe(3)
    play(game, 1)
    game.until('posing')
    expect(game.screen('posing').result).toMatchObject({ wins: [1, 2], winner: 1 })
  })

  test('a round without a point is played again without its opening, then a coin decides', () => {
    const game = setup('booth', () => 0.9)
    game.see(null, null)
    game.see(1, 1)
    game.until('round')
    const first = game.screen('round')
    game.over(null)
    expect(game.screen('roundEnd')).toMatchObject({ winner: null, match: { round: 1, wins: [0, 0], rounds: [] } })
    expect(game.until('round')).toBeCloseTo(AGAIN_SECONDS, 1)
    expect(game.screen('round').options.round).toBe(1)
    expect(game.screen('round').id).not.toBe(first.id)
    game.over(null)
    // Chance was 0.9.
    expect(game.screen('roundEnd')).toMatchObject({ winner: 1, match: { round: 2, wins: [0, 1] } })
    game.until('intro')
  })

  test('a round played again has a new seed', () => {
    const game = round()
    const { seed } = game.screen('round').options
    game.over(null)
    game.until('round')
    expect(game.screen('round').options.seed).not.toBe(seed)
  })

  test('the end of another round changes nothing', () => {
    const game = round()
    const before = game.flow.state()
    game.flow.send({ type: 'roundOver', id: 'other', outcome: { score: [1, 0], winner: 0, players: ['person', 'person'], poses: [null, null] } })
    expect(game.flow.state()).toBe(before)
    const { id } = game.screen('round')
    game.over(0)
    game.flow.send({ type: 'roundOver', id, outcome: { score: [1, 0], winner: 0, players: ['person', 'person'], poses: [null, null] } })
    expect(game.screen('roundEnd').match.wins).toEqual([1, 0])
  })

  test('the result has the best single round and a number for each person', () => {
    const game = intro()
    for (const [winner, score] of [[0, [12, 8]], [1, [3, 21]], [0, [15, 14]]] as [Side, PerSide<number>][]) {
      game.until('round')
      game.over(winner, score)
    }
    game.until('posing')
    const { result } = game.screen('posing')
    expect(result).toEqual({ id: result.id, players: ['person', 'person'], numbers: [1, 2], best: [15, 21], wins: [2, 1], winner: 0, endedAt: 1_800_000_000_000 })
    game.until('strip')
    expect(game.screen('strip').result).toBe(result)
  })

  test('the computer has no number, and its rounds are not the best of whoever came back', () => {
    const alone = play(intro(false, true), 0, 0)
    alone.until('posing')
    expect(alone.screen('posing').result).toMatchObject({ players: ['computer', 'person'], numbers: [null, 1] })

    const game = round()
    game.see(0, null)
    game.wait(AWAY_SECONDS + 0.1)
    game.over(1, [2, 30])
    game.see(0, 0)
    game.until('round')
    game.over(1, [4, 7])
    game.until('posing')
    expect(game.screen('posing').result).toMatchObject({ players: ['person', 'person'], best: [4, 7] })
  })
})

describe('leaving', () => {
  const screens: [Screen['name'], () => Game][] = [
    ['intro', () => intro()],
    ['round', () => round()],
    ['posing', () => posing()],
  ]
  test.each(screens)('everybody gone from %s: home', (name, open) => {
    const game = open()
    game.screen(name)
    game.see(null, null, 3)
    game.wait(AWAY_SECONDS - 0.2)
    expect(game.name()).toBe(name)
    game.wait(0.3)
    expect(game.name()).toBe('home')
    expect(game.flow.state().source).toEqual({ mode: 'camera', players: 'all' })
  })

  test('the time away goes on from one screen to the next', () => {
    const game = round()
    game.see(null, null)
    game.wait(1)
    game.over(0)
    game.wait(1.9)
    game.screen('roundEnd')
    game.wait(0.2)
    game.screen('home')
  })

  test.each([['intro', () => intro()], ['round', () => round()]] as [('intro' | 'round'), () => Game][])('one of two leaves %s: the computer takes over until they are back', (name, open) => {
    const game = open()
    game.see(null, 0)
    game.wait(AWAY_SECONDS - 0.2)
    expect(game.screen(name).players).toEqual(['person', 'person'])
    game.wait(0.3)
    expect(game.screen(name).players).toEqual(['computer', 'person'])
    expect(game.screen(name).options.players).toEqual(['person', 'person'])
    game.see(0, 0)
    game.wait(STEP)
    expect(game.screen(name).players).toEqual(['person', 'person'])
  })

  test('the computer keeps the place in the next round, and gives it back there too', () => {
    const game = round()
    game.see(0, null)
    game.wait(5)
    game.over(0)
    game.until('intro')
    expect(game.screen('intro').options.players).toEqual(['person', 'computer'])
    game.see(0, 0)
    game.until('round')
    expect(game.screen('round').players).toEqual(['person', 'person'])
  })

  test('one gone for good, then the other: home after the usual time', () => {
    const game = round()
    game.see(0, null)
    game.wait(10)
    game.see(null, null)
    expect(game.until('home')).toBeCloseTo(AWAY_SECONDS, 1)
  })

  test('the empty side of someone alone stays with the computer, whoever stands there', () => {
    const game = round(true, false)
    game.see(0, 0)
    game.wait(1)
    expect(game.screen('round').players).toEqual(['person', 'computer'])
  })

  test('a short gap means nothing', () => {
    const game = round()
    for (let i = 0; i < 5; i++) {
      game.see(null, null)
      game.wait(2)
      game.see(0, 0)
      game.wait(0.2)
    }
    expect(game.screen('round').players).toEqual(['person', 'person'])
  })

  test.each<Screen['name']>(['joining', 'intro', 'round', 'roundEnd', 'posing', 'strip'])('leave goes home from %s', (name) => {
    const open = { joining, intro, round, roundEnd: () => play(intro(), 0), posing, strip }[name as 'joining']
    const at = open()
    at.screen(name)
    at.choose('leave')
    at.screen('home')
  })
})

describe('photo booth and strip', () => {
  test('two poses of three seconds each, then the strip', () => {
    const game = posing()
    expect(game.screen('posing')).toMatchObject({ pose: 0, secondsLeft: POSE_SECONDS })
    game.wait(POSE_SECONDS + STEP)
    expect(game.screen('posing').pose).toBe(1)
    expect(game.until('strip')).toBeCloseTo(POSE_SECONDS, 1)
    expect(game.flow.state().source).toEqual({ mode: 'camera', players: 'all' })
  })

  test('the strip stays 25 seconds while somebody is there', () => {
    const game = strip()
    game.see(null, null, 1)
    expect(game.until('home')).toBeCloseTo(STRIP_SECONDS, 1)
  })

  test('nobody there for four seconds: home', () => {
    const game = strip()
    game.see(null, null)
    game.wait(STRIP_AWAY_SECONDS - 0.5)
    game.see(null, null, 1)
    game.wait(1)
    game.see(null, null)
    expect(game.until('home')).toBeCloseTo(STRIP_AWAY_SECONDS, 1)
  })

  test('a hand raised after five seconds starts the next game with that person', () => {
    const game = strip()
    game.see(null, null, 2)
    game.wait(4.8)
    game.see(null, 1, 1)
    game.wait(0.4)
    // Raised before the question: it has to come down first.
    expect(game.screen('strip').asks).toBe(true)
    game.see(null, 1, 1)
    game.screen('strip')
    game.see(null, 0, 1)
    game.see(null, 1, 1)
    expect(game.screen('joining').joined).toEqual([false, true])
  })
})

describe('camera problems', () => {
  test('the booth stays on home and says what is wrong', () => {
    const game = setup()
    game.camera('refused')
    game.wait(100)
    expect(game.flow.state()).toMatchObject({ screen: { name: 'home' }, camera: 'refused' })
    game.choose('playWithMouse')
    game.screen('home')
  })

  test('the problem stays on show while the source tries again', () => {
    const game = setup()
    game.camera('unplugged')
    game.camera('starting')
    expect(game.flow.state().camera).toBe('unplugged')
    game.see(null, null)
    expect(game.flow.state().camera).toBe('ready')
  })

  test.each<[Screen['name'], () => Game]>([
    ['joining', () => joining()],
    ['intro', () => intro()],
    ['round', () => round()],
    ['roundEnd', () => play(intro(), 0)],
    ['posing', () => posing()],
  ])('%s stands still, goes on when the camera is back, and gives up after ten seconds', (name, open) => {
    const game = open()
    game.screen(name)
    const before = game.flow.state().screen
    game.camera('unplugged')
    // While somebody joins, those who joined are not seen any more either.
    game.wait(NO_CAMERA_SECONDS - 1)
    expect(game.flow.state().screen).toEqual(before)
    game.see(0, name === 'joining' ? null : 0)
    game.wait(STEP)
    expect(game.name()).toBe(name)
    game.camera('stalled')
    expect(game.until('home')).toBeCloseTo(NO_CAMERA_SECONDS, 1)
  })

  test('the strip needs no camera and runs to its end', () => {
    const game = strip()
    game.camera('unplugged')
    expect(game.until('home')).toBeCloseTo(STRIP_SECONDS, 1)
  })

  test('at home the mouse is offered, and the camera takes over again when it works', () => {
    const game = noCamera()
    expect(game.flow.state()).toMatchObject({ camera: 'missing', source: { mode: 'camera', players: 'all' } })
    game.see(null, null, 1)
    game.screen('home')
    const during = intro(true, true, 'home')
    during.camera('unplugged')
    during.until('mouse')
    expect(during.flow.state().camera).toBe('unplugged')
  })
})

describe('the mouse', () => {
  test('plays a whole game without posing', () => {
    const game = mouseGame()
    expect(game.screen('intro').options).toMatchObject({ mode: 'mouse', players: ['person', 'computer'] })
    play(game, 0, 0)
    game.until('strip')
    expect(game.screen('strip').result).toMatchObject({ numbers: [1, null], winner: 0 })
    game.wait(10)
    game.screen('strip')
    game.until('home')
    expect(game.flow.state()).toMatchObject({ camera: 'off', source: { mode: 'camera', players: 'all' } })
    game.camera('missing')
    game.screen('mouse')
  })

  test('a click skips the opening, and plays again once the strip asks', () => {
    const game = mouseGame()
    game.choose('skip')
    game.screen('intro')
    game.wait(SKIP_AFTER + STEP)
    game.choose('skip')
    play(game, 1, 1)
    game.until('strip')
    game.choose('playWithMouse')
    game.screen('strip')
    game.wait(5.1)
    game.choose('playWithMouse')
    expect(game.screen('intro').match.wins).toEqual([0, 0])
  })

  test('a click does nothing in a game with the camera', () => {
    for (const game of [setup('home'), intro(true, true, 'home'), strip()]) {
      game.wait(6)
      const before = game.flow.state()
      game.choose('skip')
      game.choose('playWithMouse')
      expect(game.flow.state()).toBe(before)
    }
  })
})

describe('the longest visit', () => {
  /** Seconds from the first raised hand to home when nobody skips and the second player joins in the last moment. */
  function longest(...winners: (Side | null)[]) {
    const game = joining()
    let seconds = 0
    const until = (name: Screen['name']) => (seconds += game.until(name))
    game.wait(JOIN_SECONDS - STEP)
    seconds += JOIN_SECONDS - STEP
    game.see(0, 1)
    for (const winner of winners) {
      until('round')
      game.see(0, 0)
      game.wait(ROUND_SECONDS)
      seconds += ROUND_SECONDS
      game.over(winner)
    }
    until('strip')
    const strip = game.screen('strip').secondsLeft
    until('home')
    return { seconds, strip }
  }

  test('three rounds without a skip fit into three minutes with the whole strip', () => {
    const { seconds, strip } = longest(0, 1, 0)
    expect(seconds).toBeLessThanOrEqual(VISIT_SECONDS)
    expect(strip).toBe(STRIP_SECONDS)
  })

  test('a round played again shortens the strip, not the rounds', () => {
    const { seconds, strip } = longest(0, null, 1, 0)
    expect(seconds).toBeLessThanOrEqual(VISIT_SECONDS + STEP)
    expect(strip).toBeLessThan(STRIP_SECONDS)
    expect(longest(null, 0, null, 1, null, 0).strip).toBe(LEAST_STRIP_SECONDS)
  })
})

test('listeners hear of every change, and not of an event that changed nothing', () => {
  const game = round()
  const states: FlowState[] = []
  const stop = game.flow.subscribe(() => states.push(game.flow.state()))
  game.wait(5)
  game.see(0, 0)
  game.flow.send({ type: 'tick', seconds: NaN })
  expect(states).toHaveLength(0)
  game.over(0)
  expect(states).toHaveLength(1)
  stop()
  game.wait(1)
  expect(states).toHaveLength(1)
})
