/** Opens the drawing page in headless Chrome. No camera is involved. */
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright-core'
import { createServer } from 'vite'
import { CHROME } from '../../tools/fake-camera.mts'

export async function openDrawing(options: { width?: number; height?: number; query?: string } = {}): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const { width = 1280, height = 720, query = 'wait' } = options
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const server = await createServer({ root, configFile: `${root}vite.config.mts`, logLevel: 'warn', cacheDir: `${root}generated/serve-render`, server: { port: 0, strictPort: false, host: '127.0.0.1', hmr: false } })
  await server.listen()
  const browser = await chromium.launch({ executablePath: CHROME })
  const page = await browser.newPage({ viewport: { width, height } })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`${server.resolvedUrls!.local[0]}tests/render/index.html?${query}`)
  await page.waitForSelector('body[data-ready]', { timeout: 30_000 })
  return {
    page,
    errors,
    close: async () => {
      await browser.close()
      await server.close()
    },
  }
}
