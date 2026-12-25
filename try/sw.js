const VERSION = '2d1692d0824b92a2'
const FILES = [
 "assets/Satoshi-Variable-CFg-z2ne.woff2",
 "assets/face_mesh-CN_dwoq4.js",
 "assets/face_mesh_solution_packed_assets-D_xA41eA.data",
 "assets/face_mesh_solution_packed_assets_loader-UUPXmvK8.js",
 "assets/face_mesh_solution_simd_wasm_bin-DaJiwe5a.wasm",
 "assets/face_mesh_solution_simd_wasm_bin-PMqrV4JC.js",
 "assets/faces-worker-P1AXCP9M.js",
 "assets/icon-180-ComRtXnm.png",
 "assets/icon-small-CdGqPW0G.svg",
 "assets/inconsolata-latin-ext-wght-normal-C75G6mlG.woff2",
 "assets/inconsolata-latin-wght-normal-DBskYKbm.woff2",
 "assets/inconsolata-vietnamese-wght-normal-C5Hzp2b_.woff2",
 "assets/index-CBjqHwyW.js",
 "assets/index-DJa05J14.css",
 "assets/selfie_segmentation-ZKOwSeXT.js",
 "assets/selfie_segmentation_landscape-De15ejCY.tflite",
 "assets/selfie_segmentation_solution_simd_wasm_bin-BWcS8PH4.wasm",
 "assets/selfie_segmentation_solution_simd_wasm_bin-CaaBtH8H.js",
 "assets/worker-BuBACygg.js",
 ""
]
/* global self, caches, clients, fetch, Request, URL, FILES, VERSION */
/* The build adds FILES (every file of the build, '' is the page) and VERSION (changes with any of them) above this line. */

const OURS = `spark-catchers ${self.registration.scope} `
const CACHE = OURS + VERSION
const address = (file) => new URL(file, self.registration.scope).href
const STORED = new Set(FILES.map(address))
const PAGE = address('')

self.addEventListener('install', (event) => event.waitUntil(store()))

/** Stores all files or none. Without all of them this version is not installed, and the browser tries again later. */
async function store() {
  const cache = await caches.open(CACHE)
  await cache.addAll(FILES.map((file) => new Request(address(file), { cache: 'no-cache' })))
  // While a new version is being put online, the host may still answer with the old page.
  const page = await (await cache.match(PAGE)).text()
  for (const [, file] of page.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) {
    if (!STORED.has(address(file))) {
      await caches.delete(CACHE)
      throw new Error(`The page needs ${file}, which is not in this version.`)
    }
  }
}

self.addEventListener('activate', (event) => event.waitUntil(cleanUp()))

async function cleanUp() {
  for (const name of await caches.keys()) {
    if (name.startsWith(OURS) && name !== CACHE) await caches.delete(name)
  }
  await clients.claim()
}

self.addEventListener('message', (event) => {
  if (event.data === 'takeOver') event.waitUntil(takeOver())
})

/** Starts using this version, unless another window still runs the old one. */
async function takeOver() {
  const windows = await clients.matchAll({ includeUncontrolled: true })
  if (windows.length === 1) await self.skipWaiting()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = request.url.split(/[?#]/)[0]
  const file = url === address('index.html') ? PAGE : url
  if (request.method === 'GET' && STORED.has(file)) event.respondWith(answer(request, file))
})

async function answer(request, file) {
  const cache = await caches.open(CACHE)
  return (await cache.match(file)) ?? fetch(request)
}
