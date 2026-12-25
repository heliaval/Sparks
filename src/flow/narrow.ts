/** Bodies for the rules, whose world is narrower than a wide window: each body where it is drawn. See docs/framing.md. */
import { GRID, SIDES, STAGE, type Mask, type Outline, type PerSide, type VisionFrame } from '../contracts'
import { drawnAt, ruleAt } from '../wide'

const { width: W, height: H, cell: CELL, length: N } = GRID
const INSIDE = 255

/** Where the line crosses each row, from the left, for what reaches past the sides of a mask. */
function fillPast(outline: Outline, column: (x: number) => number, to: Mask, own: (x: number) => boolean): void {
  const cuts: number[] = []
  for (let row = 0; row < H; row++) {
    const y = (row + 0.5) * CELL
    cuts.length = 0
    for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
      const [ay, by] = [outline[j + 1]!, outline[i + 1]!]
      if (ay > y !== by > y) cuts.push(outline[j]! + ((y - ay) / (by - ay)) * (outline[i]! - outline[j]!))
    }
    cuts.sort((a, b) => a - b)
    for (let k = 0; k + 1 < cuts.length; k += 2)
      for (let x = Math.max(0, Math.ceil(column(cuts[k]!) - 0.5)); x < Math.min(W, column(cuts[k + 1]!) - 0.5); x++) if (own(x)) to[row * W + x] = INSIDE
  }
}

/** A hand can be drawn a little past the side of its mask. `outline` fills that in. */
export function narrowMask(from: Mask, to: Mask, anchor: number, stretch: number, outline: Outline | null): void {
  const moved = anchor * (stretch - 1)
  const source = (x: number) => (drawnAt((x + 0.5) * CELL, stretch) - moved) / CELL - 0.5
  for (let x = 0; x < W; x++) {
    const at = source(x)
    if (at < -0.5 || at > W - 0.5) {
      for (let i = x; i < N; i += W) to[i] = 0
      continue
    }
    const left = Math.min(W - 2, Math.max(0, Math.floor(at)))
    const part = Math.min(1, Math.max(0, at - left))
    for (let row = 0; row < N; row += W) to[row + x] = from[row + left]! * (1 - part) + from[row + left + 1]! * part
  }
  if (!outline) return
  let past = false
  for (let i = 0; i < outline.length && !past; i += 2) past = outline[i]! < 0 || outline[i]! > STAGE.width
  if (past) fillPast(outline, (x) => ruleAt(x + moved, stretch) / CELL, to, (x) => source(x) < 0 || source(x) > W - 1)
}

/** Gives the frame that the rules see. It is worked out once per picture, and is the frame itself at 16:9. */
export function createNarrow(): (frame: VisionFrame, anchors: Readonly<PerSide<number>>, stretch: number) => VisionFrame {
  const masks: PerSide<Mask> = [new Uint8Array(N), new Uint8Array(N)]
  let made: { frame: VisionFrame; stretch: number; narrow: VisionFrame } | null = null
  return (frame, anchors, stretch) => {
    if (stretch === 1) return frame
    if (made?.frame === frame && made.stretch === stretch) return made.narrow
    for (const side of SIDES) {
      if (frame.present[side]) narrowMask(frame.masks[side], masks[side], anchors[side], stretch, frame.people.find((person) => person.side === side)?.outline ?? null)
      else masks[side].fill(0)
    }
    const people = frame.people.map((person) => {
      if (person.side === null) return person
      const { x, y, r, confidence } = person.head
      const at = x + anchors[person.side] * (stretch - 1)
      const narrow = (ruleAt(at + r, stretch) - ruleAt(at - r, stretch)) / 2
      // The top of the head stays where it is
      return { ...person, head: { x: ruleAt(at, stretch), y: y - r + narrow, r: narrow, confidence } }
    })
    // The mouse is measured across the wide stage
    const hand = frame.hand && { x: ruleAt(frame.hand.x * stretch, stretch), y: frame.hand.y }
    const narrow = { ...frame, masks, people, hand }
    made = { frame, stretch, narrow }
    return narrow
  }
}
