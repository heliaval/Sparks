/** Gets the typeface Satoshi from Fontshare after `npm install`. Its license is free but does not allow a copy in a public repository. */
import { access, mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('../src/fonts/Satoshi-Variable.woff2', import.meta.url))
const SHEET = 'https://api.fontshare.com/v2/css?f%5B%5D=satoshi@1&display=swap'

const get = async (address: string) => {
  const answer = await fetch(address, { signal: AbortSignal.timeout(30_000) })
  if (!answer.ok) throw new Error(`${address} answered ${answer.status}`)
  return answer
}

const there = await access(FILE).then(() => true, () => false)
if (!there)
  try {
    const address = /\/\/cdn\.fontshare\.com\/[\w/]+\.woff2/.exec(await (await get(SHEET)).text())?.[0]
    if (!address) throw new Error('No font in the answer of Fontshare')
    const font = Buffer.from(await (await get(`https:${address}`)).arrayBuffer())
    if (font.toString('latin1', 0, 4) !== 'wOF2') throw new Error('What Fontshare sent is not a font')
    await mkdir(dirname(FILE), { recursive: true })
    await writeFile(FILE, font)
    process.stdout.write('Satoshi is in src/fonts, from Fontshare.\n')
  } catch (error) {
    process.stderr.write(`Could not get the typeface Satoshi: ${error instanceof Error ? error.message : String(error)}\nDownload it from https://www.fontshare.com/fonts/satoshi and save Satoshi-Variable.woff2 in src/fonts.\n`)
    process.exitCode = 1
  }
