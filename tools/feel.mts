/**
 * How playing feels, in numbers, with drawn players: at a laptop (close, a chair, uneven pictures that flicker) and at the booth.
 *
 *   node --experimental-strip-types tools/feel.mts [follow] [play]
 *     --in ../feel-base   measure another copy of the game with this bench
 *     --seeds 3           how often, each time with other chance
 *     --clean             a perfect camera, to tell the game's own faults from the picture's
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { build, type Rolldown } from 'vite'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { in: { type: 'string', default: '.' }, seeds: { type: 'string', default: '3' }, clean: { type: 'boolean', default: false } },
})
const here = fileURLToPath(new URL('..', import.meta.url))
const game = resolve(here, values.in)

/** The bench is always this one, the game may be another copy. */
const output = (await build({
  configFile: false,
  logLevel: 'error',
  ssr: { noExternal: true },
  plugins: [
    {
      name: 'other-copy',
      load: (id) => (id === '\0nothing' ? 'export const Between = null' : null),
      enforce: 'pre',
      resolveId(id, from) {
        if (id.startsWith('../../src/') && from?.replaceAll('\\', '/').includes('/tools/feel/')) {
          const file = `${resolve(game, id.slice(6))}.ts`
          // An older copy may not have it yet
          return existsSync(file) ? file : '\0nothing'
        }
        // The other copy may come without packages of its own
        return /^[a-z@]/.test(id) && !id.includes(':') && from ? this.resolve(id, fileURLToPath(import.meta.url), { skipSelf: true }) : null
      },
    },
  ],
  build: { ssr: fileURLToPath(new URL('feel/report.mts', import.meta.url)), write: false, minify: false },
})) as Rolldown.RolldownOutput
const { report } = (await import(`data:text/javascript,${encodeURIComponent(output.output[0].code)}`)) as typeof import('./feel/report.mts')
report(positionals.length ? positionals : ['follow', 'play'], Number(values.seeds), values.clean)
