/** The left player from a mouse, a finger or a pen. The rules draw the body that follows the hand. */
import { STAGE, type Point, type VisionSource } from '../contracts'
import { createFeed } from './feed'

/** Where the hand waits until the pointer moves. */
const REST: Point = { x: 420, y: 450 }
const clamp = (v: number, high: number) => Math.min(high, Math.max(0, v))

export function createMouseSource(stage: HTMLElement): VisionSource {
  const feed = createFeed()
  let hand = REST
  let started = false
  let touchAction = ''
  const show = () => feed.show({ ...feed.latest(), time: performance.now(), status: 'ready', room: 'learned', present: [true, false], hand })
  const move = (event: PointerEvent) => {
    // A second finger does not pull the hand away
    if (!event.isPrimary) return
    const box = stage.getBoundingClientRect()
    if (!box.width || !box.height) return
    hand = { x: clamp(((event.clientX - box.left) / box.width) * STAGE.width, STAGE.width), y: clamp(((event.clientY - box.top) / box.height) * STAGE.height, STAGE.height) }
    show()
  }
  return {
    ...feed.source,
    async start() {
      if (started) return
      started = true
      hand = REST
      // A finger moves the hand, not the page
      touchAction = stage.style.touchAction
      stage.style.touchAction = 'none'
      // On the window, so the hand keeps following beside the stage
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerdown', move)
      show()
    },
    stop() {
      if (!started) return
      started = false
      stage.style.touchAction = touchAction
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      feed.clear({ time: performance.now(), status: 'off' })
    },
    learnRoom: () => Promise.resolve('learned'),
  }
}
