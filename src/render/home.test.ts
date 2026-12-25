import { describe, expect, it } from 'vitest'
import type { Person, Side } from '../contracts'
import { Crowd, Home } from './home'

const person = (id: number, x: number, more: Partial<Person> = {}): Person => ({
  id,
  side: null,
  size: 1,
  outline: new Float32Array(384),
  gaps: [],
  head: { x, y: 260, r: 46, confidence: 1 },
  shoulders: [{ x, y: 0, confidence: 0 }, { x, y: 0, confidence: 0 }],
  hands: [{ x, y: 0, confidence: 0 }, { x, y: 0, confidence: 0 }],
  raise: 0,
  raising: null,
  ...more,
})
const shades = (crowd: Crowd, people: Person[]) => Object.fromEntries(crowd.stand(people).map((one) => [one.person.id, [one.side, one.shade]]))

describe('the crowd', () => {
  it('makes the first two next in line and everybody else dark, colored by side', () => {
    expect(shades(new Crowd(), [person(3, 100), person(1, 400), person(4, 1100), person(2, 900)])).toEqual({ 1: [0, 1], 2: [1, 1], 3: [0, 2], 4: [1, 2] })
  })

  it('lets a raised hand win over who came first, and one of the first two steps back', () => {
    const people = [person(3, 100), person(1, 400), person(4, 1100, { raise: 0.4 }), person(2, 900)]
    expect(shades(new Crowd(), people)).toEqual({ 1: [0, 1], 2: [1, 2], 3: [0, 2], 4: [1, 0] })
    people[0] = person(3, 100, { side: 0 as Side })
    expect(shades(new Crowd(), people)).toEqual({ 1: [0, 2], 2: [1, 2], 3: [0, 0], 4: [1, 0] })
  })

  it('does not flicker at the middle', () => {
    const crowd = new Crowd()
    const side = (x: number) => crowd.stand([person(1, x)])[0]!.side
    expect([620, 650, 635, 670, 690, 650, 610, 590].map(side)).toEqual([0, 0, 0, 0, 1, 1, 1, 0])
  })
})

describe('home', () => {
  const run = (home: Home, people: Person[], seconds: number, still = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) home.step(people, 1 / 60, still)
    return home
  }

  it('keeps the eye open for somebody far away and looks at them', () => {
    const home = run(new Home(), [person(1, 200, { size: 0.2 })], 2)
    expect(home.phase).toBe('eye')
    expect(home.gaze.x).toBeLessThan(-0.6)
    expect(home.gaze.focus).toBeGreaterThan(0.9)
  })

  it('blinks, loads, and then visits everybody from left to right', () => {
    const people = [person(1, 900), person(2, 300)]
    const home = new Home()
    expect(run(home, people, 0.5).step(people, 0, false)).toBe('eye')
    expect(run(home, people, 0.6).step(people, 0, false)).toBe('loading')
    expect(home.light()).toBeNull()
    run(home, people, 0.7)
    expect(home.light()!.x).toBeCloseTo(300, -2)
    expect([home.found(2), home.found(1)]).toEqual([true, false])
    run(home, people, 0.45)
    expect([home.found(2), home.found(1)]).toEqual([true, true])
    expect(run(home, people, 0.6).phase).toBe('ready')
  })

  it('lights head and chest as in the approved layout, near and far', () => {
    // Heads as the camera finds them for the four people of design/layout, and the stops drawn there: x, y, radius.
    for (const [x, y, r, stop] of [[124, 367, 31.7, [124, 500, 150]], [430, 259, 64, [430, 370, 215]], [857, 275, 57.2, [858, 390, 205]], [1164, 381, 30.1, [1164, 505, 145]]] as const) {
      const home = new Home()
      const one = person(1, x, { head: { x, y, r, confidence: 1 } })
      const light = run(home, [one], 0.2 + 1.45 + 0.22).light()!
      expect(Math.abs(light.y - stop[1])).toBeLessThan(15)
      expect(Math.abs(light.r - stop[2])).toBeLessThan(5)
    }
  })

  it('shows somebody who comes later at once, and ends the light when a hand is up', () => {
    const people = [person(1, 300), person(2, 900)]
    const home = run(new Home(), people, 1.8)
    people.push(person(5, 700))
    home.step(people, 1 / 60, false)
    expect(home.found(5)).toBe(true)
    people[0] = person(1, 300, { side: 0 })
    expect(home.step(people, 1 / 60, false)).toBe('ready')
  })

  it('returns to the eye when everybody has left, not when somebody is lost for a moment', () => {
    const home = run(new Home(), [person(1, 300)], 4)
    expect(run(home, [], 1).phase).toBe('ready')
    expect(run(home, [], 1).phase).toBe('eye')
  })

  it('remembers nobody after the light', () => {
    const home = new Home()
    for (let id = 0; id < 5; id++) {
      for (let t = 0; t < 4; t += 1 / 30) {
        home.step([person(id, 300)], 1 / 30, false)
        home.light()
      }
      run(home, [], 2)
    }
    expect((home as unknown as { stops: Map<number, unknown> }).stops.size).toBe(0)
  })

  it('skips all of it with reduced motion', () => {
    expect(run(new Home(), [person(1, 300)], 0.02, true).phase).toBe('ready')
  })

  it('needs at most two seconds of light for many people', () => {
    const many = Array.from({ length: 12 }, (_, i) => person(i, 60 + i * 100))
    expect(run(new Home(), many, 0.2 + 1.45 + 2 + 0.1).phase).toBe('ready')
  })
})
