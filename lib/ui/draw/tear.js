// The tear. Her line lies in rows; each row's tape is where the sheet parts. Pulled from the loose end, the tape takes the
// strip of sheet under it, and that strip narrows to a point where the tape is leaving: the page comes off into the thread.
// Under her last row the sheet has no tape. It comes away in one piece, held at the washer: its upper edge is the tear along
// her last row, and it goes down into the bottom strip exactly as far as the hand has moved.
// The opening is one shape, top[] over bot[], and every point of it is a function of the pull alone.
import { clamp, mix, smooth } from "../engine/motion.js";

export const TAIL = 1e-4; // line.js: the last of her leaves the page as the bead seats
export const spent = (t) => (1 + TAIL) * (0.3 * t + 0.7 * t * t); // how much of her is out at pull t (line.js)
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// paper fibre, fixed to its place on the sheet: a fine ragged scale and a slower wander, about 2.5 px in all
export const fibre = (x, seed = 0) => (hash(Math.round(x / 2.3) + seed * 131) - 0.5) * 1.5 + (hash(Math.round(x / 8.5) + seed * 71 + 5) - 0.5) * 1.2;
// a slower wander still, for an edge that has no voice to follow
const wander = (x, seed = 0) => { const a = x / 46, i = Math.floor(a), u = a - i, s = u * u * (3 - 2 * u); return mix(hash(i + seed * 17), hash(i + 1 + seed * 17), s) - 0.5; };

const G = 2; // px between samples

export function sheetOf(line, L, asks, dur, stripY) {
  const P = L.page, r = P.rowH / 2, run = P.run, unit = run + Math.PI * r, a0 = P.x + r, a1 = P.x + r + run, W = L.w, n = Math.ceil(W / G) + 2;
  const SECOND = L.second, lEnd = dur * SECOND, kEnd = Math.floor(lEnd / unit), qEnd = lEnd - kEnd * unit, R = kEnd + 1;
  // her line at rest, as the engine lays it
  const f = line.frame({ pour: 1, t: 0, hold: 0, wave: null, ring: 0, cord: 0, sway: 0, drawn: dur, lights: {}, bead: L.bead, asks: asks.map((a) => ({ id: a.id, grow: a.grow ?? 1, home: 0, fall: 0, y: 0, x: 0 })), fold: L.fold, band: 0, page: 1, keeps: {} });
  const sum = Array.from({ length: R }, () => new Float64Array(n)), cnt = Array.from({ length: R }, () => new Uint16Array(n));
  for (let i = 0; i < f.count; i++) {
    const q = f.runs[i]; if (q.part !== "page" && q.part !== "ask") continue;
    for (let j = q.from; j < q.to; j++) { const l = f.s[j] * SECOND, k = Math.floor(l / unit), u = l - k * unit; if (k >= R || u > run) continue; const g = Math.round(f.x[j] / G); if (g < 0 || g >= n) continue; sum[k][g] += f.y[j]; cnt[k][g]++; }
  }
  // the loose end: the last row stops there
  const lastDir = kEnd % 2 ? -1 : 1, xL = qEnd > run ? (lastDir > 0 ? a1 : a0) : lastDir > 0 ? a0 + qEnd : a1 - qEnd;
  const rows = [];
  for (let k = 0; k < R; k++) {
    const y = new Float32Array(n).fill(NaN), lo = k === R - 1 && lastDir < 0 ? xL : a0, hi = k === R - 1 && lastDir > 0 ? xL : a1, g0 = Math.ceil(lo / G), g1 = Math.floor(hi / G), flat = P.y + r + k * P.rowH;
    for (let g = g0; g <= g1; g++) if (cnt[k][g]) y[g] = sum[k][g] / cnt[k][g];
    let prev = -1; for (let g = g0; g <= g1; g++) { if (Number.isNaN(y[g])) continue; if (prev >= 0 && g - prev > 1) for (let h = prev + 1; h < g; h++) y[h] = mix(y[prev], y[g], (h - prev) / (g - prev)); prev = g; }
    // smoothed over about fifteen of her samples (18 px), so a word's pitch bends the edge and a syllable does not
    const s = new Float32Array(n).fill(NaN); for (let g = g0; g <= g1; g++) { let t = 0, c = 0; for (let h = Math.max(g0, g - 4); h <= Math.min(g1, g + 4); h++) if (!Number.isNaN(y[h])) { t += y[h]; c++; } s[g] = c ? t / c : NaN; }
    let first = g0; while (first <= g1 && Number.isNaN(s[first])) first++; let lastG = g1; while (lastG >= g0 && Number.isNaN(s[lastG])) lastG--;
    if (first > lastG) { rows.push({ y: new Float32Array(n).fill(k === R - 1 ? NaN : flat), mean: flat, tail: flat, part: k === R - 1 }); continue; }
    // the margins carry the row's ends flat to the screen's edge; past the loose end there is no row
    for (let g = 0; g < first; g++) s[g] = k === R - 1 && lastDir < 0 ? NaN : s[first];
    for (let g = lastG + 1; g < n; g++) s[g] = k === R - 1 && lastDir > 0 ? NaN : s[lastG];
    let m = 0, c = 0; for (let g = first; g <= lastG; g++) { m += s[g]; c++; }
    rows.push({ y: s, mean: m / c, tail: lastDir > 0 ? s[lastG] : s[first] });
  }
  // the ceiling: the lowest tape over each place. Past the loose end it climbs, torn, to the row above
  const ceil = new Float32Array(n), last = rows[R - 1], above = R > 1 ? rows[R - 2] : null, ramp = Math.max(60, P.rowH * 3.2);
  for (let g = 0; g < n; g++) { const x = g * G, v = last.y[g]; if (!Number.isNaN(v)) { ceil[g] = v; continue; } const d = Math.abs(x - xL), k = above ? smooth(d / ramp) : 0; ceil[g] = mix(last.tail, above ? above.y[g] : last.tail, k) + wander(x, 3) * 5 * Math.min(1, d / 30) * (above ? 1 - k : 1); }
  // The sheet under her last row comes away `under` her line, clear of her stroke: none of her is on it, and none of her is
  // hidden by the opening.
  const under = Math.min(P.rowH * 0.4, 11 * L.Z);
  const strip = new Float32Array(n); for (let g = 0; g < n; g++) strip[g] = stripY;
  let high = 1e9; for (let g = 0; g < n; g++) high = Math.min(high, ceil[g]);
  return { R, n, G, W, unit, run, r, rowH: P.rowH, second: SECOND, a0, a1, rows, ceil, under, strip, stripDy: 0, xL, lastDir, dur, len: lEnd, len0: R === 1 ? lEnd : run, drop: stripY - high + 3, top: new Float32Array(n), bot: new Float32Array(n), at: null };
}

// The opening for pull t. `rise` is how far her first row's edge is drawn up under the name: it comes up while that row tears and
// finishes as the last of the tape leaves, so it moves with the hand. `down` brings that edge back down the page: an answered row, a fold.
export function region(S, t, rise = 0, down = 0) {
  const out = spent(clamp(t)), Ds = S.dur * (1 - out), { n, R, rows, ceil, top, bot } = S, dy = S.stripDy || 0;
  const rest = Math.max(0, Math.min(Ds * S.second, S.len)), used = S.len - rest;
  const P = clamp((S.len0 - rest) / S.len0), up = rise * P * P * (3 - 2 * P), lag = S.rowH * 2.6, drop = S.drop * clamp(t);
  const raw = (k, g) => { if (k >= R) return ceil[g] + S.under; const v = rows[k].y[g], y = Number.isNaN(v) ? ceil[g] : v; return k === 0 ? y - up + down : y; };
  let tornK = 0, wholeK = 0, at = -1e6, sgn = 1, mode = 0; // mode 0: everything is out
  if (Ds > 0) {
    const k = Math.floor(rest / S.unit), q = rest - k * S.unit, dir = k % 2 ? -1 : 1; mode = 1;
    if (q <= S.run) { at = dir > 0 ? S.a0 + q : S.a1 - q; tornK = k; wholeK = k + 1; sgn = dir; }
    else { // round the turn: the strip below runs out through the margin, and the one above starts from the edge
      const h = clamp((Math.PI - (q - S.run) / S.r) / Math.PI), xs = dir > 0 ? S.a1 : S.a0, room = dir > 0 ? S.W + lag - xs : xs + lag;
      at = xs + dir * room * (h < 0.5 ? h * 2 : 2 - h * 2);
      if (h < 0.5) { tornK = k + 1; wholeK = k + 2; sgn = -dir; } else { tornK = k; wholeK = k + 1; sgn = dir; }
    }
  }
  for (let g = 0; g < n; g++) {
    const x = g * G; let y;
    if (!mode) y = raw(0, g) + fibre(x, 1);
    else {
      const d = (x - at) * sgn; // past the tear on the torn side, short of it on the whole side
      if (d >= 0) y = raw(tornK, g) + fibre(x, tornK + 1);
      else { const u = clamp(-d / lag), a = raw(tornK, g), b = raw(wholeK, g), k = 1 - (1 - u) * (1 - u) * (1 - u); y = mix(a, b, k) + fibre(x, tornK + 1) * (1 - u) + fibre(x, wholeK + 1) * u + wander(x, 9 + tornK) * 6 * Math.sin(Math.PI * u) * Math.min(1, (b - a) / 20); }
    }
    // the blank sheet under her last row, on its way down into the strip: the same torn edge, one hand's travel lower
    // S.dip: at rest this sheet hangs open by `flat` all along (her first question stands in the opening), and where the
    // loose end holds it its edge is drawn down a little more (draw.js, the tear already started)
    const dip = S.dip ? S.dip.k * ((S.dip.flat ?? 0) + S.dip.deep * Math.exp(-(((x - S.dip.x) / S.dip.wide) ** 2))) : 0;
    const floor = S.strip[g] + dy + fibre(x, 999) * 0.8, lip = Math.min(floor, ceil[g] + S.under + fibre(x, R + 1) + drop + dip);
    y = Math.min(y, S.strip[g] + dy);
    top[g] = y; bot[g] = lip - y < 1.2 ? y : lip;
  }
  S.at = mode ? { x: at, k: tornK, y: raw(tornK, clamp(Math.round(at / G), 0, n - 1)) } : null; S.used = used;
  return { Ds, out, used };
}

// her first row's contour about its own middle: the one torn edge every piece of this sheet carries
export const edge0 = (S, x) => { const g = clamp(Math.round(x / G), 0, S.n - 1), v = S.rows[0].y[g]; return (Number.isNaN(v) ? S.rows[0].tail : v) - S.rows[0].mean + fibre(x, 1); };

// the opening as one outline, and its two lit lips
export function hole(c, S) { const { n, top, bot } = S; c.moveTo(0, top[0]); for (let g = 1; g < n; g++) c.lineTo(g * G, top[g]); for (let g = n - 1; g >= 0; g--) c.lineTo(g * G, bot[g]); c.closePath(); }
export function lips(c, S) {
  const { n, top, bot } = S;
  for (const a of [top, bot]) { let on = false; for (let g = 0; g < n; g++) { const open = bot[g] - top[g] > 0.6; if (open) { on ? c.lineTo(g * G, a[g]) : c.moveTo(g * G, a[g]); on = true; } else on = false; } }
}

// A few fibres still holding where the tape is leaving the sheet: each fixed to its place on the lip, so a pull pushed back
// up finds them where they were.
export function fibres(S, each) {
  if (!S.at || !(S.used > 0) || S.at.x < -4 || S.at.x > S.W + 4) return;
  for (let i = 0; i < 4; i++) { const h = hash(Math.round(S.used / 9) * 3.7 + i * 11.3), x = S.at.x + (i - 1.5) * 3.2 + (h - 0.5) * 3; each(x, S.at.y + fibre(x, 2), 4 + 5 * h, (h - 0.5) * 0.9); }
}
