/** How many characters change from picture to picture while somebody stands still, through the app's own outline finder. No browser needed. */
import { expect, test } from 'vitest'
import { createCells } from '../../src/render/cells.ts'
import { FigureArt, personShape } from '../../src/render/figure.ts'
import { BODY } from '../../src/render/look.ts'
import { CastCamera, THROW } from './cast.mts'

const PICTURES = 120

/** Share of a figure's characters that change per picture. `memory` false draws every picture as if it were the first. */
function changing(shake: number, memory: boolean): { mean: number; worst: number } {
  const camera = new CastCamera()
  const cells = createCells(BODY)
  let art = new FigureArt(BODY, 0)
  let before = new Uint8Array(cells.glyph.length)
  const shares: number[] = []
  for (let k = 0; k < PICTURES; k++) {
    const frame = camera.see([{ x: 396, y: 244, s: 1.1, arms: THROW }], 2, shake)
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
