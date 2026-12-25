/** Puts pictures from pictures.mts beside the approved layout: node --experimental-strip-types tests/render/compare.mts sheet left:right [left:right ...] */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { CHROME } from '../../tools/fake-camera.mts'

const [sheet, ...pairs] = process.argv.slice(2)
const image = (file: string) => `<img src="data:image/png;base64,${readFileSync(file).toString('base64')}">`
const browser = await chromium.launch({ executablePath: CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1760, height: 100 } })
  await page.setContent(`<style>body{margin:8px;background:#555;display:grid;grid-template-columns:1fr 1fr;gap:8px}img{width:100%;display:block}</style>${pairs.flatMap((pair) => pair.split(':')).map(image).join('')}`)
  await page.screenshot({ path: `generated/look/${sheet}.png`, fullPage: true })
} finally {
  await browser.close()
}
