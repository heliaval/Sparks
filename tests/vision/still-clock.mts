/** Replaces the clock of a worker, so nothing in it depends on how fast this computer is. Every look at it is `step` milliseconds later. The model needs a new time for every picture. */
const step = Number(new URL(location.href).searchParams.get('step'))
let time = 0
performance.now = () => (time += step)
export {}
