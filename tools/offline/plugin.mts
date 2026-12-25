import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'

const WORKER = new URL('./service-worker.js', import.meta.url)

/** Adds `sw.js` to a finished build. It lists every file there, whichever module or package put it in. */
export function offline(): Plugin {
  let folder = ''
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir)
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(error) {
        if (error) return
        const found = await readdir(folder, { recursive: true, withFileTypes: true })
        const files = found
          .filter((entry) => entry.isFile())
          .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1).replaceAll('\\', '/'))
          // Hosts read files such as _headers and .nojekyll themselves and do not hand them out.
          .filter((file) => file !== 'sw.js' && !file.endsWith('.map') && !/^[_.]/.test(file))
          .sort()
        const worker = await readFile(WORKER, 'utf8')
        const hash = createHash('sha256').update(worker)
        for (const file of files) hash.update(file).update(await readFile(join(folder, file)))
        const addresses = files.map((file) => (file === 'index.html' ? '' : file.split('/').map(encodeURIComponent).join('/')))
        const lists = `const VERSION = '${hash.digest('hex').slice(0, 16)}'\nconst FILES = ${JSON.stringify(addresses, null, 1)}\n`
        await writeFile(join(folder, 'sw.js'), lists + worker)
      },
    },
  }
}
