// A large eye in characters. gx, gy: where it looks, -1 to 1. open: 0 shut, 1 open. focus: 0 idle, 1 locked onto someone.
// Returns the white part, the blue iris on the same grid, and the place of the spark.
export function drawEye(gx, gy, open, focus) {
  open = open * (1 - 0.2 * focus);
  var CW = 6, CH = 10, W = 160, H = 46, A = 440, set = " `'.-~ri*1IZUO08MB";
  var cx = W * CW / 2, cy = 236, ix = cx + gx * 175, iy = cy - 6 + gy * 52, squeeze = Math.sqrt(1 - gx * gx * 0.22), R = 142;
  var upper = function (x) { var u = Math.abs(x - cx) / A; return u >= 1 ? cy : cy + 26 - (206 * open + 6) * Math.pow(1 - Math.pow(u, 2.1), 0.92) + gy * 14 * (1 - u) };
  var lower = function (x) { var u = Math.abs(x - cx) / A; return u >= 1 ? cy : cy + 26 + (118 * (0.35 + 0.65 * open)) * Math.pow(1 - Math.pow(u, 2), 1.05) - 24 * (1 - open) };
  var rows = [], blue = [], hole = 58 - 16 * focus;
  for (var j = 0; j < H; j++) { var row = '', ring = '';
    for (var i = 0; i < W; i++) { var x = i * CW + 3, y = j * CH + 5, u = Math.abs(x - cx) / A;
      ring += ' '; if (u >= 1) { row += ' '; continue }
      var a = upper(x), b = lower(x), s = (upper(x + 3) - upper(x - 3)) / 6, t = (lower(x + 3) - lower(x - 3)) / 6;
      var line = function (d) { return Math.abs(d) < 0.35 ? '-' : d > 0 ? '\\' : '/' };
      if (Math.abs(y - a) <= 5 + Math.abs(s) * 3) { row += line(s); continue }
      if (Math.abs(y - b) <= 5 + Math.abs(t) * 3) { row += line(t); continue }
      if (u < 0.86 && Math.abs(y - (a - 34 * (1 - u * 0.7))) < 5) { row += '.'; continue }
      if (y < a || y > b) { row += ' '; continue }
      var dx = (x - ix) / squeeze, dy = y - iy, r = Math.hypot(dx, dy), v, lid = Math.min(1, (y - a) / 46);
      if (r < hole) v = 0;
      else if (r < R) { var g = Math.atan2(dy, dx), f = 0.5 + 0.5 * Math.sin(g * 23 + Math.sin(g * 7) * 2.2); v = (0.62 + 0.38 * f) * (0.72 + 0.42 * Math.max(0, (dy - dx * 0.4) / R)) * (r > R - 13 ? 1.25 : 1) * (0.35 + 0.65 * lid); ring = ring.slice(0, -1) + set[Math.max(1, Math.min(set.length - 1, Math.round(v * (set.length - 1))))]; row += ' '; continue }
      else if (r < R + 11) v = 0;
      else v = (0.3 - 0.2 * u * u) * (0.25 + 0.75 * lid);
      row += set[Math.max(0, Math.min(set.length - 1, Math.round(v * (set.length - 1))))] }
    rows.push(row.replace(/\s+$/, '')); blue.push(ring.replace(/\s+$/, '')) }
  return { text: rows.join('\n'), iris: blue.join('\n'), x: ix, y: iy, shut: open < 0.3 };
}
