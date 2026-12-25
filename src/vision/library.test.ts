import { afterEach, expect, test, vi } from 'vitest'
import { fetchFiles } from './library'

afterEach(() => vi.unstubAllGlobals())

test('a download that hangs is given up', async () => {
  vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason as Error))))
  await expect(fetchFiles({ 'model.tflite': '/model.tflite' }, 20)).rejects.toThrow()
})
test('a missing file is told by name', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  await expect(fetchFiles({ 'model.tflite': '/model.tflite' })).rejects.toThrow('model.tflite: 404')
})
