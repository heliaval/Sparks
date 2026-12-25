import { expect, test } from 'vitest'
import { choose, measure, type Spot } from './expression'

/** A face of a few points: eyes 100 apart, each 34 wide. */
interface Drawn {
  left?: number
  right?: number
  wide?: number
  open?: number
  lift?: number
  nose?: number
}
function face({ left = 0.24, right = 0.24, wide = 0.55, open = 0.03, lift = 0, nose = 0.5 }: Drawn = {}): Spot[] {
  const points: Spot[] = Array.from({ length: 468 }, () => ({ x: 0, y: 0 }))
  const put = (n: number, x: number, y: number) => (points[n] = { x, y })
  for (const [n, x] of [[33, 0], [133, 34], [362, 66], [263, 100]] as const) put(n, x, 0)
  for (const [lids, x, share] of [[[[159, 145], [158, 153], [160, 144]], 17, left], [[[386, 374], [385, 380], [387, 373]], 83, right]] as const)
    for (const [up, low] of lids) {
      put(up, x, -17 * share)
      put(low, x, 17 * share)
    }
  put(1, nose * 100, 35)
  put(13, 50, 70 - open * 50)
  put(14, 50, 70 + open * 50)
  put(61, 50 - wide * 50, 70 - lift * 100)
  put(291, 50 + wide * 50, 70 - lift * 100)
  return points
}
const see = (drawn: Drawn, change: (p: Spot) => Spot = (p) => p) => choose(measure(face(drawn).map(change)))

test.each([
  ['straight', {}],
  ['straight', { left: 0.05, right: 0.05 }],
  ['smile', { wide: 0.72 }],
  ['smile', { wide: 0.6, lift: 0.06 }],
  ['laugh', { wide: 0.72, open: 0.25 }],
  ['laugh', { wide: 0.72, open: 0.25, left: 0.04, right: 0.04 }],
  ['surprise', { wide: 0.45, open: 0.3, left: 0.35, right: 0.35 }],
  ['surprise', { wide: 0.41, open: 0.3, lift: 0.05 }],
  ['wink', { left: 0.06 }],
  ['wink', { right: 0.06, wide: 0.7 }],
] as [string, Drawn][])('%s: %o', (name, drawn) => {
  expect(see(drawn)).toBe(name)
})
test.each([
  ['a mouth between two shapes', { wide: 0.63, open: 0.25 }],
  ['a mouth just opening', { open: 0.11 }],
  ['a face turned away', { nose: 0.15 }],
] as [string, Drawn][])('unsure: %s', (_, drawn) => {
  expect(see(drawn)).toBeNull()
})
test('one eye a little smaller than the other is no wink', () => {
  expect(see({ left: 0.15, right: 0.24 })).toBe('straight')
})
test('a tilted head and another distance change nothing', () => {
  const turn = (p: Spot) => ({ x: 300 + (p.x * Math.cos(0.4) - p.y * Math.sin(0.4)) * 0.6, y: 90 + (p.x * Math.sin(0.4) + p.y * Math.cos(0.4)) * 0.6 })
  for (const drawn of [{}, { wide: 0.72 }, { wide: 0.45, open: 0.3 }, { left: 0.05 }]) expect(see(drawn, turn)).toBe(see(drawn))
})
test('a face too small to tell is unsure', () => {
  expect(see({ wide: 0.72 }, (p) => ({ x: p.x * 0.3, y: p.y * 0.3 }))).toBeNull()
})
