/** Opens the app in headless Chrome with a simulated camera. The computer's own camera is never used. */
import { rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext, type Page } from 'playwright-core'
import { build, createServer, preview } from 'vite'
import { CHROME, type Clip } from '../tools/fake-camera.mts'
import { simulateCamera } from './people.mts'

export interface OpenOptions {
  /** Which page to open, such as `#/booth`. */
  route?: string
  /** A clip from `makeClip`, people that the test moves (see people.mts), Chrome's own test pattern, a person refusing, or a computer without a camera. */
  camera?: Clip | 'people' | 'pattern' | 'refused' | 'missing'
  /** Serve a finished build instead of the source files. Needed for offline tests. */
  built?: boolean
  reducedMotion?: boolean
  viewport?: { width: number; height: number }
  /** More flags for Chrome, such as the booth's own. */
  flags?: string[]
  /** Runs in the page before the app. */
  before?: () => void
}

export interface OpenedApp {
  page: Page
  /** For a second window: `await context.newPage()`, then go to `url + '#/board'`. */
  context: BrowserContext
  /** Address of the app without a route. */
  url: string
  /** Page errors and console errors so far. */
  errors: string[]
  /** Addresses outside the app that were asked for. Should stay empty. */
  outside: string[]
  /** Switches the server off, as when the network is gone. The windows stay open. */
  unplug(): Promise<void>
  close(): Promise<void>
}

const root = fileURLToPath(new URL('..', import.meta.url))

/** Each call has its own port and folder, so tests of several people can run side by side. */
async function serve(built: boolean) {
  const folder = `${root}generated/serve-${process.pid}-${Date.now()}`
  const shared = { root, configFile: `${root}vite.config.mts`, logLevel: 'warn' as const }
  const local = { port: 0, strictPort: false, host: '127.0.0.1' }
  if (built) {
    // Vitest sets this to "test", which would build the slow development version of React.
    const before = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    await build({ ...shared, build: { outDir: folder } })
    process.env.NODE_ENV = before
  }
  const server = built
    ? await preview({ ...shared, build: { outDir: folder }, preview: local })
    : await (await createServer({ ...shared, cacheDir: folder, server: { ...local, hmr: false } })).listen()
  const { port } = server.httpServer!.address() as AddressInfo
  let running = true
  const unplug = async () => {
    if (running) await server.close()
    running = false
  }
  return {
    url: `http://127.0.0.1:${port}/`,
    unplug,
    close: async () => {
      await unplug()
      await rm(folder, { recursive: true, force: true })
    },
  }
}

export async function openApp({ route = '#/', camera = 'pattern', built = false, reducedMotion = false, viewport = { width: 1280, height: 720 }, flags = [], before }: OpenOptions = {}): Promise<OpenedApp> {
  const server = await serve(built)
  const args = [
    camera === 'missing' ? '--use-fake-device-for-media-stream=device-count=0' : '--use-fake-device-for-media-stream',
    camera === 'refused' ? '--use-fake-ui-for-media-stream=deny' : '--use-fake-ui-for-media-stream',
    ...flags,
  ]
  if (typeof camera === 'object') args.push(`--use-file-for-fake-video-capture=${camera.file}`)
  const browser = await chromium.launch({ executablePath: CHROME, args }).catch(async (error: unknown) => {
    await server.close()
    throw error
  })
  const close = async () => {
    await browser.close()
    await server.close()
  }
  try {
    const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' })
    const errors: string[] = []
    const outside: string[] = []
    context.on('weberror', (error) => errors.push(String(error.error())))
    context.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    context.on('request', (request) => {
      if (/^(https?|wss?):/.test(request.url()) && !request.url().startsWith(server.url)) outside.push(request.url())
    })
    if (camera === 'people') await simulateCamera(context)
    if (before) await context.addInitScript(before)
    const page = await context.newPage()
    await page.goto(server.url + route)
    return { page, context, url: server.url, errors, outside, unplug: server.unplug, close }
  } catch (error) {
    await close()
    throw error
  }
}
