/** For finding out why a raised hand does nothing on some computer: with `?why` in the address Home says in plain text what is seen. Nothing is stored or sent. */
import { parseRoute } from '../router'

export const asksWhy = () => new URLSearchParams(location.search).has('why')

/** What cameras say about themselves beyond the types of TypeScript. */
type Told = Record<string, unknown>
const SAID = ['exposureMode', 'exposureTime', 'exposureCompensation', 'brightness', 'whiteBalanceMode', 'backgroundBlur', 'faceFraming'] as const

/** The size and rate a camera runs at, and what else it says and lets a page set. */
export function describeCamera(settings: Told, can: Told): string {
  const round = (value: unknown) => (typeof value === 'number' ? String(Math.round(value * 100) / 100) : String(value))
  const range = (value: unknown) => {
    if (Array.isArray(value)) return value.join('/')
    if (value === undefined) return 'not said'
    const { min, max } = (value ?? {}) as { min?: number; max?: number }
    return max === undefined ? round(value) : `${round(min)} to ${round(max)}`
  }
  const more = SAID.filter((name) => settings[name] !== undefined || can[name] !== undefined).map((name) => `${name} ${round(settings[name])} (can ${range(can[name])})`)
  return [`${round(settings.width)} by ${round(settings.height)} at ${round(settings.frameRate)} (can ${range(can.frameRate)})`, ...more].join(', ')
}

/** The graphics chip this browser uses, as far as it says. */
function chip(): string {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl')
  const names = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = gl && names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : 'not said'
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

/** Text in the corner, over everything. */
export function createWhy() {
  const corner = document.createElement('pre')
  corner.dataset.why = ''
  corner.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;margin:0;padding:6px 8px;font:12px/1.4 monospace;color:#fff;background:#000;pointer-events:none;white-space:pre-wrap'
  /** When the pictures of the last two seconds were taken and looked at, in milliseconds. */
  const taken: number[] = []
  let camera: MediaStreamTrack | null = null
  let said = ''
  let shown = ''
  let saidAt = -Infinity
  const looked: number[] = []
  const rate = (times: number[]) => {
    const now = performance.now()
    while (times.length && now - times[0]! > 2000) times.shift()
    return Math.round(times.length / 2)
  }
  return {
    taken: () => void taken.push(performance.now()),
    opened: (track: MediaStreamTrack) => void (camera = track),
    show(lines: readonly string[], { method, took }: { method: string; took: number }) {
      looked.push(performance.now())
      if (parseRoute(location.hash).name !== 'home') return corner.remove()
      if (camera && performance.now() - saidAt > 1000) {
        saidAt = performance.now()
        said = `camera: ${describeCamera(camera.getSettings() as Told, (camera.getCapabilities?.() ?? {}) as Told)}`
      }
      corner.textContent = [`camera: ${rate(taken)} pictures a second, ${rate(looked)} looked at`, said, `people: found with the ${method} in ${Math.round(took)} ms, graphics chip: ${(shown ||= chip())}`, ...lines].join('\n')
      if (!corner.isConnected) document.body.append(corner)
    },
    remove: () => corner.remove(),
  }
}
