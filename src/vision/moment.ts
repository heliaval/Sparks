/**
 * When a picture was taken, on the page's clock. The camera counts from a start of its own, evenly. Pictures reach the page unevenly, when it has time for them,
 * and the speed of an edge comes from the time between two of them. So the camera's count is used, placed by the picture that arrived soonest.
 */

/** Milliseconds by which a clock that runs slow is followed with each picture. */
const FOLLOW = 0.02
/** A picture this much later than the soonest one means that the clock jumped, as after sleep. */
const JUMP = 500

/** Returns a function that takes the camera's count in microseconds and the page's time in milliseconds. */
export function createMoments(): (counted: number, arrived: number) => number {
  let start = Infinity
  let last = -Infinity
  return (counted, arrived) => {
    const now = arrived - counted / 1000
    start = now - start > JUMP ? now : Math.min(now, start + FOLLOW)
    // A smaller jump: the count went back, or one picture was ahead of it
    if (counted / 1000 + start <= last) start = now
    last = counted / 1000 + start
    return last
  }
}
