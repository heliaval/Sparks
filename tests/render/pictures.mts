/** Saves pictures of every state: node --experimental-strip-types tests/render/pictures.mts [name:seconds ...] [--rough] [--still] [--size=1920x1080] */
import { mkdirSync } from 'node:fs'
import type { Tools } from './page.mts'
import { openDrawing } from './open.mts'

const args = process.argv.slice(2)
const flags = args.filter((arg) => arg.startsWith('--'))
const wanted = args.filter((arg) => !arg.startsWith('--'))
const size = flags.find((flag) => flag.startsWith('--size='))?.slice(7).split('x').map(Number) ?? [1280, 720]
const query = ['wait', ...['rough', 'still'].filter((name) => flags.includes(`--${name}`))].join('&')
const folder = 'generated/look'
mkdirSync(folder, { recursive: true })
const { page, errors, close } = await openDrawing({ width: size[0]!, height: size[1]!, query })
try {
  for (const one of wanted) {
    const [name, seconds = '0'] = one.split(':') as [string, string?]
    const bytes = await page.evaluate(([name, t]: [string, string]) => {
      const { tools } = window as unknown as { tools: Tools }
      return name === 'strip' ? tools.strip() : void tools.show(name, Number(t))
    }, [name, seconds] as [string, string])
    const file = `${folder}/${name}-${seconds}${flags.includes('--rough') ? '-rough' : ''}${flags.includes('--still') ? '-still' : ''}${size[0] === 1280 ? '' : `-${size[0]}`}.png`
    await page.screenshot({ path: file })
    console.log(file, bytes ?? '')
  }
  if (errors.length) console.log('errors', errors)
} finally {
  await close()
}
