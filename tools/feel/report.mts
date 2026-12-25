/** Runs the bench and prints its tables. */
import { follow, type Follow } from './follow.mts'
import { play, type Play } from './play.mts'

const row = (name: string, cells: readonly string[]) => console.log(name.padEnd(62) + cells.map((cell) => cell.padStart(14)).join(''))
/** The mean of every number over several runs. */
function mean<T extends object>(runs: readonly T[]): T {
  return Object.fromEntries(Object.keys(runs[0]!).map((key) => {
    const list = runs.map((run) => (run as Record<string, number>)[key]!).filter(Number.isFinite)
    return [key, list.reduce((a, b) => a + b, 0) / list.length]
  })) as T
}

const FOLLOW: Record<keyof Follow, [string, number]> = {
  size: ['size of the figure for the body in the picture', 2],
  handAcross: ['hand sideways, drawn for each true pixel (1 is the same)', 2],
  handUp: ['hand up, the same', 2],
  headAcross: ['head when leaning, the same', 2],
  lateSlow: ['line behind the picture, slow hand, ms', 0],
  lateFast: ['line behind the picture, fast hand, ms', 0],
  ballLate: ['ball in the hand behind the picture, slow, ms', 0],
  own: ['movement from the framing alone, share of the true one', 3],
  ownStill: ['the same while nobody moves, px a second', 1],
  trembles: ['drawn hand while nobody moves, px a second', 1],
  uneven: ['unevenness of slow steps', 2],
}

const PLAY: Record<keyof Play, [string, number]> = {
  missedSwings: ['swings through a spark that did nothing, share', 2],
  missedSlow: ['slow sweeps through a spark that did nothing, share', 2],
  rightWay: ['sparks that go the way of the swing, share', 2],
  twice: ['sparks hit again within 0.3 s, share of swings', 2],
  caught: ['sparks caught by a hand held under them, share', 2],
  slowest: ['speed after a swing, slowest tenth, px a second', 0],
  fastest: ['fastest tenth', 0],
  noCause: ['changes with no body near, a minute', 1],
  crossing: ['jumps to the speed of a throw at the middle, a minute', 1],
  jumps: ['pictures in which a spark goes further than its speed, a minute', 1],
  flung: ['sparks pushed faster by somebody who holds still, a minute', 1],
  jitter: ['sparks that turn back and forth, a minute', 1],
  stuck: ['seconds inside a body, a minute', 2],
  swallowed: ['sparks that vanish in a body, a minute', 1],
  holes: ['seconds without a figure, a minute', 2],
  uneven: ['unevenness of the hand on the screen in a swing', 2],
  stands: ['pictures of the screen in which it stands still, share', 2],
  late: ['hand to screen, ms', 0],
}

export function report(what: readonly string[], seeds: number, clean: boolean): void {
  const each = <T extends object>(run: (seed: number) => T) => mean(Array.from({ length: seeds }, (_, k) => run(k + 1)))
  if (what.includes('follow')) {
    const columns = (['laptop', 'booth'] as const).flatMap((place) => [true, false].map((home) => ({ name: `${place} ${home ? 'home' : 'round'}`, data: each((seed) => follow(place, home, seed, clean)) })))
    row('Same movement', columns.map(({ name }) => name))
    for (const [key, [text, digits]] of Object.entries(FOLLOW) as [keyof Follow, [string, number]][]) row(text, columns.map(({ data }) => data[key].toFixed(digits)))
  }
  if (what.includes('play')) {
    const columns = (['laptop', 'booth'] as const).map((place) => ({ name: place, data: play(place, seeds, clean) }))
    row('Play', columns.map(({ name }) => name))
    for (const [key, [text, digits]] of Object.entries(PLAY) as [keyof Play, [string, number]][]) row(text, columns.map(({ data }) => data[key].toFixed(digits)))
  }
}
