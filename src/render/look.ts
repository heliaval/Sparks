/** Colors, characters and sizes of the approved layout (design/layout/gen2.mts and body.mts). */
import type { PerSide } from '../contracts'

export const WHITE = '#ffffff'
export const BLUE = '#8078ff'
/** Text and numbers on solid white. */
export const INK = '#0a0a0a'

/** How much a person stands out: selected, next in line, everyone else. */
export type Shade = 0 | 1 | 2
/** One flat color per side and shade: white for the left, blue for the right. */
export const SHADES: PerSide<readonly [string, string, string]> = [
  [WHITE, '#bdbdbd', '#595959'],
  [BLUE, '#5f58c4', '#403b8a'],
]
/** Colors a cell can have. A person's is `side * 3 + shade`, then the dust in the light and the lighter blue of the small strip. */
export const PALETTE: readonly string[] = [...SHADES[0], ...SHADES[1], '#6e6e6e', '#a7a1ff']
export const DUST = 6
export const STRIP_BLUE = 7

/** Characters from dark to light, so the players also differ without color. */
export const TONES: PerSide<string> = [" `'.-~ri*1IZUO08MB", " `'.-~:^+=<7?%5$&#"]
/** Where the light comes from: each player is lit from the outside. */
export const LIGHTS: PerSide<readonly [number, number, number]> = ([-1, 1] as const).map((way) => {
  const length = Math.hypot(0.34, 0.36, 0.87)
  return [(way * 0.34) / length, -0.36 / length, 0.87 / length] as const
}) as unknown as PerSide<readonly [number, number, number]>

/** One size of characters, in stage pixels. `base` is the line the letters stand on. */
export interface CellSize {
  width: number
  height: number
  font: string
  base: number
}
const size = (width: number, height: number): CellSize => ({
  width,
  height,
  font: `600 ${width * 2}px "Inconsolata Cells", "Inconsolata Variable", monospace`,
  // As the browser sets a line of this height: the letters reach 0.859 above and 0.19 below their line.
  base: (height - 1.049 * width * 2) / 2 + 0.859 * width * 2,
})
/** People and the eye. */
export const BODY = size(6, 10)
/** The photo booth. */
export const FINE = size(5, 8)
/** The demos before a round. */
export const TINY = size(4, 7)

export const sans = (px: number, weight = 700) => `${weight} ${px}px Satoshi, sans-serif`

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const smooth = (value: number) => {
  const p = clamp(value)
  return p * p * (3 - 2 * p)
}
/** Share of the way to go in `seconds` when a third is left after `slow` seconds. */
export const toward = (seconds: number, slow: number) => 1 - Math.exp(-seconds / slow)
