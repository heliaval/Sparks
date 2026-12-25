// The tutorial: small character figures that move like tracked people. Everything follows from t, so it can be drawn at any moment.
// Hands are pulled toward targets by springs, which gives wind-up, overshoot and settling. Trunk and head follow later and less.
// Jumps are exaggerated on purpose: a crouch, a leap, a held moment on impact, a soft landing.
export function tutorial(kind, t) {
  var W = 130, H = 46, CW = 4, CH = 7, TOP = 35, TAU = Math.PI * 2;
  // Keys: moment, x, y, speed. Jumps: start of the crouch, take-off, time in the air, height.
  var CLIPS = {
    swat: { length: 3.2, figures: [{ x: 292, y: 88, s: 0.36, jumps: [[0.35, 0.72, 0.7, 130]], l: [[0, -100, 320], [0.4, -150, 330, 1.8], [0.74, -168, -10, 2.4], [1.06, -150, 210, 2.2], [1.7, -100, 320, 1.3]], r: [[0, 100, 320], [0.4, 150, 330, 1.8], [0.74, 176, -96, 2.6], [1.0, -96, -84, 3.6], [1.32, -70, 190, 2.2], [1.9, 100, 320, 1.3]] }] },
    hold: { length: 5, figures: [{ x: 300, y: 88, s: 0.36, jumps: [[3.05, 3.36, 0.62, 92]], l: [[0, -100, 320], [0.5, -128, 270, 1.3], [2.9, -150, 300, 1.8], [3.36, -170, 0, 2.4], [3.75, -140, 230, 2], [4.3, -100, 320, 1.3]], r: [[0, 100, 320], [0.25, 126, -60, 1.9], [1.1, 124, 0, 3.6], [1.34, 126, -46, 1.9], [1.85, 128, -26, 2.6], [2.5, 130, -8, 2.6], [3.0, 176, 60, 2.2], [3.36, 180, -60, 2.8], [3.58, -100, -66, 3.5], [3.95, -60, 200, 2], [4.5, 100, 320, 1.3]] }] },
    crown: { length: 4.1, figures: [{ x: 138, y: 88, s: 0.36, jumps: [[0.35, 0.68, 0.66, 125]], l: [[0, -100, 320], [0.4, -150, 320, 1.8], [0.7, -176, 20, 2.4], [1.1, -140, 230, 2], [1.8, -100, 320, 1.3]], r: [[0, 100, 320], [0.4, 60, 330, 1.8], [0.7, 20, -110, 2.6], [0.96, 240, -50, 3.6], [1.35, 150, 200, 2], [2.3, 100, 320, 1.3], [2.6, 116, -76, 2], [3.4, 100, 320, 1.3]] }, { x: 386, y: 88, s: 0.36, hit: 1.5, jumps: [[1.5, 1.54, 0.42, 60]], l: [[0, -100, 320], [1.52, -196, 40, 3], [2.0, -190, 200, 2], [2.4, -56, -46, 2.2], [3.4, -100, 320, 1.2]], r: [[0, 100, 320], [1.52, 200, 20, 3], [2.0, 190, 190, 2], [2.42, 58, -42, 2], [3.4, 100, 320, 1.2]] }] },
    bomb: { length: 5.2, figures: [{ x: 134, y: 92, s: 0.36, jumps: [[0.35, 0.68, 0.66, 130], [3.85, 4.0, 0.5, 90]], l: [[0, -100, 320], [0.4, -40, 330, 1.8], [0.7, 0, 30, 2.4], [0.98, 226, -20, 3.2], [1.5, -100, 300, 1.8], [3.7, -140, -90, 2.6], [4.7, -100, 320, 1.3]], r: [[0, 100, 320], [0.4, 60, 330, 1.8], [0.7, 50, 10, 2.4], [0.98, 246, -50, 3.2], [1.5, 100, 300, 1.8], [3.7, 140, -90, 2.6], [4.7, 100, 320, 1.3]] }, { x: 392, y: 92, s: 0.36, hit: 3.6, jumps: [[1.7, 2.0, 0.6, 110]], l: [[0, -100, 320], [1.75, -40, 320, 1.8], [2.0, -30, -20, 2.4], [2.25, -210, -70, 3.2], [2.8, -110, 280, 1.6], [3.62, -190, 90, 2.6], [4.4, -100, 340, 1.2]], r: [[0, 100, 320], [1.75, 140, 320, 1.8], [2.02, 170, 10, 2.4], [2.8, 110, 300, 1.6], [3.62, 200, 70, 2.6], [4.4, 100, 340, 1.2]] }] },
  };
  var clip = CLIPS[kind], raw = t = Math.min(t, clip.length);
  var wander = function (time, seed) { return Math.sin(time * 1.7 + seed) * 0.5 + Math.sin(time * 2.9 + seed * 2.3) * 0.3 + Math.sin(time * 5.3 + seed * 4.1) * 0.2 };
  // Height of the whole body, how deep the knees bend, and whether the feet are off the ground.
  var leap = function (f, time) { var up = 0, bend = 0, air = 0; (f.jumps || []).forEach(function (j) { var p = (time - j[1]) / j[2]; if (time > j[0] && p <= 0) bend = Math.max(bend, 78 * Math.sin(Math.min(1, (time - j[0]) / (j[1] - j[0]) * 1.25) * Math.PI / 2)); else if (p > 0 && p < 1) { up = j[3] * 4 * p * (1 - p); air = Math.sin(p * Math.PI); bend = 78 * Math.max(0, 1 - p * 9) } else if (p >= 1) { var q = time - j[1] - j[2]; bend += 74 * Math.exp(-q * 5.5) * Math.abs(Math.cos(q * 7)) } }); return { up: up, bend: bend, air: air } };
  // Moves one figure from the start of the clip to a moment.
  var move = function (f, end) {
    var a = { lx: f.l[0][1], ly: f.l[0][2], rx: f.r[0][1], ry: f.r[0][2], bx: 0, by: 0, hx: 0, hy: 0 }, v = { lx: 0, ly: 0, rx: 0, ry: 0, bx: 0, by: 0, hx: 0, hy: 0 }, dt = 1 / 120;
    var at = function (keys, time) { var k = keys[0]; for (var i = 0; i < keys.length; i++) if (keys[i][0] <= time) k = keys[i]; return k };
    var pull = function (n, to, hz, damp) { var w = TAU * hz; v[n] += (w * w * (to - a[n]) - 2 * damp * w * v[n]) * dt; a[n] += v[n] * dt };
    for (var time = 0; time < end; time += dt) { var l = at(f.l, time), r = at(f.r, time);
      pull('lx', l[1], l[3] || 1, 0.74); pull('ly', l[2], (l[3] || 1) * 0.92, 0.7); pull('rx', r[1], r[3] || 1, 0.74); pull('ry', r[2], (r[3] || 1) * 0.92, 0.7);
      var knock = f.hit && time > f.hit && time < f.hit + 0.2 ? 130 : 0;
      pull('bx', (a.lx + a.rx) * 0.13 + knock * 0.6, 1.5, 0.8); pull('by', (640 - a.ly - a.ry) * 0.022, 1.7, 0.75);
      pull('hx', a.bx * 1.25 + (a.lx + a.rx) * 0.05 + knock, 1.25, 0.62); pull('hy', a.by * 0.6 + Math.abs(v.bx) * 0.012, 1.4, 0.7) }
    var q = f.x; a.lx += wander(end, q) * 5; a.ly += wander(end, q + 1) * 5; a.rx += wander(end, q + 2) * 5; a.ry += wander(end, q + 3) * 5;
    a.bx += wander(end * 0.6, q + 4) * 5; a.by += Math.sin(end * 1.9) * 2.2; a.hx += wander(end * 0.7, q + 5) * 6 + a.bx * 0.2; a.hy += Math.sin(end * 1.9 - 0.5) * 1.6;
    var j = leap(f, end), drop = j.bend - j.up; a.by += drop; a.hy += drop * 1.04 - j.air * 8; a.ly += drop * 0.9; a.ry += drop * 0.9; a.foot = 545 - j.up - j.air * 46; a.air = j.air;
    return a };
  var hand = function (f, side, time) { var a = move(f, time); return [f.x + a[side + 'x'] * f.s, f.y + a[side + 'y'] * f.s] };
  var memo = tutorial.memo || (tutorial.memo = {});
  var when = function (f, side, from, test) { var key = kind + side + from; if (!(key in memo)) memo[key] = search(f, side, from, test); return memo[key] };
  var search = function (f, side, from, test) { for (var time = from; time < clip.length; time += 1 / 60) if (test(move(f, time)[side + 'x'])) return time; return clip.length };
  // A body as round shapes, lit from the upper left, drawn in characters.
  var paint = function (f, marks) { var a = move(f, t), set = marks ? " `'.-~:^+=<7?%5$&#" : " `'.-~ri*1IZUO08MB", shapes = [];
    var add = function (x1, y1, x2, y2, r1, r2, tone, z) { shapes.push([f.x + x1 * f.s, f.y + y1 * f.s, f.x + x2 * f.s, f.y + y2 * f.s, r1 * f.s, r2 * f.s, tone, z * f.s]) };
    var hip = 322 + a.by * 0.92 - a.air * 14; add(a.bx, 172 + a.by, a.bx * 0.5, hip - 20, 84 - a.air * 6, 62, 0.6, -20);
    [-1, 1].forEach(function (d) { var x1 = a.bx * 0.5 + d * 34, y1 = hip, x2 = d * (56 + a.air * 10) + a.bx * 0.1, y2 = a.foot + (d < 0 ? a.air * 34 : 0), dx = x2 - x1, dy = y2 - y1, n = Math.min(Math.hypot(dx, dy), 238), k = Math.sqrt(Math.max(0, 120 * 120 - n * n / 4)), kx = (x1 + x2) / 2 + d * k * 0.8, ky = (y1 + y2) / 2 - k * 0.2; add(x1, y1, kx, ky, 38, 29, 0.5, -30); add(kx, ky, x2, y2, 29, 21, 0.5, -26); add(x2, y2, x2 + d * 20, y2 + 4, 21, 17, 0.62, -22) }); add(a.bx - 62, 122 + a.by, a.bx + 62, 122 + a.by, 34, 34, 0.6, 0); add(a.hx, 34 + a.hy, a.bx, 98 + a.by, 24, 27, 0.62, 2); add(a.hx, -14 + a.hy, a.hx * 1.04, 16 + a.hy, 45, 38, 1.05, 12);
    [['l', -1], ['r', 1]].forEach(function (p) { var hx = a[p[0] + 'x'], hy = a[p[0] + 'y'], raise = Math.max(0, 120 + a.by - hy) * 0.1, sx = a.bx + p[1] * 74, sy = 122 + a.by - raise, U = 104, F = 112;
      var dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1, n = Math.min(d, U + F - 2); hx = sx + dx / d * n; hy = sy + dy / d * n;
      var c = (U * U + n * n - F * F) / (2 * U * n), b = Math.acos(Math.max(-1, Math.min(1, c))), g = Math.atan2(dy, dx), e1 = [sx + Math.cos(g + b) * U, sy + Math.sin(g + b) * U], e2 = [sx + Math.cos(g - b) * U, sy + Math.sin(g - b) * U];
      var e = e1[1] + e1[0] * p[1] * 0.7 > e2[1] + e2[0] * p[1] * 0.7 ? e1 : e2;
      add(sx, sy, e[0], e[1], 29, 22, 0.6, 14); add(e[0], e[1], hx, hy, 22, 17, 0.64, 26); add(hx, hy, hx + (hx - e[0]) * 0.12, hy + (hy - e[1]) * 0.12, 28, 24, 1.05, 34) });
    var lum = [], i, j; for (j = 0; j < H; j++) for (i = 0; i < W; i++) { var x = i * CW + 2.5, y = j * CH + 4 - TOP, best = -1e9, v = -1;
      for (var k = 0; k < shapes.length; k++) { var q = shapes[k], vx = q[2] - q[0], vy = q[3] - q[1], u = Math.max(0, Math.min(1, ((x - q[0]) * vx + (y - q[1]) * vy) / (vx * vx + vy * vy || 1))), px = x - q[0] - vx * u, py = y - q[1] - vy * u, r = q[4] + (q[5] - q[4]) * u, m = px * px + py * py;
        if (m < r * r) { var z = Math.sqrt(r * r - m); if (z + q[7] > best) { best = z + q[7]; v = (0.1 + 0.95 * Math.max(0, (-0.36 * px - 0.38 * py + 0.85 * z) / r)) * q[6] } } }
      lum.push(v) }
    var on = function (i, j) { return i >= 0 && j >= 0 && i < W && (j >= H || lum[j * W + i] >= 0) ? 1 : 0 }, rows = [];
    for (j = 0; j < H; j++) { var row = ''; for (i = 0; i < W; i++) { var w = lum[j * W + i]; if (w < 0) { row += ' '; continue }
        if (!(on(i - 1, j) && on(i + 1, j) && on(i, j - 1) && on(i, j + 1))) { var gx = on(i + 1, j - 1) + 2 * on(i + 1, j) + on(i + 1, j + 1) - on(i - 1, j - 1) - 2 * on(i - 1, j) - on(i - 1, j + 1), gy = on(i - 1, j + 1) + 2 * on(i, j + 1) + on(i + 1, j + 1) - on(i - 1, j - 1) - 2 * on(i, j - 1) - on(i + 1, j - 1);
          row += Math.abs(gx) > 2 * Math.abs(gy) ? '|' : Math.abs(gy) > 2 * Math.abs(gx) ? (gy > 0 ? '-' : '_') : gx * gy > 0 ? '/' : '\\'; continue }
        row += set[Math.max(1, Math.min(set.length - 1, Math.round(w * (set.length - 1))))] } rows.push(row.replace(/\s+$/, '')) }
    return { text: rows.join('\n'), head: [f.x + a.hx * f.s, f.y + (a.hy - 60) * f.s] } };
  var one = clip.figures[0], two = clip.figures[1], lines = '', trail = '', A, B, at, h, p, g;
  // The world holds still for a moment when something is hit.
  var strike = { swat: function () { return when(one, 'r', 1.0, function (x) { return x < 60 }) }, hold: function () { return when(one, 'r', 3.58, function (x) { return x < 60 }) }, crown: function () { return when(one, 'r', 0.96, function (x) { return x > 140 }) }, bomb: function () { return when(one, 'r', 0.98, function (x) { return x > 150 }) } }[kind]();
  if (t > strike) t = Math.max(strike, t - 0.07);
  var burst = function (x, y, since, size) { var q = since / 0.24; if (q < 0 || q > 1) return; for (var i = 0; i < 8; i++) { var w = i * Math.PI / 4 + 0.2, far = size + 26 * (1 - (1 - q) * (1 - q)), near = size + 26 * q * q; lines += 'M' + (x + Math.cos(w) * near).toFixed(1) + ' ' + (y + Math.sin(w) * near + TOP).toFixed(1) + 'L' + (x + Math.cos(w) * far).toFixed(1) + ' ' + (y + Math.sin(w) * far + TOP).toFixed(1) } };
  A = paint(one, false), B = two ? paint(two, true) : null; var ease = function (p) { p = Math.max(0, Math.min(1, p)); return p * p * (3 - 2 * p) };
  var fly = function (from, to, p, arc) { return [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p - arc * 4 * p * (1 - p)] };
  var ball = { x: 0, y: 0, r: 0, n: '' }, crown = { x: 0, y: 0, turn: 0, on: 0 }, gain = '';
  at = strike; h = hand(one, 'r', at); var follow = function (from, to, p, arc) { for (var i = 0; i < 7; i++) { var q = fly(from, to, Math.max(0, p - i * 0.045), arc); trail += (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + (q[1] + TOP).toFixed(1) } };
  if (kind === 'swat') { var from = [h[0] - 14, h[1] - 6]; p = (t - at) / 0.26; burst(from[0], from[1], raw - at, 14);
    if (t <= at) ball = { x: from[0], y: from[1] - 190 * (at - t), r: 11, n: '' }; else if (p < 1) { g = fly(from, [8, 150], p, 0); follow(from, [8, 150], p, 0); ball = { x: g[0], y: g[1], r: 11, n: '' } } if (p > 0.95) gain = '+1' }
  if (kind === 'hold') { var land = 1.08, pop = function (s) { return t > s ? Math.exp(-(t - s) * 8) * 9 * Math.cos((t - s) * 20) : 0 }, r = 11 + 7 * ease((t - 1.85) / 0.14) + 8 * ease((t - 2.5) / 0.14) + pop(1.85) + pop(2.5); p = (t - at) / 0.3; from = [h[0], h[1] - 34]; burst(from[0], from[1], raw - at, 28);
    if (t < land) { g = hand(one, 'r', land); ball = { x: g[0], y: g[1] - 22 - 190 * (land - t), r: 11, n: '' } } else if (t <= at) { g = hand(one, 'r', t); ball = { x: g[0], y: g[1] - 9 - r, r: r, n: String(1 + (t > 1.85 ? 1 : 0) + (t > 2.5 ? 1 : 0)) } } else if (p < 1) { g = fly(from, [6, 150], p, 6); follow(from, [6, 150], p, 6); ball = { x: g[0], y: g[1], r: 26, n: '3' } } if (p > 0.95) gain = '+3' }
  if (kind === 'crown') { var target = [386, 64], hit = two.hit; from = [h[0] + 12, h[1] - 4]; p = (t - at) / (hit - at); burst(from[0], from[1], raw - at, 14); burst(target[0], target[1], t - hit, 16);
    if (t <= at) ball = { x: from[0], y: from[1] - 190 * (at - t), r: 11, n: '' }; else if (p < 1) { g = fly(from, target, p, 0); follow(from, target, p, 0); ball = { x: g[0], y: g[1], r: 11, n: '' } } else if (t < hit + 0.7) { p = t - hit; ball = { x: 386 + 170 * p, y: 64 - 150 * p + 520 * p * p, r: 11, n: '' } }
    p = (t - hit) / 0.95; crown = p <= 0 ? { x: B.head[0], y: B.head[1], turn: (B.head[0] - 386) * 0.5, on: 1 } : p < 1 ? (g = fly(target, A.head, ease(p), 46), { x: g[0], y: g[1], turn: -24 * Math.sin(p * Math.PI * 2) * (1 - p * 0.5), on: 1 }) : { x: A.head[0], y: A.head[1] + 5 * Math.exp(-(t - hit - 0.95) * 9) * Math.cos((t - hit) * 24), turn: 0, on: 1 } }
  if (kind === 'bomb') { var x = 262, vx = 0, back = when(two, 'l', 2.25, function (x) { return x < -120 }), end = 3.6; burst(236, 62, raw - at, 26);
    for (var s = 0; s < t; s += 1 / 120) { if (s >= at && s < at + 0.008) vx = 250; if (s >= back && s < back + 0.008) vx = -96; vx += (-1.2 * vx - (x > 410 ? 200 : 0)) / 120; x += vx / 120 } burst(x - 24, 62, t - back, 20);
    if (t < end) ball = { x: x + (t > 2.7 ? wander(t * 9, 2) * 4 : 0), y: 58 + Math.sin(t * 2.1) * 5, r: 26 + (t > end - 0.35 ? 14 * ease((t - end + 0.35) / 0.35) : 0), n: '5' }; else { gain = '+5'; burst(x, 58, t - end, 34); burst(x, 58, t - end - 0.05, 20) } }
  ball.y += TOP; crown.y += TOP;
  return { white: A.text, lines: lines, trail: trail, blue: B ? B.text : '', ball: ball, crown: crown, gain: gain, length: clip.length };
}
