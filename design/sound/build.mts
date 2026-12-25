/**
 * Puts the listening page and the real code of src/audio into one file that opens by double-click.
 * Run from the project folder: node --experimental-strip-types design/sound/build.mts
 */
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
export const PAGE = here('index.html')

export async function buildPage(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    root: here('.'),
    build: { write: false, target: 'es2022', lib: { entry: here('page.ts'), formats: ['iife'], name: 'page' } },
  })
  const [bundle] = Array.isArray(result) ? result : [result]
  if (!bundle || !('output' in bundle)) throw new Error('nothing was built')
  // The word that would end the script early must not appear in it.
  const code = bundle.output[0].code.replaceAll('</script', '<\\/script').trim()
  const page = (await readFile(here('page.html'), 'utf8')).replaceAll('\r\n', '\n')
  return page.replace('/*SCRIPT*/', () => code)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await writeFile(PAGE, await buildPage())
  console.log('design/sound/index.html is up to date')
}
