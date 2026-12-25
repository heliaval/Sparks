/** From what the camera sees to what is drawn and what the rules feel. See docs/framing.md. */
import { GAP_POINTS, GRID, OUTLINE_POINTS, SIDES, type Landmark, type Mask, type Outline, type PerSide, type Person, type VisionFrame } from '../contracts'
import { Anchors } from '../wide'
import { PairFraming } from './framing'
import { createNarrow } from './narrow'

const { width: W, height: H, cell: CELL, length: N } = GRID

export interface Seen {
  /** What is drawn: players of a round for two in their framing, everybody else as they come. */
  shown: VisionFrame
  /** The same bodies in the world of the rules, which is narrower than a wide window. */
  rules: VisionFrame
  /** Where each player is spread from in a wide window. */
  anchors: Readonly<PerSide<number>>
}

/** Writes a mask as a framing shows it. */
export function frameMask(from: Mask, to: Mask, framing: PairFraming): void {
  for (let y = 0, i = 0; y < H; y++) {
    const v = framing.above((y + 0.5) * CELL) / CELL - 0.5
    // Above the picture there is nothing, and below it a body goes on
    if (v < -0.5) {
      to.fill(0, i, (i += W))
      continue
    }
    const row = Math.min(H - 2, Math.max(0, Math.floor(v)))
    const down = Math.min(1, Math.max(0, v - row))
    for (let x = 0; x < W; x++, i++) {
      const u = framing.from((x + 0.5) * CELL) / CELL - 0.5
      if (u < -0.5 || u > W - 0.5) {
        to[i] = 0
        continue
      }
      const column = Math.min(W - 2, Math.max(0, Math.floor(u)))
      const across = Math.min(1, Math.max(0, u - column))
      const j = row * W + column
      to[i] = (from[j]! * (1 - across) + from[j + 1]! * across) * (1 - down) + (from[j + W]! * (1 - across) + from[j + W + 1]! * across) * down
    }
  }
}

/** Buffers for the lines of one framed player. */
interface Lines {
  outline: Outline
  gaps: PerSide<Outline>
}

function framePerson(person: Person, framing: PairFraming, lines: Lines): Person {
  const line = (source: Outline, target: Outline) => {
    for (let i = 0; i < source.length; i += 2) {
      target[i] = framing.across(source[i]!)
      target[i + 1] = framing.down(source[i + 1]!)
    }
    return target
  }
  const place = ({ x, y, confidence }: Landmark): Landmark => ({ x: framing.across(x), y: framing.down(y), confidence })
  const r = person.head.r * framing.scale
  return {
    ...person,
    size: person.size * framing.scale,
    outline: line(person.outline, lines.outline),
    gaps: person.gaps.map((gap, k) => line(gap, lines.gaps[k]!)),
    head: { ...place(person.head), r },
    shoulders: person.shoulders.map(place) as PerSide<Landmark>,
    hands: person.hands.map(place) as PerSide<Landmark>,
  }
}

export class StageView {
  private anchors = new Anchors()
  private readonly framings: PerSide<PairFraming | null> = [null, null]
  /** Who had each framing last. */
  private readonly ids: PerSide<number | null> = [null, null]
  private readonly masks: PerSide<Mask> = [new Uint8Array(N), new Uint8Array(N)]
  private readonly lines = SIDES.map((): Lines => ({ outline: new Float32Array(OUTLINE_POINTS * 2), gaps: [new Float32Array(GAP_POINTS * 2), new Float32Array(GAP_POINTS * 2)] })) as PerSide<Lines>
  private readonly narrow = createNarrow()
  private last: { frame: VisionFrame; shown: VisionFrame } | null = null

  /** Before the first round of a game: both players are where Home showed them. */
  reset(): void {
    this.anchors = new Anchors()
    this.framings.fill(null)
    this.ids.fill(null)
    this.last = null
  }

  /** `pair` is true in a round for two people. Works something out only for a new picture. */
  see(frame: VisionFrame, pair: boolean, stretch: number): Seen {
    if (this.last?.frame !== frame) {
      const seconds = this.last ? Math.min(0.25, Math.max(0, (frame.time - this.last.frame.time) / 1000)) : 0
      const shown = pair ? this.frame(frame, seconds) : frame
      this.anchors.see(shown.people, seconds)
      this.last = { frame, shown }
    }
    const { shown } = this.last!
    return { shown, rules: this.narrow(shown, this.anchors.at, stretch), anchors: this.anchors.at }
  }

  private frame(frame: VisionFrame, seconds: number): VisionFrame {
    const { framings, ids, masks, lines } = this
    const players = SIDES.map((side) => frame.people.find((person) => person.side === side))
    // Two who passed each other changed sides, and each takes their framing along
    if (SIDES.some((side) => ids[side] !== null && players[side ? 0 : 1]?.id === ids[side])) {
      framings.reverse()
      ids.reverse()
      this.anchors.swap()
      for (const side of SIDES) framings[side]?.change(side)
    }
    for (const side of SIDES) {
      const player = players[side]
      if (!player) continue
      ids[side] = player.id
      ;(framings[side] ??= new PairFraming(side)).update(player.head, seconds)
    }
    if (framings.every((framing) => !framing || framing.plain)) return frame
    const shown = SIDES.map((side): Mask => {
      const framing = framings[side]
      if (!framing || framing.plain || !frame.present[side]) return frame.masks[side]
      frameMask(frame.masks[side], masks[side], framing)
      return masks[side]
    }) as PerSide<Mask>
    const people = frame.people.map((person) => {
      const framing = person.side !== null && framings[person.side]
      return framing && !framing.plain ? framePerson(person, framing, lines[person.side!]) : person
    })
    return { ...frame, masks: shown, people }
  }
}
