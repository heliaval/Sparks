import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright-core'
import { build } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { CHROME } from '../tools/fake-camera.mts'
import { offline } from '../tools/offline/plugin.mts'
import { openApp } from './browser.mts'

const root = fileURLToPath(new URL('./offline-app', import.meta.url))
const work = fileURLToPath(new URL(`../generated/offline-${process.pid}`, import.meta.url))
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' }

let browser: Browser
let server: Server | undefined
let port = 0
/** The build the simulated host serves, and files it answers from another build. */
let served = 'one'
let mixed: Record<string, string> = {}

async function host() {
  server = createServer(async (request, response) => {
    const file = decodeURIComponent(request.url!.split('?')[0]!).replace(/\/$/, '/index.html')
    try {
      const body = await readFile(`${work}/${mixed[file] ?? served}${file}`)
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((done) => server!.listen(port, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
}
async function unplug() {
  server?.closeAllConnections()
  await new Promise((done) => server?.close(done))
  server = undefined
}

const version = (page: Page) => page.getAttribute('body[data-version]', 'data-version')
const loads = (page: Page) => page.getAttribute('body', 'data-loads').then(Number)
const late = (page: Page) => page.evaluate(() => (window as unknown as { late(): Promise<string> }).late())
/** Waits until a downloaded version waits for its turn, or until none is being downloaded any more. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update().catch(() => {})
    while (registration.installing) await new Promise((done) => setTimeout(done, 20))
    return registration.waiting !== null
  })

beforeAll(async () => {
  await mkdir(`${work}/public/models`, { recursive: true })
  await writeFile(`${work}/public/models/people model.bin`, new Uint8Array(3_000_000).fill(7))
  await writeFile(`${work}/public/_headers`, 'read by the host only')
  for (const name of ['one', 'two', 'three']) {
    process.env.VITE_TEST_VERSION = name
    await build({ root, configFile: false, logLevel: 'warn', base: './', publicDir: `${work}/public`, worker: { format: 'es' }, plugins: [offline()], build: { outDir: `${work}/${name}`, target: 'esnext', emptyOutDir: true } })
  }
  delete process.env.VITE_TEST_VERSION
  browser = await chromium.launch({ executablePath: CHROME })
  await host()
})
afterAll(async () => {
  await browser?.close()
  await unplug()
  await rm(work, { recursive: true, force: true })
})

test('starts with no network, and updates only when nobody can be playing', async () => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const address = `http://127.0.0.1:${port}/`
  await page.goto(address)
  await page.waitForFunction(() => navigator.serviceWorker.controller)

  // No server at all: the page, a part loaded later, the worker and the model all come from the store.
  await unplug()
  await page.goto('about:blank')
  await page.goto(`${address}?from=code#/booth`)
  expect(await version(page)).toBe('one')
  expect(await late(page)).toBe('late part one 3000000')

  // A new version is online, and the files of the old one are gone. The open page keeps working.
  served = 'two'
  await host()
  expect(await settled(page)).toBe(true)
  expect(await version(page)).toBe('one')
  expect(await late(page)).toBe('late part one 3000000')

  // A second screen still runs the old version, so a reload of the game does not switch.
  const board = await context.newPage()
  await board.goto(`${address}#/board`)
  await page.reload()
  await page.waitForTimeout(500)
  expect(await version(page)).toBe('one')
  expect(await late(board)).toBe('late part one 3000000')

  // Alone again: the next start takes the new version with one extra load.
  await board.close()
  const before = await loads(page)
  await page.reload()
  await page.waitForSelector('body[data-version=two]', { state: 'attached' })
  await page.waitForTimeout(500)
  expect(await loads(page)).toBe(before + 2)
  expect(await late(page)).toBe('late part two 3000000')
  expect(await page.evaluate(() => caches.keys())).toHaveLength(1)

  // The host mixes the old page with the new list: the working version stays.
  served = 'three'
  mixed = { '/index.html': 'two' }
  expect(await settled(page)).toBe(false)
  await unplug()
  await page.reload()
  expect(await version(page)).toBe('two')
  expect(await late(page)).toBe('late part two 3000000')

  // Once the host is right again, so is the update.
  mixed = {}
  await host()
  expect(await settled(page)).toBe(true)
  await page.reload()
  await page.waitForSelector('body[data-version=three]', { state: 'attached' })
  await context.close()
})

test('the finished build of the game stores every file and opens without its server', async () => {
  const app = await openApp({ built: true })
  try {
    const stored = await app.page.evaluate(async () => {
      await navigator.serviceWorker.register('./sw.js')
      await navigator.serviceWorker.ready
      const names = await caches.keys()
      const cache = await caches.open(names[0]!)
      return (await cache.keys()).map((request) => new URL(request.url).pathname)
    })
    expect(stored).toContain('/')
    expect(stored.some((file) => file.endsWith('.woff2'))).toBe(true)
    await app.context.setOffline(true)
    await app.page.reload()
    await app.page.waitForSelector('#root > *')
    expect(app.errors).toEqual([])
  } finally {
    await app.close()
  }
})
