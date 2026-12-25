import { describe, expect, it } from 'vitest'
import type { Person, Side } from '../contracts'
import { Depth, SteadyHead } from './steady'

const person = (id: number, size: number, side: Side | null = null) => ({ id, size, side }) as Person

describe('depth', () => {
  const ids = (depth: Depth, ...sizes: number[]) => depth.sort(sizes.map((size, id) => person(id, size))).map(({ id }) => id)

  it('puts the nearer one in front, whoever comes first', () => {
    expect(ids(new Depth(), 1.7, 0.8, 1.2)).toEqual([1, 2, 0])
    expect(new Depth().sides([person(1, 0.8, 1), person(2, 1.7, 0)])).toEqual([1, 0])
    expect(new Depth().sides([person(1, 0.8, 0), person(2, 1.7, 1)])).toEqual([0, 1])
  })

  it('keeps two people at the same distance in order, until one clearly comes nearer', () => {
    const depth = new Depth()
    ids(depth, 1, 1.01)
    for (let k = 0; k < 20; k++) expect(ids(depth, 1 + 0.04 * Math.sin(k), 1 - 0.04 * Math.sin(k))).toEqual([0, 1])
    expect(ids(depth, 1.2, 1)).toEqual([1, 0])
  })

  it('keeps the computer behind a player', () => {
    expect(new Depth().sides([person(1, 1, 0)])).toEqual([1, 0])
    expect(new Depth().sides([person(1, 1, 1)])).toEqual([0, 1])
  })
})

describe('the head in the booth', () => {
  const see = (steady: SteadyHead, r: number, seconds: number, y = 244) => {
    let last = steady.see({ x: 900, y, r, confidence: 1 }, 1 / 60)
    for (let t = 1 / 60; t < seconds; t += 1 / 60) last = steady.see({ x: 900, y, r, confidence: 1 }, 1 / 60)
    return last
  }

  it('keeps its size and place while hands make it look larger, and still moves along', () => {
    const steady = new SteadyHead()
    see(steady, 56, 1)
    expect(see(steady, 94, 3, 290)).toMatchObject({ r: 56, y: 244 })
    expect(see(steady, 94, 0.1, 300)).toMatchObject({ r: 56, y: 254 })
    expect(see(steady, 57, 0.1)).toMatchObject({ r: 57, y: 244 })
  })

  it('follows somebody who comes nearer, and believes a size that stays', () => {
    const steady = new SteadyHead()
    for (let r = 40; r <= 80; r++) expect(see(steady, r, 1 / 60).r).toBe(r)
    expect(see(steady, 120, 5.2).r).toBe(120)
    expect(see(steady, 60, 0.6).r).toBe(60)
  })
})
