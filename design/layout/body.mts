// A faceless body from soft 3D shapes, lit and drawn in characters. Cells are 6 by 10 stage pixels.
export type V = [number, number, number];
/** An emoticon that belongs to the head: a few bold strokes left out of its characters, wrapped around its curve. */
type Eye = '^' | 'o' | '0' | '-' | '>' | '<';
export interface Face { eyes: [Eye, Eye]; mouth: 'u' | 'D' | 'o' | '~' }
export const FACES = {
  smile: { eyes: ['^', '^'], mouth: 'u' },
  laugh: { eyes: ['>', '<'], mouth: 'D' },
  surprise: { eyes: ['o', 'o'], mouth: 'o' },
  wink: { eyes: ['^', '-'], mouth: 'u' },
  straight: { eyes: ['0', '0'], mouth: '~' },
} satisfies Record<string, Face>;
const EYES: Record<Eye, (x: number, y: number) => boolean> = {
  '^': (x, y) => Math.abs(x) < 10.5 && Math.abs(y + 6 - Math.abs(x) * .95) < 4,
  'o': (x, y) => Math.hypot(x / 6.4, y / 6.8) < 1,
  '0': (x, y) => Math.hypot(x / 4.6, y / 7.6) < 1,
  '-': (x, y) => Math.abs(x) < 10 && Math.abs(y) < 2.9,
  '>': (x, y) => x > -9 && x < 9 && Math.abs(Math.abs(y) - (8 - x) * .55) < 3.1,
  '<': (x, y) => EYES['>'](-x, y),
};
const MOUTHS: Record<Face['mouth'], (x: number, y: number) => boolean> = {
  u: (x, y) => Math.abs(x) < 16 && Math.abs(y - 8 + (x / 16) ** 2 * 10) < 3.2,
  D: (x, y) => Math.abs(x) < 18 && y > -4 && y < -4 + 18 * Math.sqrt(1 - (x / 18) ** 2),
  o: (x, y) => Math.hypot(x / 5.6, (y - 3) / 6) < 1,
  '~': (x, y) => Math.abs(x) < 12 && Math.abs(y - 5.5 + (x / 12) ** 2 * 5) < 2.9,
};
/** Is this place on the head part of the emoticon? x is measured from the middle of the head, turn moves the face around it. */
function drawn(x: number, y: number, f: Face, turn: number) {
  const round = Math.sqrt(Math.max(200, 47 * 47 - (y + 4) * (y + 4) * .5)); if (Math.abs(x) >= round) return false;
  const a = Math.asin(x / round) * 44 - turn * 9;
  return EYES[f.eyes[0]](a + 18, y + 5) || EYES[f.eyes[1]](a - 18, y + 5) || MOUTHS[f.mouth](a, y - 21);
}
export interface Pose { x: number; y: number; s: number; l: [V, V]; r: [V, V]; open?: [boolean, boolean]; turn?: number }
export const CW = 6, CH = 10;
const LETTERS = " `'.-~ri*1IZUO08MB", MARKS = ' `\'.-~:^+=<7?%5$&#';
type Prim = { a: V; b: V; ra: number; rb: number; fz: number; k: number };
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4 };
function prims(p: Pose): Prim[] {
  const o: Prim[] = [], add = (a: V, b: V, ra: number, rb = ra, fz = 1, k = 12) => o.push({ a, b, ra, rb, fz, k });
  // Head, neck, shoulders, one straight trunk, two arms with round hands.
  const t = (p.turn ?? 0) * 9;
  add([0, -14, 0], [t * .4, 16, 4], 46, 38, 1, 14); add([t, 34, 14], [t, 38, 14], 24, 22, 1, 22);
  add([0, 40, 0], [0, 96, 0], 25, 27, 1, 16);
  add([-66, 122, 0], [66, 122, 0], 32, 32, 1, 24); add([0, 170, 0], [0, 660, 0], 92, 80, 1, 34);
  for (const [sx, arm] of [[-72, p.l], [72, p.r]] as [number, [V, V]][]) { const [e, h] = arm; add([sx, 122, 0], e, 30, 24, 1, 18); add(e, h, 24, 20, 1, 12); add(h, h, 32, 32, 1, 16) }
  return o;
}
export function render(p: Pose, o: { marks?: boolean; gain?: number; light?: V; face?: Face; cw?: number; ch?: number; ghost?: boolean; shade?: boolean; w?: number; h?: number } = {}) {
  const CW = o.cw ?? 6, CH = o.ch ?? 10, P = prims(p), W = Math.round((o.w ?? 1280) / CW), H = Math.round((o.h ?? 720) / CH), L = o.light ?? [-.34, -.36, .87], ln = Math.hypot(...L);
  const dist = (x: number, y: number, z: number) => { let d = 1e9; for (const c of P) { const vx = c.b[0] - c.a[0], vy = c.b[1] - c.a[1], vz = (c.b[2] - c.a[2]) / c.fz, px = x - c.a[0], py = y - c.a[1], pz = (z - c.a[2]) / c.fz, t = Math.max(0, Math.min(1, (px * vx + py * vy + pz * vz) / (vx * vx + vy * vy + vz * vz || 1))); d = smin(d, Math.hypot(px - vx * t, py - vy * t, pz - vz * t) - (c.ra + (c.rb - c.ra) * t), c.k) } return d };
  const lum = new Float32Array(W * H).fill(-1), set = o.marks ? MARKS : LETTERS;
  const hit = (cx: number, cy: number) => { const x = (cx - p.x) / p.s, y = (cy - p.y) / p.s; if (Math.abs(x) > 260 || y < -260) return null; let z = 90, d = 0; for (let i = 0; i < 48; i++) { d = dist(x, y, z); if (d < .6) return [x, y, z] as V; z -= Math.max(d * .68, .8); if (z < -90) return null } return null };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = hit(i * CW + 3, j * CH + 5); if (!q) continue; 
    const e = 1.2, [x, y, z] = q, n: V = [dist(x + e, y, z) - dist(x - e, y, z), dist(x, y + e, z) - dist(x, y - e, z), dist(x, y, z + e) - dist(x, y, z - e)], m = Math.hypot(...n) || 1;
    const key = Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / m / ln), rim = Math.pow(1 - Math.max(0, n[2] / m), 3), under = Math.max(0, dist(x + L[0] * 26, y + L[1] * 26, z + L[2] * 26) / 26);
    // Tone by part: head and hands bright, the rest in between. No face.
    const hand = [p.l[1], p.r[1]].some(q => Math.hypot(x - q[0], y - q[1]) < 40), tone = y < 58 && Math.abs(x) < 60 || hand ? 1.05 : .6;
    const front = o.face && y < 60 && z > 0, light = .07 + key * (.4 + .6 * Math.min(1, under)) + rim * .08;
    // A booth lights the face from the front, so the shadow side stays readable.
    lum[j * W + i] = Math.min(1, (front ? (drawn(x, y, o.face!, p.turn ?? 0) ? 0 : .52 + .48 * light) : light * tone) * (o.gain ?? 1)) }
  const rows: string[] = [];
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i < W && (j >= H || lum[j * W + i]! >= 0);
  for (let j = 0; j < H; j++) { let r = ''; for (let i = 0; i < W; i++) { const v = lum[j * W + i]!; if (v < 0) { r += ' '; continue }
      const l = on(i - 1, j), R = on(i + 1, j), u = on(i, j - 1), d = on(i, j + 1);
      if (!(l && R && u && d)) { const gx = Number(on(i + 1, j - 1)) + 2 * Number(R) + Number(on(i + 1, j + 1)) - Number(on(i - 1, j - 1)) - 2 * Number(l) - Number(on(i - 1, j + 1)), gy = Number(on(i - 1, j + 1)) + 2 * Number(d) + Number(on(i + 1, j + 1)) - Number(on(i - 1, j - 1)) - 2 * Number(u) - Number(on(i + 1, j - 1));
        r += Math.abs(gx) > 2 * Math.abs(gy) ? '|' : Math.abs(gy) > 2 * Math.abs(gx) ? (gy > 0 ? (v > .4 ? '-' : '.') : '_') : gx * gy > 0 ? '/' : '\\'; continue }
      if (o.ghost) { r += ' '; continue }
      if (o.face && v === 0) { r += ' '; continue }
      r += set[Math.max(1, Math.min(set.length - 1, Math.round(Math.pow(v, .9) * (set.length - 1))))] } rows.push(r.trimEnd()) }
  const top = rows.findIndex(r => r); let used = rows.slice(top); while (used.length && !used.at(-1)) used.pop(); const left = Math.min(...used.filter(Boolean).map(r => r.search(/\S/)));
  return { top: top * CH, left: left * CW, text: used.map(r => r.slice(left)).join('\n') };
}
