/** How many characters change from picture to picture while somebody stands still, through the app's own outline finder. No browser needed. */
import { expect, test } from 'vitest'
import { createCells } from '../../src/render/cells.ts'
import { FigureArt, personShape } from '../../src/render/figure.ts'
import { BODY } from '../../src/render/look.ts'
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
