import fs from 'node:fs'; import path from 'node:path'; import { FACES, render, type Pose, type V } from './body.mts'; import { drawEye } from './eye.mjs'; import { tutorial } from './mini.mjs';
const root = process.argv[2]!, repo = process.cwd(), FONT = '/_blob/72647410a561d9aa88c3ba74ebe4f064';
const mark = fs.readFileSync(path.join(repo, 'design/logo/pass2/final/lockup-small-reversed.svg'), 'utf8'), box = mark.match(/viewBox="([^"]+)"/)![1]!, paths = mark.match(/<path[^>]*?>/g)!.map(p => p.match(/ d="([^"]+)"/)![1]!).join('');
const sign = (w: number, h: number, c: string, st = '') => `<svg role="img" aria-label="sparks." viewBox="${box}" width="${w}" height="${h}"${st && ` style="${st}"`}><path fill="${c}" d="${paths}"></path></svg>`;
const W = '#ffffff', B = '#8078ff', DIM = '#a3a3a3';
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
type O = NonNullable<Parameters<typeof render>[1]> & { color?: string; fade?: [number, number]; name?: string };
const fig = (p: Pose, o: O = {}) => { const d = render(p, o); return `<pre role="img" aria-label="${o.name ?? 'person'}" style="position: absolute; left: ${d.left}px; top: ${d.top}px; margin: 0; font: 600 ${(o.cw ?? 6) * 2}px/${o.ch ?? 10}px Inconsolata, monospace; color: ${o.color ?? W}">${esc(d.text)}</pre>` };
const one = (p: Pose, o: O = {}) => fig(p, { name: 'player 1', ...o }), two = (p: Pose, o: O = {}) => fig(p, { name: 'player 2', color: B, marks: true, light: [.34, -.36, .87], ...o });
const logo = sign(113, 28, W, 'position: absolute; left: 32px; top: 28px');
const INK = '#0a0a0a', BLUE = '#4332f8';
const shell = (w: number, at = 'left: 50%; bottom: 32px; transform: translateX(-50%)') => `position: absolute; ${at}; box-sizing: border-box; width: ${w}px; height: 56px; border-radius: 20px; background: ${W}; color: ${INK}; text-decoration: none; white-space: nowrap; line-height: 1`;
// Someone with both hands up, inside a ring that closes while the pose is held.
const hands = (done: number) => `<svg aria-hidden="true" width="32" height="32" viewBox="0 0 52 52" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="26" cy="26" r="23" stroke="#dcdcdc"></circle>${done ? `<circle cx="26" cy="26" r="23" stroke="${BLUE}" pathLength="100" stroke-dasharray="${done} 100" transform="rotate(-90 26 26)"></circle>` : ''}<circle cx="26" cy="20" r="4" fill="${INK}" stroke="none"></circle><path d="M16 38V32Q16 28 21 28H31Q37 28 37 22V13M22 28V39M30 28V39"></path></svg>`;
const tab = (t: string, href: string, o: { done?: number; count?: string; w?: number; at?: string; icon?: boolean; breath?: string } = {}) => `<a href="${href}" style="${shell(o.w ?? 380, o.at)};${o.breath ? ` animation: ${o.breath} 2.6s ease-in-out infinite;` : ''} display: flex; align-items: center; justify-content: space-between; padding: 0 12px 0 20px; font-size: 24px; font-weight: 500"><span>${t}</span>${o.count ? `<span style="width: 32px; text-align: center; font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums">${o.count}</span>` : o.icon === false ? '' : hands(o.done ?? 0)}</a>`;
// During the game the tab is a nameplate: our logo and name, and the seconds.
const seconds = (s: string, href: string) => `<a href="${href}" aria-label="sparks. ${s} seconds left" style="${shell(220).replace('height: 56px; border-radius: 20px', 'height: 48px; border-radius: 16px')}; display: flex; align-items: center; padding: 0 18px; font-size: 16px; font-weight: 500">${sign(97, 24, INK, 'flex: none')}<span style="margin-left: auto; font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums">${s}</span></a>`;
const corner = (side: 0 | 1, inner: string, label: string) => `<div role="img" aria-label="${label}" style="position: absolute; top: 24px; ${side ? 'right' : 'left'}: 32px; display: flex; gap: 4px; justify-content: ${side ? 'flex-end' : 'flex-start'}; color: ${side ? B : W}; font-size: 96px; line-height: 96px; font-weight: 700; font-variant-numeric: tabular-nums">${inner}</div>`;
const wins = (a: number, b: number) => ([[0, a, W], [1, b, B]] as const).map(([side, n, c]) => `<div role="img" aria-label="player ${side + 1} won ${n} of 3 rounds" style="position: absolute; top: 132px; ${side ? 'right' : 'left'}: 36px; display: flex; gap: 8px; flex-direction: ${side ? 'row-reverse' : 'row'}">${[0, 1].map(i => `<div style="width: 32px; height: 6px; border-radius: 3px; background: ${i < n ? c : '#3a3a3a'}"></div>`).join('')}</div>`).join('');
const still = (a: string, b: string) => corner(0, a, 'player 1 has ' + a) + corner(1, b, 'player 2 has ' + b);
// Rolling digits: a window on a column of numbers. The column runs on past 9, so it always rolls forward.
const wheel = (hole: string) => `<div aria-hidden="true" style="width: 60px; height: 96px; overflow: hidden"><div class="roll" style="transform: {{${hole}}}; text-align: center">${Array.from({ length: 40 }, (_, i) => `<div style="height: 96px">${i % 10}</div>`).join('')}</div></div>`;
// Paper flip board: the old top half falls, the new bottom half lands.
const half = (hole: string, top: boolean, flap: string, c: string) => `<div style="position: absolute; left: 0; right: 0; ${top ? 'top: 0' : 'bottom: 0'}; height: 53px; overflow: hidden; background: #1a1a1a; border-radius: ${top ? '12px 12px 0 0' : '0 0 12px 12px'}${flap ? `; transform-origin: ${top ? 'bottom' : 'top'}; transform: {{${flap}}}` : ''}"><div style="position: absolute; left: 0; right: 0; ${top ? 'top: 0' : 'bottom: 0'}; height: 108px; line-height: 108px; text-align: center">{{${hole}}}</div></div>`;
const card = (n: string, c: string) => `<div aria-hidden="true" style="position: relative; width: 72px; height: 108px; font-size: 84px">${half(n + 'New', true, '', c)}${half(n + 'Old', false, '', c)}${half(n + 'Old', true, n + 'Fall', c)}${half(n + 'New', false, n + 'Land', c)}</div>`;
const POINTS = 'const plays = [[1, 0, 1], [2.1, 1, 1], [3, 0, 1], [4.2, 0, 4], [5.6, 1, 1], [6.4, 1, 3], [7.6, 0, 1]];\nconst total = (t, side) => plays.reduce((sum, p) => p[1] === side && t >= p[0] ? sum + p[2] : sum, side ? 11 : 12);';
const dot = (x: number, y: number, r: number, t = '') => `<div style="position: absolute; left: ${x - r}px; top: ${y - r}px; width: ${2 * r}px; height: ${2 * r}px; border-radius: 50%; background: ${W}; color: #000000; display: grid; place-items: center; font-size: ${Math.round(r * 1.05)}px; font-weight: 700; line-height: 1">${t}</div>`;
const goals = [['left', W], ['right', B]].map(([s, c]) => `<div aria-label="opening" style="position: absolute; ${s}: 12px; top: 200px; width: 6px; height: 220px; border-radius: 3px; background: ${c}"></div>`).join('\n');
const crown = (x: number, y: number) => `<svg role="img" aria-label="crown" width="76" height="42" viewBox="0 0 76 42" style="position: absolute; left: ${x - 38}px; top: ${y}px"><path fill="${W}" stroke="${W}" stroke-width="4" stroke-linejoin="round" d="M4 6L20 20L38 4L56 20L72 6V38H4Z"></path></svg>`;
const page = (title: string, body: string, w = 1280, h = 720) => `<!doctype html>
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
@keyframes breathe { 0%, 45%, 100% { transform: translateX(-50%) scale(1) } 22% { transform: translateX(-50%) scale(1.022) } }
@media (prefers-reduced-motion: reduce) { a { animation: none !important } }
@font-face{font-family:Satoshi;src:url(${FONT}) format("woff2");font-weight:300 900}
body{margin:0;background:#000000}a:focus-visible{outline:3px solid #ffffff;outline-offset:6px}
</style>
</helmet>
<div style="position: relative; width: ${w}px; height: ${h}px; overflow: hidden; background: #000000; color: ${W}; font-family: Satoshi, sans-serif">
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
`;
type Arms = Pick<Pose, 'l' | 'r'>;
const up: Arms = { l: [[-140, 60, 10], [-128, -56, 24]], r: [[140, 64, 10], [134, -50, 24]] }, down: Arms = { l: [[-112, 230, -4], [-104, 340, 12]], r: [[112, 230, -4], [106, 340, 12]] }, wave: Arms = { l: [[-112, 230, -4], [-104, 340, 12]], r: [[142, 96, 10], [154, -16, 30]] };
const ask: Arms = { l: down.l, r: [[140, 78, 10], [130, -40, 24]] };
// The leaderboard: player number and score, nothing else. It is left out until the first game of the day is over.
const BEST: { n: number; score: number; now?: string; after?: boolean }[] = [{ n: 12, score: 31 }, { n: 27, score: 28 }, { n: 8, score: 24 }, { n: 41, score: 20, now: W }, { n: 33, score: 17 }, { n: 42, score: 14, now: B, after: true }];
const line = (b: typeof BEST[number], c: string, gap = 0) => `<div style="display: flex; justify-content: space-between; gap: 24px; margin-top: ${gap}px; color: ${c}"><span>${b.now ? 'You' : `Player #${b.n}`}</span><span style="font-weight: 700; font-variant-numeric: tabular-nums">${b.score}</span></div>`;
const bestToday = `<div role="group" aria-label="best scores today" style="position: absolute; right: 32px; top: 30px; width: 168px; font-size: 20px; line-height: 1; font-weight: 500">${BEST.slice(0, 3).map((b, i) => line(b, i ? DIM : W, i ? 10 : 0)).join('')}</div>`;
const today = (x: number, y: number) => `<div role="group" aria-label="best scores today" style="position: absolute; left: ${x}px; top: ${y}px; width: 272px; font-size: 28px; line-height: 1; font-weight: 500">${BEST.map((b, i) => line(b, b.now ?? DIM, !i ? 0 : b.after ? 52 : 24)).join('')}</div>`;
const LIGHT = '#bdbdbd', DARK = '#595959', NEXT = '#5f58c4', DEEP = '#403b8a', BLUES = [B, NEXT, DEEP];
const throwing: Arms = { l: [[-148, 126, 10], [-178, 30, 30]], r: [[132, 170, 10], [176, 74, 50]] }, reaching: Arms = { l: [[-136, 150, 20], [-206, 62, 44]], r: [[124, 214, 0], [164, 122, 40]] }, high: Arms = { l: [[-148, 126, 10], [-178, 30, 30]], r: [[146, 96, 20], [224, 22, 44]] };
const p1: Pose = { x: 396, y: 244, s: 1.1, ...throwing, turn: 1 }, p2: Pose = { x: 938, y: 258, s: 1.1, ...reaching, turn: -1 };
// The booth moves in: heads and shoulders, close together.
const FINE = { cw: 5, ch: 8 };
const poseA: Pose = { x: 412, y: 262, s: 2.35, l: [[-126, 178, 0], [-118, 104, 40]], r: [[106, 230, -4], [96, 330, 12]], turn: .5 }, poseB: Pose = { x: 878, y: 282, s: 2.35, l: [[-106, 230, -4], [-96, 330, 12]], r: [[126, 172, 0], [112, 98, 40]], turn: -.5 };
const out: Record<string, string> = {}, falling = [[486, 74], [668, 214], [742, 96], [1100, 120], [262, 60]].map(([x, y]) => dot(x!, y!, 11)).join('\n');
const passer: O = { name: 'passerby' };
const crowd = (c: [string, string, string, string], arms: [Arms, Arms, Arms, Arms]) => ([[430, 262, 1.36, 1], [858, 284, 1.24, -1], [124, 372, .7, 1.3], [1164, 384, .66, -1.3]] as const).map(([x, y, s, turn], i) => { const blue = BLUES.includes(c[i]!); return fig({ x, y, s, turn, ...arms[i]! }, { color: c[i]!, name: c[i] === W || c[i] === B ? 'selected' : c[i] === LIGHT || c[i] === NEXT ? 'next in line' : 'in the background', ...(blue ? { marks: true, light: [.34, -.36, .87] as V } : {}) }) });
const people = (...a: Parameters<typeof crowd>) => crowd(...a).join('\n');
out.Main = page('Home', [logo, bestToday, people([W, NEXT, DARK, DEEP], [ask, down, down, down]), tab('Raise a hand to play', 'Joining.dc.html', { done: 58 })].join('\n'));
const idle = people([LIGHT, NEXT, DARK, DEEP], [down, down, down, down]);
out.HomeIdle = page('Home, nobody selected yet', [logo, bestToday, idle, tab('Raise a hand to play', 'Main.dc.html', { breath: 'breathe' })].join('\n'));
out.HomeBack = page('Home, someone at the back', [logo, bestToday, people([LIGHT, DEEP, DARK, B], [down, down, down, ask]), tab('Raise a hand to play', 'Joining.dc.html', { done: 58 })].join('\n'));
const layer = (hole: string, c: string, label = '') => `<pre ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} style="position: absolute; left: 160px; top: 92px; width: 960px; height: 460px; margin: 0; font: 600 12px/10px Inconsolata, monospace; color: ${c}">{{${hole}}}</pre>`;
const eye = layer('eye', W, 'a large eye looking around') + layer('iris', B) + `<div aria-hidden="true" style="position: absolute; left: 160px; top: 92px; width: 60px; height: 60px; border-radius: 50%; background: ${W}; transform: {{place}}; opacity: {{shown}}"></div>`;
const script = (p: string, body: string) => p.replace(/class Component[\s\S]*?\n}\n/, () => drawEye.toString() + '\n' + body);
const vals = `const d = drawEye(s.gx, s.gy, s.open, s.focus);
const base = { eye: d.text, iris: d.iris, place: 'translate(' + (d.x - 30) + 'px, ' + (d.y - 30) + 'px)', shown: d.shut ? 0 : 1 };`;
out.Empty = script(page('Nobody there', [logo, bestToday, eye, tab('Come closer', 'Approach.dc.html', { icon: false, breath: 'breathe' })].join('\n')).replace('<div style="position: relative; width: 1280px', '<div onMouseMove="{{follow}}" style="position: relative; width: 1280px'), `class Component extends DCLogic {
state = { gx: 0, gy: 0, open: 1, focus: 0 };
componentDidMount() {
const looks = [[0, 0], [-0.9, 0.1], [-0.9, 0.1], [0.55, -0.25], [0.95, 0.15], [0, 0.35], [-0.4, -0.3], [0, 0]], still = matchMedia('(prefers-reduced-motion: reduce)'), start = performance.now();
this.timer = setInterval(() => {
if (still.matches) { if (this.state.gx || this.state.gy || this.state.open < 1) this.setState({ gx: 0, gy: 0, open: 1, focus: 0 }); return }
const now = performance.now(), t = (now - start) / 1000, seen = this.seen && now - this.seen.at < 1500 ? this.seen : null, to = seen ? [seen.x, seen.y] : looks[Math.floor(t / 1.5) % looks.length];
const blink = t % 6 - 5.6, s = this.state, near = (a, b, k) => Math.abs(b - a) < 0.004 ? b : a + (b - a) * k;
const next = { gx: near(s.gx, to[0], 0.4), gy: near(s.gy, to[1], 0.4), focus: near(s.focus, seen ? 1 : 0, 0.25), open: blink > 0 && blink < 0.3 ? Math.abs(blink / 0.15 - 1) : 1 };
if (next.gx !== s.gx || next.gy !== s.gy || next.open !== s.open || next.focus !== s.focus) this.setState(next);
}, 50);
}
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
const s = this.state;
${vals}
return { ...base, follow: (e) => { const r = e.currentTarget.getBoundingClientRect(); this.seen = { x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.2)), y: Math.max(-0.6, Math.min(0.6, ((e.clientY - r.top) / r.height - 0.45) * 1.6)), at: performance.now() } } };
}
}
`);
const settled = crowd([LIGHT, NEXT, DARK, DEEP], [down, down, down, down]).map((f, i) => `<div style="position: absolute; inset: 0; opacity: {{lit${i}}}">${f}</div>`).join('');
// The light itself: sparse dots on the grid, seen only inside the circle.
const dust = `<pre style="position: absolute; left: 0; top: 0; margin: 0; font: 600 12px/10px Inconsolata, monospace; color: #6e6e6e">${Array.from({ length: 72 }, (_, j) => j % 2 ? '' : (j % 4 ? '  ' : '') + '.   '.repeat(53).trimEnd()).join('\n')}</pre>`;
out.Approach = script(page('Someone walks up', [logo, bestToday, `<div style="position: absolute; inset: 0; visibility: {{eyeOn}}">${eye}</div>${settled}<div aria-hidden="true" style="position: absolute; inset: 0; clip-path: {{spot}}">${dust}${crowd([W, B, W, B], [down, down, down, down]).join('')}</div>`, tab('{{words}}', 'Main.dc.html', { breath: '{{breath}}' }).replace('<svg aria-hidden="true"', '<svg aria-hidden="true" style="opacity: {{hand}}"')].join('\n')), `class Component extends DCLogic {
state = { t: 0 };
componentDidMount() {
const still = matchMedia('(prefers-reduced-motion: reduce)'), start = performance.now();
this.timer = setInterval(() => { const t = still.matches ? 5 : ((performance.now() - start) / 1000) % 8.5; if (t !== this.state.t) this.setState({ t }) }, 50);
}
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
// 0 to 2.4 s it finds and follows someone, then two quick blinks, loading, and a light that goes from figure to figure. Whoever it has found stays.
const t = this.state.t, clamp = (v) => Math.max(0, Math.min(1, v)), wink = (at) => t > at && t < at + 0.24 ? Math.abs((t - at) / 0.12 - 1) : 1;
const s = { gx: t < 0.6 ? 0.7 : -0.95 + clamp((t - 0.8) / 1.5) * 0.95 + (t < 0.8 ? (0.8 - t) * 5 : 0), gy: 0.12 * clamp(t - 0.8), focus: clamp((t - 0.8) / 0.3), open: t > 2.9 ? clamp(1 - (t - 2.9) / 0.12) : Math.min(wink(2.35), wink(2.62)) };
${vals}
const stops = [[124, 500, 150], [430, 370, 215], [858, 390, 205], [1164, 505, 145]], T0 = 3.75, STEP = 0.46, p = (t - T0) / STEP, n = Math.max(0, Math.min(3, Math.floor(p))), ease = (v) => v * v * (3 - 2 * v);
const from = stops[n], to = stops[Math.min(3, n + 1)], go = n < 3 ? ease(clamp((p - n - 0.3) / 0.7)) : 0, mix = (i) => from[i] + (to[i] - from[i]) * go;
const size = p < 0 || p > 4 ? 0 : mix(2) * Math.min(1, clamp(p / 0.35), clamp((4 - p) / 0.4)), found = (i) => p > i + 0.1 ? 1 : 0;
return { ...base, eyeOn: t < 3.7 ? 'visible' : 'hidden', spot: 'circle(' + size.toFixed(1) + 'px at ' + mix(0).toFixed(1) + 'px ' + mix(1).toFixed(1) + 'px)', lit0: found(1), lit1: found(2), lit2: found(0), lit3: found(3), words: t < 2.95 ? 'Come closer' : p < 4 ? 'loading' + '.'.repeat(1 + Math.floor((t - 2.95) / 0.28) % 3) : 'Raise a hand to play', hand: p < 4 ? 0 : 1, breath: t < 2.95 || p >= 4 ? 'breathe' : 'none' };
}
}
`);
out.Joining = page('Joining', [logo, one({ x: 366, y: 244, s: 1.1, ...ask }), two({ x: 914, y: 244, s: 1.1, ...ask }, { ghost: true, name: 'empty place for player 2' }), tab('Player 2, raise a hand', 'Round1.dc.html', { count: '4' })].join('\n'));
const field = [goals, one(p1), two(p2), falling.replace('left: 251px; top: 49px', 'left: 311px; top: 49px').replace('left: 1089px; top: 109px', 'left: 1049px; top: 109px'), dot(200, 232, 36, '4'), dot(656, 262, 19)];
const live = (p: string, body: string) => p.replace(/class Component[\s\S]*?\n}\n/, () => body).replace('body{margin:0', '.roll{transition:transform .55s cubic-bezier(.2,.85,.25,1)}@media (prefers-reduced-motion:reduce){.roll{transition:none}}body{margin:0');
// A round opens with its name, then a small frame shows what is new in it. Letters rise from behind an edge, one after the other (the shelf's mask rise).
const SLOTS = 22;
const letters = (id: string, size: number, top: number) => `<div aria-hidden="true" style="position: absolute; left: 0; right: 0; top: ${top}px; display: flex; justify-content: center; font-size: ${size}px; line-height: ${Math.round(size * 1.24)}px; font-weight: 700; letter-spacing: -0.01em">${Array.from({ length: SLOTS }, (_, i) => `<span style="display: block; overflow: hidden; white-space: pre"><span style="display: block; transform-origin: 0 100%; transform: {{${id}m${i}}}">{{${id}c${i}}}</span></span>`).join('')}</div>`;
const mini = (hole: string, c: string) => `<pre aria-hidden="true" style="position: absolute; left: 0; top: 0; margin: 0; font: 600 8px/7px Inconsolata, monospace; color: ${c}">{{${hole}}}</pre>`;
const sides = one({ x: 164, y: 330, s: .86, ...down, turn: 1 }, { color: LIGHT }) + two({ x: 1116, y: 330, s: .86, ...down, turn: -1 }, { color: NEXT });
const intro = (n: number, next: string, steps: [string, string][]) => script(page('Round ' + n, [logo, sides, letters('a', 144, 236), `<div role="img" aria-label="${steps.map(s => s[1]).join('. ')}" style="position: absolute; left: 380px; top: 88px; width: 520px; height: 322px; overflow: hidden; border-radius: 20px; background: #121212; opacity: {{open}}; transform: {{grow}}"><svg aria-hidden="true" width="520" height="322" style="position: absolute; left: 0; top: 0" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="{{trail}}" stroke="#5a5a5a" stroke-width="5"></path><path d="{{lines}}" stroke="${W}" stroke-width="3.5"></path></svg>${mini('white', W)}${mini('blue', B)}<div style="position: absolute; left: 0; top: 113px; width: 5px; height: 120px; border-radius: 0 3px 3px 0; background: ${W}"></div><div style="position: absolute; right: 0; top: 113px; width: 5px; height: 120px; border-radius: 3px 0 0 3px; background: ${B}"></div><div style="position: absolute; left: 0; top: 0; width: 60px; height: 60px; border-radius: 50%; background: ${W}; color: #0a0a0a; display: grid; place-items: center; font-size: 32px; line-height: 1; font-weight: 700; transform: {{ball}}">{{value}}</div><svg width="40" height="22" viewBox="0 0 76 42" style="position: absolute; left: 0; top: 0; transform: {{crown}}"><path fill="${W}" d="M4 6L20 20L38 4L56 20L72 6V38H4Z"></path></svg><div style="position: absolute; left: 20px; top: 153px; font-size: 32px; line-height: 40px; font-weight: 700">{{gain}}</div></div>`, letters('b', 44, 440), tab('Raise a hand to skip', next)].join('\n')), `${tutorial.toString()}
class Component extends DCLogic {
state = { t: 0 };
componentDidMount() { const still = matchMedia('(prefers-reduced-motion: reduce)'), start = performance.now(); this.timer = setInterval(() => this.setState({ t: still.matches ? 3.6 : (performance.now() - start) / 1000 }), 33); }
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
const steps = ${JSON.stringify(steps)}, title = 'Round ${n}', TITLE = 1.7, GAP = 0.35;
const total = steps.reduce((sum, s) => sum + tutorial(s[0], 0).length + GAP, TITLE) + 0.6; let t = this.state.t % total, at = TITLE, step = 0;
while (step < steps.length - 1 && t > at + tutorial(steps[step][0], 0).length + GAP) { at += tutorial(steps[step][0], 0).length + GAP; step++ }
const own = t - at, d = tutorial(steps[step][0], Math.max(0, own)), clamp = (v) => Math.max(0, Math.min(1, v)), out = {};
const word = (id, text, since, until) => { for (let i = 0; i < ${SLOTS}; i++) { const rise = 1 - Math.pow(1 - clamp((since - i * 0.032) / 0.62), 4), leave = Math.pow(clamp((until + 0.26) / 0.26), 3); out[id + 'c' + i] = text[i] || ''; out[id + 'm' + i] = 'translateY(' + ((1 - rise) * 110 - leave * 110).toFixed(1) + '%) rotate(' + ((1 - rise) * 9).toFixed(1) + 'deg)' } };
word('a', title, t - 0.1, t - TITLE + 0.05); word('b', steps[step][1], own - 0.1, own - d.length - GAP + 0.05);
const open = clamp((t - TITLE) / 0.28) * (1 - clamp((t - total + 0.4) / 0.25)), b = d.ball, c = d.crown;
return { ...out, white: d.white, blue: d.blue, lines: d.lines || 'M0 0', trail: d.trail || 'M0 0', value: b.n, gain: d.gain, open, grow: 'scale(' + (0.96 + 0.04 * open).toFixed(3) + ')', ball: 'translate(' + (b.x - 30).toFixed(1) + 'px, ' + (b.y - 30).toFixed(1) + 'px) scale(' + (b.r / 30).toFixed(3) + ')', crown: 'translate(' + (c.x - 20).toFixed(1) + 'px, ' + (c.y - 18).toFixed(1) + 'px) rotate(' + c.turn.toFixed(1) + 'deg) scale(' + c.on + ')' };
}
}
`);
out.Round1 = intro(1, 'Game.dc.html', [['swat', 'Swat it to your side'], ['hold', 'Hold it to grow it']]);
out.Round2 = intro(2, 'Game.dc.html', [['crown', 'Take the crown']]);
out.Round3 = intro(3, 'Last.dc.html', [['bomb', 'Push the bomb away']]);
out.Game = live(page('Game', [...field, corner(0, wheel('a1') + wheel('a0'), 'player 1 score') + corner(1, wheel('b1') + wheel('b0'), 'player 2 score'), wins(1, 0), seconds('{{left}}', 'Last.dc.html')].join('\n')), `class Component extends DCLogic {
state = { t: 0 };
componentDidMount() { const start = performance.now(); this.timer = setInterval(() => { const t = Math.floor((performance.now() - start) / 100) / 10 % 10; if (t !== this.state.t) this.setState({ t }) }, 50); }
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
${POINTS}
const t = this.state.t, a = total(t, 0), b = total(t, 1), at = (n) => 'translateY(' + -96 * n + 'px)';
return { a1: at(Math.floor(a / 10)), a0: at(a), b1: at(Math.floor(b / 10)), b0: at(b), left: 27 - Math.floor(t) };
}
}
`);
out.GameFlip = live(page('Game, paper scoreboard', [...field, corner(0, card('a1', W) + card('a0', W), 'player 1 score') + corner(1, card('b1', B) + card('b0', B), 'player 2 score'), seconds('{{left}}', 'Last.dc.html')].join('\n')), `class Component extends DCLogic {
state = { t: 0 };
componentDidMount() { const start = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)'); this.timer = setInterval(() => { const t = ((performance.now() - start) / 1000) % 10; this.setState({ t: still.matches ? Math.floor(t) + 0.9 : t }) }, 33); }
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
${POINTS}
const t = this.state.t, FLIP = 0.32, out = { left: 27 - Math.floor(t) };
[['a', 0], ['b', 1]].forEach(([n, side]) => {
const last = plays.filter((p) => p[1] === side && p[0] <= t).pop(), now = total(t, side), old = last ? now - last[2] : now, part = last ? Math.min(1, (t - last[0]) / FLIP) : 1;
[['1', 10], ['0', 1]].forEach(([d, unit]) => {
const next = Math.floor(now / unit) % 10, was = Math.floor(old / unit) % 10, p = next === was ? 1 : part;
out[n + d + 'New'] = next; out[n + d + 'Old'] = p === 1 ? next : was;
out[n + d + 'Fall'] = 'perspective(400px) rotateX(' + -90 * Math.min(1, p * 2) + 'deg)'; out[n + d + 'Land'] = 'perspective(400px) rotateX(' + 90 * (1 - Math.max(0, p * 2 - 1)) + 'deg)';
});
});
return out;
}
}
`);
out.Last = page('Last seconds', [goals, one({ ...p1, ...high }), two(p2), crown(398, 152), dot(672, 226, 62, '8'), still('20', '14'), wins(1, 1), seconds('5', 'Posing.dc.html')].join('\n'));
out.Faces = page('Expressions', (['smile', 'laugh', 'surprise', 'wink', 'straight'] as const).map((name, i) => { const top = i < 3, p: Pose = { x: top ? 230 + i * 410 : 435 + (i - 3) * 410, y: top ? 158 : 518, s: 1.85, ...down }, o: O = { ...FINE, face: FACES[name], name, h: top ? 344 : 704 }; return i % 2 ? two(p, o) : one(p, o) }).join('\n'));
out.Posing = page('Posing', [one(poseA, { ...FINE, face: FACES.surprise }), two(poseB, { ...FINE, face: FACES.laugh }), tab('Hold your pose', 'Strip.dc.html', { count: '2' })].join('\n'));
const { qrCode } = await import('file:///' + repo.replace(/\\/g, '/') + '/src/data/qr.ts') as { qrCode(t: string): boolean[][] };
const frames: [Pose, Pose, O?, O?][] = [[p1, p2], [{ ...p1, ...high }, p2], [poseA, poseB, { ...FINE, face: FACES.surprise }, { ...FINE, face: FACES.laugh }], [{ ...poseA, x: 440, turn: .9 }, { ...poseB, x: 850, turn: -.9 }, { ...FINE, face: FACES.wink }, { ...FINE, face: FACES.smile }]];
const strip = (x: number, y: number, w: number) => { const fw = w - 28, fh = Math.round(fw * .62), k = fw / 900;
  const f = frames.map(([m, n, fa, fb], i) => `<div style="position: absolute; left: 14px; top: ${14 + i * (fh + 8)}px; width: ${fw}px; height: ${fh}px; overflow: hidden; background: #000000"><div style="position: absolute; left: ${-190 * k}px; top: ${-60 * k}px; width: 1280px; height: 720px; transform: scale(${k}); transform-origin: 0 0; -webkit-text-stroke: 1px">${one(m, fa ?? {})}${two(n, { color: '#a7a1ff', ...fb })}</div></div>`).join(''), h = 14 + 4 * (fh + 8) + 46;
  return { h, html: `<div aria-label="photo strip" style="position: absolute; left: ${x}px; top: ${y}px; width: ${w}px; height: ${h}px; background: ${W}; color: #000000">${f}<div style="position: absolute; left: 14px; right: 14px; bottom: 14px; display: flex; justify-content: space-between; align-items: center; font-size: 26px; line-height: 1; font-weight: 700"><span>20</span>${sign(89, 22, '#000000')}<span>14</span></div></div>` } };
const code = (x: number, y: number, size: number) => { const q = qrCode('sparks. layout sample'), n = q.length; let d = ''; q.forEach((r, j) => r.forEach((v, i) => { if (v) d += `M${i} ${j}h1v1h-1z` })); return `<svg role="img" aria-label="code to scan" style="position: absolute; left: ${x}px; top: ${y}px; background: ${W}; border-radius: 20px" width="${size}" height="${size}" viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges"><path fill="#000000" d="${d}"></path></svg>` };
const st = strip(112, 28, 252), ph = strip(58, 24, 274);
// Confetti, once, for the finished match. It lies behind the strip, the code and the scores.
const confetti = `<svg aria-hidden="true" width="1280" height="720" style="position: absolute; left: 0; top: 0; pointer-events: none"><path d="{{c0}}" fill="${W}"></path><path d="{{c1}}" fill="${B}"></path><path d="{{c2}}" fill="#5f58c4"></path></svg>`;
out.Strip = script(page('Strip', [confetti, st.html, today(888, 180), code(476, 158, 296), tab('Scan to save', 'Main.dc.html', { w: 296, icon: false, at: 'left: 476px; top: 478px' })].join('\n')), `class Component extends DCLogic {
state = { t: 0 };
componentDidMount() { if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.setState({ t: 99 }); return } const start = performance.now(); this.timer = setInterval(() => this.setState({ t: (performance.now() - start) / 1000 % 10 }), 33); }
componentWillUnmount() { clearInterval(this.timer); }
renderVals() {
// Two bursts from the lower corners. Every piece follows a fixed curve: thrown up, slowed by the air, then drifting down while it turns.
const t = this.state.t - 0.3, paths = ['', '', '']; if (t < 0 || t > 7) return { c0: 'M0 0', c1: 'M0 0', c2: 'M0 0' };
const rnd = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }, K = 1.7, FALL = 175, slow = (1 - Math.exp(-K * t)) / K;
for (let i = 0; i < 120; i++) { const side = i % 2 ? 1 : -1, up = 900 + rnd(i) * 1250, out = 120 + rnd(i + 200) * 1150, size = 5 + rnd(i + 400) * 5, spin = rnd(i + 600) * 6 + t * (2 + rnd(i + 800) * 4);
const x = 640 + side * (670 - out * slow) + Math.sin(t * 2.2 + i) * 14 * Math.min(1, t), y = 740 - (up + FALL) * slow + FALL * t; if (y > 735) continue;
const a = spin * 0.6, w = size * Math.cos(spin * 1.7), l = size * 1.7, ax = Math.cos(a) * w, ay = Math.sin(a) * w, bx = -Math.sin(a) * l / 2, by = Math.cos(a) * l / 2;
paths[i % 5 < 2 ? 0 : i % 5 < 4 ? 1 : 2] += 'M' + [[x - ax - bx, y - ay - by], [x + ax - bx, y + ay - by], [x + ax + bx, y + ay + by], [x - ax + bx, y - ay + by]].map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z' }
return { c0: paths[0] || 'M0 0', c1: paths[1] || 'M0 0', c2: paths[2] || 'M0 0' };
}
}
`);
out.Phone = page('Strip on a phone', [ph.html, `<a href="Strip.dc.html" style="position: absolute; left: 16px; right: 16px; bottom: 16px; height: 56px; display: grid; place-items: center; border-radius: 20px; background: ${W}; color: #000000; font-size: 20px; font-weight: 700; text-decoration: none">Save strip</a>`].join('\n'), 390, 844);
fs.rmSync(path.join(root, 'project'), { recursive: true, force: true }); fs.mkdirSync(path.join(root, 'project'));
for (const [n, h] of Object.entries(out)) fs.writeFileSync(path.join(root, 'project', n + '.dc.html'), h);
console.log('strip', st.h, 'phone', ph.h, Object.entries(out).map(([n, h]) => n + ' ' + (h.length / 1000 | 0) + 'k').join(', '));

const c = JSON.parse(fs.readFileSync(path.join(root, 'canvas-old.json'), 'utf8'));
for (const n of ['HomeB', 'GameB']) { delete c.boards[n + '.dc.html']; c.order = c.order.filter((x: string) => x !== n + '.dc.html') }
c.notes.r2.text = 'Home, before a game';
const row = [['Empty', 'Nobody there'], ['Approach', 'Someone walks up'], ['HomeIdle', 'First two in frame'], ['HomeBack', 'Someone at the back raises a hand']]; row.forEach(([n, title], i) => { c.boards[n + '.dc.html'] = { x: 1360 * i, y: 1180, w: 1280, h: 720, title, is_interactive: true }; if (!c.order.includes(n + '.dc.html')) c.order.push(n + '.dc.html') });
const say = (id: string, x: number, y: number, text: string) => { c.notes[id] = { x, y, w: 460, text, fill: 'gray' } };
say('n1', 0, 760, 'People on the left are white, on the right blue, as they would be in the game. Brightest is selected, then next in line, then everyone else.');
say('n2', 1360, 760, 'The empty place shows what to do. The computer joins when the count ends.');
say('n3', 2720, 760, 'Scores sit on their own side and roll forward, further for more points. The bars show rounds won. The tab is a small nameplate with the timer. 4 is an ember being held.');
[1, 2, 3].forEach((n, i) => { c.boards['Round' + n + '.dc.html'] = { x: 1360 * i, y: 2380, w: 1280, h: 720, title: 'Round ' + n, is_interactive: true }; if (!c.order.includes('Round' + n + '.dc.html')) c.order.push('Round' + n + '.dc.html') });
c.notes.r4 = { x: 0, y: 2130, text: 'Best of three: each round shows what is new', kind: 'title1', maxW: 4000 };
say('n13', 0, 3140, 'Each round opens like this. The demo figure crouches, leaps and smashes the spark. It moves on springs like a tracked person: hands lead, shoulders and head follow. A raised hand skips it.'); say('n14', 1360, 3140, 'Round 2 adds the crown. Hit the leader and it is yours.'); say('n15', 2720, 3140, 'Round 3 is only played at one all. The bomb pays the side it is not over.');
c.boards['GameFlip.dc.html'] = { x: 4080, y: 2380, w: 1280, h: 720, title: 'Game, paper scoreboard', is_interactive: true }; if (!c.order.includes('GameFlip.dc.html')) c.order.push('GameFlip.dc.html');
c.notes.r3 = { x: 4080, y: 2130, text: 'Another score animation', kind: 'title1', maxW: 1280 };
say('n11', 4080, 3140, 'The same points on a paper flip board, to compare with 3 Game.');
c.boards['Faces.dc.html'] = { x: 5440, y: 1180, w: 1280, h: 720, title: 'Expressions' }; if (!c.order.includes('Faces.dc.html')) c.order.push('Faces.dc.html');
say('n6', 6800, 760, 'Confetti bursts once when the strip appears, behind everything, so the code stays easy to scan. Best scores today. The two who just played read "You", each in their own color. The best three also show at the top right of Home, and both lists stay hidden until the first game of the day.');
say('n5', 5440, 760, 'The view moves in, and the figures get a face for the first time, copied from the real expression.');
say('n12', 5440, 1940, 'Emoticons fitted to the head: left out of its own characters and wrapped around its curve. They follow the real face and only appear in the photo booth.');
say('n7', 0, 1940, 'Move the pointer over it: the eye locks on and narrows, as it will for people far away. Left alone, it looks around.');
say('n8', 1360, 1940, 'It follows someone coming closer, blinks twice and loads for a moment. Then a light goes from figure to figure, and whoever it has found stays.'); say('n10', 2720, 1940, 'The first two in frame are brighter: one white, one blue. Everyone else is dark grey or dark blue. The tab breathes slightly while it waits, and stops when a hand goes up.');
say('n9', 4080, 1940, 'A raised hand wins over who came first. This person is selected and the other blue one steps back.');
fs.writeFileSync(path.join(root, 'project', 'canvas.json'), JSON.stringify(c, null, 1));
