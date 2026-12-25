/** Repeatable random numbers. The same seed always gives the same row of numbers. */
export interface Rng {
  /** The next number, 0 or more and below 1, like `Math.random`. */
  (): number
  /** The next number from a bell curve around 0 with a spread of 1. */
  gauss(): number
}

/** Takes any whole number from 0 to 2 ** 32 - 1. This is mulberry32, the same row of numbers as in the prototype. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
  return Object.assign(next, { gauss })
}
