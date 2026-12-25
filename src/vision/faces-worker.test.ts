import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('./face-model')
  vi.resetModules()
})

test('when the first run of the model fails, the page hears that this worker is lost', async () => {
  const heard: unknown[] = []
  vi.stubGlobal('postMessage', (message: unknown) => heard.push(message))
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() {
      return { canvas: this }
    }
  })
  vi.doMock('./face-model', () => ({ loadFaceModel: async () => ({ find: () => Promise.reject(new Error('No drawing context')) }) }))
  await import('./faces-worker')
  await vi.waitFor(() => expect(heard).toEqual([{ type: 'lost' }]))
})

test('a face the model finds without any points is passed over, and the worker goes on', async () => {
  const heard: { type: string }[] = []
  const context: object = new Proxy({}, { get: (_, name) => (name === 'canvas' ? {} : () => {}), set: () => true })
  vi.stubGlobal('postMessage', (message: { type: string }) => heard.push(message))
  vi.stubGlobal('OffscreenCanvas', class {
    getContext = () => context
  })
  /** A calm face in the right half: the outer corners of the eyes are 100 points of the picture apart. */
  const calm = Array.from({ length: 478 }, () => ({ x: 0.75, y: 0.5 }))
  const put = (n: number, x: number, y: number) => (calm[n] = { x: 0.75 + x / 512, y: 0.5 + y / 256 })
  for (const [n, x] of [[33, -50], [133, -16], [362, 16], [263, 50]] as const) put(n, x, 0)
  for (const n of [159, 158, 160]) put(n, -33, -4)
  for (const n of [145, 153, 144]) put(n, -33, 4)
  for (const n of [386, 385, 387]) put(n, 33, -4)
  for (const n of [374, 380, 373]) put(n, 33, 4)
  for (const [n, x] of [[13, 0], [14, 0], [61, -27], [291, 27]] as const) put(n, x, 70)
  class Library {
    private listener: (results: object) => void = () => {}
    setOptions() {}
    initialize = async () => {}
    onResults(listener: (results: object) => void) {
      this.listener = listener
    }
    send = async () => this.listener({ image: { close() {} }, multiFaceLandmarks: [[], calm] })
  }
  vi.doMock('./library', () => ({ openLibrary: async () => ({ Library, locateFile: String }) }))
  await import('./faces-worker')
  const head = { x: 330, y: 200, r: 50 }
  const ask = (globalThis as unknown as { onmessage: (event: object) => Promise<void> }).onmessage
  await ask({ data: { picture: { displayWidth: 640, displayHeight: 360, close() {} }, heads: [head, { ...head, x: 950 }] } })
  expect(heard).toMatchObject([{ type: 'ready' }, { type: 'faces', faces: [null, 'straight'] }])
})
