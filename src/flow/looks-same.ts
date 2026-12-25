import type { FlowState, Screen } from '../contracts'

/** The screens whose tab shows the seconds. Everywhere else a countdown is not seen, or the canvas draws it. */
const COUNTING: readonly Screen['name'][] = ['joining', 'posing']

const same = (a: unknown, b: unknown): boolean =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => same(value, b[i])))

function sameFields<T extends object>(a: T, b: T, except: string): boolean {
  const keys = Object.keys(a) as (keyof T & string)[]
  return keys.length === Object.keys(b).length && keys.every((key) => key === except || same(a[key], b[key]))
}

const secondsOf = (screen: Screen) => (COUNTING.includes(screen.name) && 'secondsLeft' in screen ? Math.ceil(screen.secondsLeft) : null)

/**
 * Whether two states look the same on every screen. A countdown makes a new state for each picture,
 * and React only has to hear of it when a second that is shown changes. Anything it does not know counts as different.
 */
export const looksSame = (a: FlowState, b: FlowState): boolean =>
  a === b || (sameFields(a, b, 'screen') && (a.screen === b.screen || (sameFields(a.screen, b.screen, 'secondsLeft') && secondsOf(a.screen) === secondsOf(b.screen))))
