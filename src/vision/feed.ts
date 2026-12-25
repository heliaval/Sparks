/** Keeps the newest frame and tells the listeners. Shared by the camera, mouse and test sources. */
import { GRID, type Mask, type PerSide, type VisionFrame, type VisionSource } from '../contracts'

export const emptyMasks = (): PerSide<Mask> => [new Uint8Array(GRID.length), new Uint8Array(GRID.length)]

export function createFeed() {
  const listeners = new Set<(frame: VisionFrame) => void>()
  let frame: VisionFrame = { time: 0, status: 'off', room: 'unknown', masks: emptyMasks(), present: [false, false], people: [], hand: null }
  const show = (next: VisionFrame) => {
    frame = next
    for (const listener of [...listeners]) listener(frame)
  }
  const source: Pick<VisionSource, 'subscribe' | 'latest'> = {
    subscribe(listener) {
      // Its own function each time, so the same listener can be added twice
      const own = (next: VisionFrame) => listener(next)
      listeners.add(own)
      return () => void listeners.delete(own)
    },
    latest: () => frame,
  }
  return {
    source,
    latest: source.latest,
    show,
    /** Shows a frame without anybody in it. */
    clear(change: Pick<VisionFrame, 'time' | 'status'> & Partial<VisionFrame>) {
      for (const mask of frame.masks) mask.fill(0)
      show({ ...frame, present: [false, false], people: [], hand: null, ...change })
    },
  }
}
