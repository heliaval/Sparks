/**
 * Starts the booth: serves dist/ on this computer only and shows it full screen in a browser profile of its own.
 * Double-click "Start booth". Extra arguments go to the browser, which the tests use for a simulated camera.
 */
import { execFile, spawn } from 'node:child_process'
import console from 'node:console'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, sep } from 'node:path'
import process from 'node:process'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath, URL } from 'node:url'

/** Fixed, because the browser keeps the scores and the camera permission per address. */
const PORT = 47810
const ADDRESS = `http://127.0.0.1:${PORT}`
const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}

const windows = process.platform === 'win32'
const { env } = process
const PROFILE = windows ? join(env.LOCALAPPDATA, 'sparks-booth') : join(homedir(), 'Library/Application Support/sparks-booth')

function stopWith(message) {
  console.error(message)
  process.exit(1)
}

function findBrowser() {
  const programs = windows
    ? ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe']
    : ['Google Chrome.app/Contents/MacOS/Google Chrome', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
  const folders = windows ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA] : ['/Applications', join(homedir(), 'Applications')]
  for (const program of programs)
    for (const folder of folders) if (folder && existsSync(join(folder, program))) return join(folder, program)
  return null
}

/** Windows only: the browser holds this file open for as long as it uses the profile. */
function profileInUse() {
  const lock = join(PROFILE, 'lockfile')
  if (!windows || !existsSync(lock)) return false
  try {
    closeSync(openSync(lock, 'r+'))
    return false
  } catch {
    return true
  }
}

/** Settings of the booth profile only: the camera is allowed for the booth's address, and no other address. */
function writeSettings() {
  const file = join(PROFILE, 'Default', 'Preferences')
  let settings = {}
  try {
    settings = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    // The first start, or a damaged file.
  }
  settings.profile ??= {}
  settings.profile.content_settings ??= {}
  settings.profile.content_settings.exceptions ??= {}
  settings.profile.content_settings.exceptions.media_stream_camera = { [`${ADDRESS},*`]: { setting: 1 } }
  settings.translate = { ...settings.translate, enabled: false }
  // A page zoom set by accident lasts until the next start.
  if (settings.partition) delete settings.partition.per_host_zoom_levels
  mkdirSync(join(PROFILE, 'Default'), { recursive: true })
  writeFileSync(file, JSON.stringify(settings))
}

async function answer(request, response) {
  try {
    const path = decodeURIComponent(new URL(request.url, ADDRESS).pathname)
    const file = join(DIST, path === '/' ? 'index.html' : path)
    if (!file.startsWith(DIST) || file.endsWith(sep)) throw new Error('outside')
    const body = await readFile(file)
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
  } catch {
    response.writeHead(404).end()
  }
}

const browserPath = findBrowser()
if (!existsSync(join(DIST, 'index.html'))) stopWith('The game is not built yet: the dist folder is missing. Run "npm run build" in the project folder, then start again.')
if (!browserPath) stopWith('Neither Google Chrome nor Microsoft Edge was found. Install one of them, then start again.')
if (profileInUse()) stopWith('The booth is still open. Press Alt+F4 in its window, then start again.')

const server = createServer(answer)
server.once('error', (error) =>
  stopWith(error.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Close the other booth window or the program that uses it, then start again.` : `The booth could not start: ${error.message}`),
)
server.listen(PORT, '127.0.0.1', run)

let browser = null
let closing = false

const page = `${ADDRESS}/#/booth`
const flags = [
  `--user-data-dir=${PROFILE}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-crash-restore-bubble',
  '--disable-pinch',
  '--disable-features=OverscrollHistoryNavigation',
  '--autoplay-policy=no-user-gesture-required',
  '--remote-debugging-pipe',
  ...process.argv.slice(2),
  // Edge's own kiosk mode is InPrivate and would forget the scores.
  ...(/edge/i.test(browserPath) ? ['--start-fullscreen', `--app=${page}`] : ['--kiosk', page]),
]

/** The browser goes on when only the page has crashed, so end it and let the loop below open it again. */
function watchPage(child) {
  // These two pipes exist only between this script and the browser. Nothing else can connect.
  const [, , , toBrowser, fromBrowser] = child.stdio
  const pages = new Set()
  let rest = ''
  toBrowser.on('error', () => {})
  fromBrowser.on('error', () => {})
  fromBrowser.setEncoding('utf8').on('data', (text) => {
    const messages = (rest + text).split('\0')
    rest = messages.pop()
    for (const { method, params } of messages.map((message) => JSON.parse(message))) {
      if (method === 'Target.targetCreated' && params.targetInfo.type === 'page') pages.add(params.targetInfo.targetId)
      if (method === 'Target.targetCrashed' && pages.has(params.targetId)) child.kill()
    }
  })
  toBrowser.write('{"id":1,"method":"Target.setDiscoverTargets","params":{"discover":true}}\0')
}

async function run() {
  console.log('The booth is running. Press Alt+F4 in the game, or close this window, to stop it.')
  let quickEnds = 0
  while (!closing) {
    writeSettings()
    const started = Date.now()
    browser = spawn(browserPath, flags, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
    const ended = new Promise((resolve) => browser.once('exit', resolve).once('error', resolve))
    if (browser.pid) watchPage(browser)
    const code = await ended
    // Closed by a person. After a crash the code is something else.
    if (code === 0) break
    quickEnds = Date.now() - started < 10_000 ? quickEnds + 1 : 0
    if (quickEnds === 5) stopWith('The browser keeps crashing. Restart the computer, then start again.')
    if (!closing) await wait(1000)
  }
  process.exit()
}

/** Asks the browser to close, as Alt+F4 does, so it saves the scores. Ends it if it does not answer. */
async function stop() {
  if (closing) return
  closing = true
  if (!browser) process.exit()
  if (windows) execFile('taskkill', ['/PID', String(browser.pid)], () => {})
  else browser.kill()
  await wait(3000)
  browser.kill('SIGKILL')
}
// SIGHUP: this console window was closed.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop)
