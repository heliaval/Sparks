/** Draws the banner and the thumbnail from the game's logo, figures and eye: node --experimental-strip-types design/banner/build.mts <folder> */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, type Pose } from '../layout/body.mts'
import { drawEye } from '../layout/eye.mjs'

const out = process.argv[2]!
const BLUE = '#4332f8'
const lockup = /<path[^>]* d="([^"]+)"/.exec(readFileSync('design/logo/pass2/final/lockup-reversed.svg', 'utf8'))![1]!
const esc = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** The drawing's own height is 256, but only 4 to 1017 and 8 to 248 are filled. */
const logo = (width: number, x: number, y: number) =>
  `<svg role="img" aria-label="sparks." viewBox="4 8 1013 240" width="${width}" height="${Math.round((width * 240) / 1013)}" style="position: absolute; left: ${x}px; top: ${y}px"><path fill="#ffffff" d="${lockup}"></path></svg>`
const chars = (text: string, x: number, y: number, cw: number, ch: number) =>
  `<pre aria-hidden="true" style="position: absolute; left: ${x}px; top: ${y}px; margin: 0; font: 600 ${cw * 2}px/${ch}px Inconsolata, monospace; color: #ffffff">${esc(text)}</pre>`
const person = (pose: Pose, w: number, h: number, cw: number, ch: number, right = false) => {
  const d = render(pose, { cw, ch, w, h, marks: right, light: right ? [0.34, -0.36, 0.87] : undefined })
  return chars(d.text, d.left, d.top, cw, ch)
}
const eye = (x: number, y: number, scale: number, gx: number) => {
  const d = drawEye(gx, 0, 1, 0)
  return `<div style="position: absolute; left: ${x}px; top: ${y}px; width: 960px; height: 460px; transform: scale(${scale}); transform-origin: 0 0">${chars(d.text, 0, 0, 6, 10)}${chars(d.iris, 0, 0, 6, 10)}<div style="position: absolute; left: ${Math.round(d.x - 30)}px; top: ${Math.round(d.y - 30)}px; width: 60px; height: 60px; border-radius: 50%; background: #ffffff"></div></div>`
}
const LEFT: Pick<Pose, 'l' | 'r'> = { l: [[-112, 230, -4], [-106, 340, 12]], r: [[142, 96, 10], [170, -10, 30]] }
const RIGHT: Pick<Pose, 'l' | 'r'> = { l: [[-142, 96, 10], [-170, -10, 30]], r: [[112, 230, -4], [106, 340, 12]] }

const boards: Record<string, { title: string; w: number; h: number; body: string }> = {
  Main: { title: 'Duel, GitHub', w: 1280, h: 400, body: person({ x: 150, y: 124, s: 1.05, ...LEFT, turn: 1 }, 1280, 400, 6, 10) + person({ x: 1130, y: 124, s: 1.05, ...RIGHT, turn: -1 }, 1280, 400, 6, 10, true) + logo(460, 410, 146) },
  DuelThumb: { title: 'Duel, Devpost', w: 1200, h: 800, body: person({ x: 250, y: 440, s: 1.35, ...LEFT, turn: 1 }, 1200, 800, 8, 13) + person({ x: 950, y: 440, s: 1.35, ...RIGHT, turn: -1 }, 1200, 800, 8, 13, true) + logo(760, 220, 90) },
  Eye: { title: 'Eye, GitHub', w: 1280, h: 400, body: eye(490, 8, 0.82, -0.75) + logo(400, 64, 153) },
  EyeThumb: { title: 'Eye, Devpost', w: 1200, h: 800, body: eye(60, 40, 1.125, 0) + logo(560, 320, 600) },
  Mark: { title: 'Logo, GitHub', w: 1280, h: 400, body: logo(720, 280, 115) },
  MarkThumb: { title: 'Logo, Devpost', w: 1200, h: 800, body: logo(880, 160, 296) },
}
const page = ({ title, w, h, body }: (typeof boards)[string]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inconsolata:wght@600&display=swap">
<style>
body{margin:0}
</style>
</helmet>
<div style="position: relative; width: ${w}px; height: ${h}px; overflow: hidden; background: ${BLUE}; color: #ffffff">
${body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`
mkdirSync(join(out, 'project'), { recursive: true })
for (const [name, board] of Object.entries(boards)) writeFileSync(join(out, 'project', `${name}.dc.html`), page(board))
const at = (name: string, x: number, y: number) => [`${name}.dc.html`, { x, y, w: boards[name]!.w, h: boards[name]!.h, title: boards[name]!.title }]
writeFileSync(join(out, 'project/canvas.json'), JSON.stringify({
  v: 3, createdOnFiles: { v: 1, at: '2026-12-24T19:20:00-08:00' }, title: 'sparks. banner', launch: { view: 'canvas' }, pages: [],
  boards: Object.fromEntries([at('Main', 0, 0), at('DuelThumb', 1360, 0), at('Eye', 0, 920), at('EyeThumb', 1360, 920), at('Mark', 0, 1840), at('MarkThumb', 1360, 1840)]),
  order: ['Main', 'DuelThumb', 'Eye', 'EyeThumb', 'Mark', 'MarkThumb'].map((name) => `${name}.dc.html`), notes: {}, designSystems: [],
}, null, 1))
