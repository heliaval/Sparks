/** For finding out why a raised hand does nothing on some computer: with `?why` in the address Home says in plain text what is seen. Nothing is stored or sent. */
import { parseRoute } from '../router'

export const asksWhy = () => new URLSearchParams(location.search).has('why')

/** Text in the corner, over everything. */
export function createWhy() {
  const corner = document.createElement('pre')
  corner.dataset.why = ''
  corner.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;margin:0;padding:6px 8px;font:12px/1.4 monospace;color:#fff;background:#000;pointer-events:none;white-space:pre-wrap'
  /** When the pictures of the last two seconds were taken and looked at, in milliseconds. */
  const taken: number[] = []
  const looked: number[] = []
  const rate = (times: number[]) => {
    const now = performance.now()
    while (times.length && now - times[0]! > 2000) times.shift()
    return Math.round(times.length / 2)
  }
  return {
    taken: () => void taken.push(performance.now()),
    show(lines: readonly string[]) {
      looked.push(performance.now())
      if (parseRoute(location.hash).name !== 'home') return corner.remove()
      corner.textContent = [`camera: ${rate(taken)} pictures a second, ${rate(looked)} looked at`, ...lines].join('\n')
      if (!corner.isConnected) document.body.append(corner)
    },
    remove: () => corner.remove(),
  }
}
