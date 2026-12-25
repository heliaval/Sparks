/** How many characters change from picture to picture while somebody stands still, through the app's own outline finder. No browser needed. */
import { expect, test } from 'vitest'
import { GRID, type Point } from '../../src/contracts.ts'
import { Between } from '../../src/render/between.ts'
import { createCells } from '../../src/render/cells.ts'
import { FigureArt, personShape } from '../../src/render/figure.ts'
import { BODY } from '../../src/render/look.ts'
import { Players } from '../../src/vision/players.ts'
import { Camera } from '../../tools/feel/people.mts'
import type { Arm } from '../../src/render/bodies.ts'
import { CastCamera, THROW } from './cast.mts'

const PICTURES = 120

/** An arm that the camera does not find: it hides in the body. */
const LOST: Arm = [[-60, 140], [-60, 170]]

/** Share of a figure's characters that change per picture. `memory` false draws every picture as if it were the first. From picture 60 on an arm is lost for `lost` pictures. */
function changing(shake: number, memory = true, lost = 0): { mean: number; worst: number } {
  const camera = new CastCamera()
  const cells = createCells(BODY)
  let art = new FigureArt(BODY, 0)
  let before = new Uint8Array(cells.glyph.length)
  const shares: number[] = []
  for (let k = 0; k < PICTURES; k++) {
    const frame = camera.see([{ x: 396, y: 244, s: 1.1, arms: k >= 60 && k < 60 + lost ? [LOST, THROW[1]] : THROW }], 2, shake)
    const person = frame.people[0]
    if (!person) continue
    if (!memory) art = new FigureArt(BODY, 0)
    art.update(personShape(person))
    cells.glyph.fill(0)
    art.paint(cells, 0)
    const all = cells.glyph.reduce((sum, glyph) => sum + Number(glyph > 0), 0)
    // The first second is somebody arriving.
    if (k > 30) shares.push(cells.glyph.reduce((sum, glyph, i) => sum + Number(glyph !== before[i]), 0) / all)
    before = cells.glyph.slice()
  }
  return { mean: shares.reduce((sum, v) => sum + v, 0) / shares.length, worst: Math.max(...shares) }
}

test.each([1, 2, 4])('a person standing still hardly changes when the camera edge trembles by %i px', (shake) => {
  const [kept, fresh] = [changing(shake, true), changing(shake, false)]
  const percent = (v: number) => `${(v * 100).toFixed(2)}%`
  process.stdout.write(JSON.stringify({ shake, mean: percent(kept.mean), worst: percent(kept.worst), withoutMemory: percent(fresh.mean) }) + '\n')
  expect(kept.mean).toBeLessThan(0.01)
  expect(kept.mean).toBeLessThan(fresh.mean / 3)
})

test.each([[8, 0.02], [12, 0.05]])('and is almost frozen at %i px', (shake, most) => {
  const { mean, worst } = changing(shake)
  process.stdout.write(JSON.stringify({ shake, mean: `${(mean * 100).toFixed(2)}%`, worst: `${(worst * 100).toFixed(2)}%` }) + '\n')
  expect(mean).toBeLessThan(most)
})

test.each([1, 2, 3])('an arm that the camera loses for %i pictures does not blink', (lost) => {
  const { worst } = changing(2, true, lost)
  process.stdout.write(JSON.stringify({ lost, worst: `${(worst * 100).toFixed(2)}%` }) + '\n')
  expect(worst).toBeLessThan(0.03)
})

test.each([1, 2, 3])('nor when it loses it for %i pictures while the edge trembles by 12 px', (lost) => {
  const [without, { worst }] = [changing(12), changing(12, true, lost)]
  process.stdout.write(JSON.stringify({ shake: 12, lost, worst: `${(worst * 100).toFixed(2)}%`, withoutLoss: `${(without.worst * 100).toFixed(2)}%` }) + '\n')
  expect(worst).toBeLessThan(without.worst + 0.02)
})

/** The same on the screen: 60 pictures a second with the step between two of the camera, drawn only when the shape is another one. One arm is out, at the booth. */
function onScreen(shake: number, between: Between | null): number {
  const camera = new Camera('booth', 5)
  Object.assign(camera, { setup: { ...camera.setup, shake: [shake, shake], holes: 0 } })
  const players = new Players()
  const masks: [Uint8Array, Uint8Array] = [new Uint8Array(GRID.length), new Uint8Array(GRID.length)]
  const { x, neck } = camera.setup
  const pose = { lean: { x: 0, y: 0 }, hands: [{ x: x - 105, y: neck + 170 }, { x: x + 205, y: neck + 10 }] as [Point, Point] }
  const cells = createCells(BODY)
  const art = new FigureArt(BODY, 0)
  let [before, drawn, sum, all] = [new Uint8Array(cells.glyph.length), NaN, 0, 1]
  for (let k = 0; k < 2 * PICTURES; k++) {
    players.update(camera.take(k / 30, 1 / 30, pose), 1 / 30, 'all', masks)
    const person = players.people[0]
    if (!person) continue
    for (let picture = 0; picture < 2; picture++) {
      const { shape, time } = between?.see(person, personShape(person), k) ?? { shape: personShape(person), time: k }
      if (time !== drawn) art.update(shape)
      drawn = time
      cells.glyph.fill(0)
      art.paint(cells, 0)
      all = cells.glyph.reduce((count, glyph) => count + Number(glyph > 0), 0)
      if (k > 60) sum += cells.glyph.reduce((count, glyph, i) => count + Number(glyph !== before[i]), 0)
      before = cells.glyph.slice()
    }
  }
  return sum / all / ((2 * PICTURES - 61) / 30)
}
test('the step between camera pictures does not make somebody who stands still shimmer more', () => {
  const [without, withIt] = [onScreen(12, null), onScreen(12, new Between())]
  process.stdout.write(JSON.stringify({ shake: 12, aSecond: withIt.toFixed(2), atThePaceOfTheCamera: without.toFixed(2) }) + '\n')
  expect(withIt).toBeLessThan(without * 1.15 + 0.02)
})
